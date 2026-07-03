#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import inquirer from 'inquirer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  scanDirectory,
  readEnvFile,
  readExistingEnv,
  writeEnvFileSync,
} from '../lib/scanner';
import { loadConfig } from '../lib/config';
import {
  initDatabase,
  createProject,
  getProjectByPath,
  getDefaultEnvironment,
  createEnvironment,
  upsertVariable,
  listVariables,
} from '../lib/database';
import {
  inferVariableType,
  suggestDefaultValue,
  validateAgainstRules,
} from '../lib/validator';
import {
  isVaultUnlocked,
  storeSecret,
} from '../lib/vault';
import { ParsedVariable, RegexRule } from '../lib/types';
import { scanCommand } from '../commands/scan';
import { generateCommand } from '../commands/generate';
import { validateCommand } from '../commands/validate';
import { startApiServer } from '../api';

const program = new Command();

program
  .name('envly')
  .description('A lightweight CLI for environment variable management')
  .version('1.0.0');

program
  .command('scan')
  .description('Scan project directory for .env.example files')
  .option('-d, --dir <path>', 'Project directory', process.cwd())
  .option('-p, --pattern <pattern>', 'Glob pattern for env files', '**/.env.example')
  .action(scanCommand);

program
  .command('generate')
  .description('Generate .env file from .env.example')
  .option('-d, --dir <path>', 'Project directory', process.cwd())
  .option('-e, --env <name>', 'Environment name', 'development')
  .option('-o, --output <path>', 'Output .env file path')
  .option('-i, --interactive', 'Interactive mode for secrets', false)
  .action(generateCommand);

program
  .command('validate')
  .description('Validate .env files against regex rules')
  .option('-d, --dir <path>', 'Project directory', process.cwd())
  .option('-e, --env <name>', 'Environment name', 'development')
  .option('-f, --file <path>', 'Specific .env file to validate')
  .action(validateCommand);

const vault = new Command('vault');
vault.description('Manage encrypted vault for secrets');

vault
  .command('init')
  .description('Initialize a new vault')
  .option('-p, --path <path>', 'Custom vault path')
  .action(async (options) => {
    const { isVaultInitialized, initVault, getVaultDir } = await import('../lib/vault');
    if (isVaultInitialized(options.path)) {
      console.log(chalk.yellow('Vault is already initialized.'));
      console.log(chalk.gray('Use "envly vault unlock" to unlock the existing vault.'));
      return;
    }

    const answers = await inquirer.prompt([
      {
        type: 'password',
        name: 'passphrase',
        message: 'Enter a secure passphrase for your vault:',
        mask: '*',
        validate: (input) => {
          if (input.length < 8) return 'Passphrase must be at least 8 characters';
          return true;
        },
      },
      {
        type: 'password',
        name: 'confirm',
        message: 'Confirm passphrase:',
        mask: '*',
        validate: (input, a) => {
          if (input !== a.passphrase) return 'Passphrases do not match';
          return true;
        },
      },
    ]);

    initVault(answers.passphrase, options.path);
    console.log(chalk.green('\n✓ Vault initialized successfully'));
    console.log(chalk.gray(`Vault location: ${getVaultDir(options.path)}`));
    console.log(chalk.yellow('\nImportant: Remember your passphrase! It cannot be recovered.'));
  });

vault
  .command('unlock')
  .description('Unlock the vault')
  .option('-p, --path <path>', 'Custom vault path')
  .action(async (options) => {
    const { isVaultUnlocked, isVaultInitialized, unlockVault } = await import('../lib/vault');
    if (isVaultUnlocked()) {
      console.log(chalk.green('Vault is already unlocked.'));
      return;
    }

    if (!isVaultInitialized(options.path)) {
      console.log(chalk.red('Vault is not initialized.'));
      console.log(chalk.gray('Run "envly vault init" first.'));
      process.exit(1);
    }

    const answers = await inquirer.prompt([
      {
        type: 'password',
        name: 'passphrase',
        message: 'Enter vault passphrase:',
        mask: '*',
      },
    ]);

    const spinner = ora('Unlocking vault...').start();
    const success = unlockVault(answers.passphrase, options.path);

    if (success) {
      spinner.succeed(chalk.green('Vault unlocked successfully'));
      console.log(chalk.gray('Session will remain unlocked until you lock it or exit.'));
    } else {
      spinner.fail(chalk.red('Invalid passphrase'));
      process.exit(1);
    }
  });

vault
  .command('lock')
  .description('Lock the vault')
  .action(async () => {
    const { isVaultUnlocked, lockVault } = await import('../lib/vault');
    if (!isVaultUnlocked()) {
      console.log(chalk.yellow('Vault is already locked.'));
      return;
    }
    lockVault();
    console.log(chalk.green('Vault locked successfully'));
  });

vault
  .command('list')
  .description('List stored secrets')
  .action(async () => {
    const { isVaultUnlocked, listSecretVariableIds } = await import('../lib/vault');
    if (!isVaultUnlocked()) {
      console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
      process.exit(1);
    }

    await initDatabase();
    const secrets = listSecretVariableIds();

    if (secrets.length === 0) {
      console.log(chalk.yellow('No secrets stored in vault.'));
      return;
    }

    console.log(chalk.bold('\nStored secrets:\n'));
    for (const variableId of secrets) {
      console.log(chalk.cyan(`  ${variableId}`));
    }
    console.log(chalk.gray(`\nTotal: ${secrets.length} secret(s)`));
  });

