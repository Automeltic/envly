import { Command } from 'commander';
import chalk from 'chalk';
import inquirer from 'inquirer';
import ora from 'ora';
import {
  initVault,
  unlockVault,
  lockVault,
  isVaultInitialized,
  isVaultUnlocked,
  storeSecret,
  listSecretVariableIds,
  deleteSecret,
  backupVault,
  restoreVault,
  listBackups,
  getVaultDir,
} from '../../lib/vault';
import { initDatabase } from '../../lib/database';

function vaultInitCommand(options: { path?: string }): void {
  if (isVaultInitialized(options.path)) {
    console.log(chalk.yellow('Vault is already initialized.'));
    console.log(chalk.gray('Use "envly vault unlock" to unlock the existing vault.'));
    return;
  }

  inquirer
    .prompt([
      {
        type: 'password',
        name: 'passphrase',
        message: 'Enter a secure passphrase for your vault:',
        mask: '*',
        validate: (input: string) => {
          if (input.length < 8) {
            return 'Passphrase must be at least 8 characters';
          }
          return true;
        },
      },
      {
        type: 'password',
        name: 'confirm',
        message: 'Confirm passphrase:',
        mask: '*',
        validate: (input: string, answers: { passphrase?: string }) => {
          if (input !== answers.passphrase) {
            return 'Passphrases do not match';
          }
          return true;
        },
      },
    ])
    .then((answers) => {
      initVault(answers.passphrase, options.path);
      console.log(chalk.green('\n✓ Vault initialized successfully'));
      console.log(chalk.gray(`Vault location: ${getVaultDir(options.path)}`));
      console.log(chalk.yellow('\nImportant: Remember your passphrase! It cannot be recovered.'));
    })
    .catch((error) => {
      console.error(chalk.red(`Error: ${error}`));
      process.exit(1);
    });
}

async function vaultUnlockCommand(options: { path?: string }): Promise<void> {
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
}

function vaultLockCommand(): void {
  if (!isVaultUnlocked()) {
    console.log(chalk.yellow('Vault is already locked.'));
    return;
  }

  lockVault();
  console.log(chalk.green('Vault locked successfully'));
}

async function vaultListCommand(): Promise<void> {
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
}

function vaultDeleteCommand(variableId: string): void {
  if (!isVaultUnlocked()) {
    console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
    process.exit(1);
  }

  deleteSecret(variableId);
  console.log(chalk.green(`Secret ${variableId} deleted from vault`));
}

function vaultBackupCommand(options: { path?: string }): void {
  if (!isVaultUnlocked()) {
    console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
    process.exit(1);
  }

  const backupFile = backupVault(options.path);
  console.log(chalk.green(`Vault backed up to: ${backupFile}`));
}

function vaultRestoreCommand(backupFile: string, options: { path?: string }): void {
  if (!isVaultUnlocked()) {
    console.log(chalk.red('Vault is locked. Run "envly vault unlock" first.'));
    process.exit(1);
  }

  restoreVault(backupFile, options.path);
  console.log(chalk.green(`Vault restored from: ${backupFile}`));
}

function vaultBackupsCommand(options: { path?: string }): void {
  const backups = listBackups(options.path);

  if (backups.length === 0) {
    console.log(chalk.yellow('No backups found.'));
    return;
  }

  console.log(chalk.bold('\nAvailable backups:\n'));
  for (const backup of backups) {
    console.log(chalk.cyan(`  ${backup}`));
  }
}

function createVaultInitCommand(): Command {
  return new Command('init')
    .description('Initialize a new vault')
    .option('-p, --path <path>', 'Custom vault path')
    .action(vaultInitCommand);
}

function createVaultUnlockCommand(): Command {
  return new Command('unlock')
    .description('Unlock the vault')
    .option('-p, --path <path>', 'Custom vault path')
    .action(vaultUnlockCommand);
}

function createVaultLockCommand(): Command {
  return new Command('lock')
    .description('Lock the vault')
    .action(vaultLockCommand);
}

function createVaultListCommand(): Command {
  return new Command('list')
    .description('List stored secrets')
    .action(vaultListCommand);
}

function createVaultDeleteCommand(): Command {
  return new Command('delete')
    .description('Delete a secret from vault')
    .argument('<variable-id>', 'Variable ID to delete')
    .action(vaultDeleteCommand);
}

function createVaultBackupCommand(): Command {
  return new Command('backup')
    .description('Backup the vault')
    .option('-p, --path <path>', 'Custom vault path')
    .action(vaultBackupCommand);
}

function createVaultRestoreCommand(): Command {
  return new Command('restore')
    .description('Restore vault from backup')
    .argument('<backup-file>', 'Backup file to restore')
    .option('-p, --path <path>', 'Custom vault path')
    .action(vaultRestoreCommand);
}

function createVaultBackupsCommand(): Command {
  return new Command('backups')
    .description('List available backups')
    .option('-p, --path <path>', 'Custom vault path')
    .action(vaultBackupsCommand);
}

export function createVaultCommand(): Command {
  const cmd = new Command();
  cmd.name('vault');
  cmd
    .description('Manage encrypted vault for secrets')
    .addCommand(createVaultInitCommand())
    .addCommand(createVaultUnlockCommand())
    .addCommand(createVaultLockCommand())
    .addCommand(createVaultListCommand())
    .addCommand(createVaultDeleteCommand())
    .addCommand(createVaultBackupCommand())
    .addCommand(createVaultRestoreCommand())
    .addCommand(createVaultBackupsCommand());
  return cmd;
}