vault
  .command('delete')
  .description('Delete a secret from vault')
  .argument('<variable-id>', 'Variable ID to delete')
  .action(async (variableId) => {
    const { isVaultUnlocked, deleteSecret } = await import('../lib/vault');
    if (!isVaultUnlocked()) {
      console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
      process.exit(1);
    }
    deleteSecret(variableId);
    console.log(chalk.green(`Secret ${variableId} deleted from vault`));
  });

vault
  .command('backup')
  .description('Backup the vault')
  .option('-p, --path <path>', 'Custom vault path')
  .action(async (options) => {
    const { isVaultUnlocked, backupVault } = await import('../lib/vault');
    if (!isVaultUnlocked()) {
      console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
      process.exit(1);
    }
    const backupFile = backupVault(options.path);
    console.log(chalk.green(`Vault backed up to: ${backupFile}`));
  });

vault
  .command('restore')
  .description('Restore vault from backup')
  .argument('<backup-file>', 'Backup file to restore')
  .option('-p, --path <path>', 'Custom vault path')
  .action(async (backupFile, options) => {
    const { isVaultUnlocked, restoreVault } = await import('../lib/vault');
    if (!isVaultUnlocked()) {
      console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
      process.exit(1);
    }
    restoreVault(backupFile, options.path);
    console.log(chalk.green(`Vault restored from: ${backupFile}`));
  });

vault
  .command('backups')
  .description('List available backups')
  .option('-p, --path <path>', 'Custom vault path')
  .action(async (options) => {
    const { listBackups } = await import('../lib/vault');
    const backups = listBackups(options.path);

    if (backups.length === 0) {
      console.log(chalk.yellow('No backups found.'));
      return;
    }

    console.log(chalk.bold('\nAvailable backups:\n'));
    for (const backup of backups) {
      console.log(chalk.cyan(`  ${backup}`));
    }
  });

program.addCommand(vault);

const exportCmd = new Command('export');
exportCmd.description('Export variables for various platforms');

exportCmd
  .command('docker')
  .description('Export as Docker env file')
  .option('-d, --dir <path>', 'Project directory')
  .option('-o, --output <path>', 'Output file path')
  .action(async (options) => {
    const { exportDockerCommand } = await import('../commands/export');
    await exportDockerCommand(options);
  });

exportCmd
  .command('github-actions')
  .description('Export as GitHub Actions env file')
  .option('-d, --dir <path>', 'Project directory')
  .option('-o, --output <path>', 'Output file path')
  .action(async (options) => {
    const { exportGithubActionsCommand } = await import('../commands/export');
    await exportGithubActionsCommand(options);
  });

exportCmd
  .command('heroku')
  .description('Export as Heroku env file')
  .option('-d, --dir <path>', 'Project directory')
  .option('-o, --output <path>', 'Output file path')
  .action(async (options) => {
    const { exportHerokuCommand } = await import('../commands/export');
    await exportHerokuCommand(options);
  });

exportCmd
  .command('vercel')
  .description('Export as Vercel env file')
  .option('-d, --dir <path>', 'Project directory')
  .option('-o, --output <path>', 'Output file path')
  .action(async (options) => {
    const { exportVercelCommand } = await import('../commands/export');
    await exportVercelCommand(options);
  });

exportCmd
  .command('aws')
  .description('Export as AWS CloudFormation parameters')
  .option('-d, --dir <path>', 'Project directory')
  .option('-o, --output <path>', 'Output file path')
  .action(async (options) => {
    const { exportAwsCommand } = await import('../commands/export');
    await exportAwsCommand(options);
  });

program.addCommand(exportCmd);

const configCmd = new Command('config');
configCmd.description('Manage envly configuration');

configCmd
  .command('show')
  .description('Show current configuration')
  .action(async () => {
    const { configShowCommand } = await import('../commands/config');
    await configShowCommand();
  });

configCmd
  .command('init')
  .description('Initialize a new config file')
  .option('-p, --path <path>', 'Config file path')
  .action(async (options) => {
    const { configInitCommand } = await import('../commands/config');
    await configInitCommand(options);
  });

configCmd
  .command('add-rule')
  .description('Add a regex validation rule')
  .requiredOption('-n, --name <name>', 'Rule name')
  .requiredOption('-p, --pattern <pattern>', 'Regex pattern')
  .option('-d, --description <description>', 'Rule description')
  .action(async (options) => {
    const { configAddRuleCommand } = await import('../commands/config');
    await configAddRuleCommand(options);
  });

configCmd
  .command('remove-rule')
  .description('Remove a regex validation rule')
  .argument('<name>', 'Rule name to remove')
  .action(async (name) => {
    const { configRemoveRuleCommand } = await import('../commands/config');
    await configRemoveRuleCommand(name);
  });

configCmd
  .command('set')
  .description('Set a config value')
  .requiredOption('-k, --key <key>', 'Config key')
  .requiredOption('-v, --value <value>', 'Config value')
  .action(async (options) => {
    const { configSetCommand } = await import('../commands/config');
    await configSetCommand(options);
  });

program.addCommand(configCmd);

program
  .command('api')
  .description('Start the REST API server')
  .option('-p, --port <port>', 'Port to listen on', '3477')
  .action((options) => {
    if (options.port) {
      process.env.ENVLY_API_PORT = options.port;
    }
    startApiServer();
  });

program.parse(process.argv);
