import { Command } from 'commander';
import chalk from 'chalk';
import path from 'path';
import inquirer from 'inquirer';
import { loadConfig, saveConfig, createDefaultConfig, validateRegexRules, hasConfigFile } from '../../lib/config';
import { EnvlyConfig, RegexRuleConfig } from '../../lib/types';

export async function configShowCommand(): Promise<void> {
  const config = await loadConfig();

  if (!config) {
    console.log(chalk.yellow('No config file found.'));
    console.log(chalk.gray('Run "envly config init" to create one.'));
    return;
  }

  console.log(chalk.bold('\nCurrent Configuration:\n'));
  console.log(chalk.cyan('Vault Path:'), chalk.gray(config.vaultPath || '(default)'));

  if (config.regexRules && config.regexRules.length > 0) {
    console.log(chalk.cyan('\nRegex Rules:'));
    for (const rule of config.regexRules) {
      console.log(chalk.gray(`  - ${rule.name}: ${rule.pattern}`));
      if (rule.description) {
        console.log(chalk.gray(`    ${rule.description}`));
      }
    }
  }

  if (config.integrations) {
    console.log(chalk.cyan('\nIntegrations:'));
    console.log(chalk.gray(`  Docker: ${config.integrations.docker ? 'enabled' : 'disabled'}`));
    console.log(chalk.gray(`  GitHub Actions: ${config.integrations.githubActions ? 'enabled' : 'disabled'}`));
    console.log(chalk.gray(`  Heroku: ${config.integrations.heroku ? 'enabled' : 'disabled'}`));
    console.log(chalk.gray(`  Vercel: ${config.integrations.vercel ? 'enabled' : 'disabled'}`));
    console.log(chalk.gray(`  AWS: ${config.integrations.aws ? 'enabled' : 'disabled'}`));
  }

  console.log(chalk.cyan('\nTelemetry:'), chalk.gray(config.telemetry ? 'enabled' : 'disabled'));
}

export async function configInitCommand(options: { path?: string }): Promise<void> {
  if (hasConfigFile()) {
    console.log(chalk.yellow('Config file already exists.'));
    const answer = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'overwrite',
        message: 'Overwrite existing config?',
        default: false,
      },
    ]);

    if (!answer.overwrite) {
      return;
    }
  }

  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'vaultPath',
      message: 'Custom vault path (leave empty for default):',
      default: '',
    },
    {
      type: 'confirm',
      name: 'docker',
      message: 'Enable Docker integration?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'githubActions',
      message: 'Enable GitHub Actions integration?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'heroku',
      message: 'Enable Heroku integration?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'vercel',
      message: 'Enable Vercel integration?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'aws',
      message: 'Enable AWS integration?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'telemetry',
      message: 'Enable anonymous telemetry?',
      default: false,
    },
  ]);

  const config = createDefaultConfig();

  if (answers.vaultPath) {
    config.vaultPath = answers.vaultPath;
  }

  config.integrations = {
    docker: answers.docker,
    githubActions: answers.githubActions,
    heroku: answers.heroku,
    vercel: answers.vercel,
    aws: answers.aws,
  };

  config.telemetry = answers.telemetry;

  const configPath = options.path || path.join(process.cwd(), '.envlyrc.json');
  await saveConfig(config, configPath);

  console.log(chalk.green(`\nConfig file created at ${configPath}`));
}

export async function configAddRuleCommand(options: { name: string; pattern: string; description?: string }): Promise<void> {
  const config = await loadConfig();

  if (!config) {
    console.log(chalk.red('No config file found.'));
    console.log(chalk.gray('Run "envly config init" first.'));
    process.exit(1);
  }

  const newRule: RegexRuleConfig = {
    name: options.name,
    pattern: options.pattern,
    description: options.description,
  };

  const validation = validateRegexRules([newRule]);
  if (!validation.valid) {
    console.log(chalk.red('Invalid rule:'));
    for (const error of validation.errors) {
      console.log(chalk.red(`  - ${error}`));
    }
    process.exit(1);
  }

  if (!config.regexRules) {
    config.regexRules = [];
  }

  config.regexRules.push(newRule);

  const configPath = path.join(process.cwd(), '.envlyrc.json');
  await saveConfig(config, configPath);

  console.log(chalk.green(`\nRule "${options.name}" added successfully`));
}

export async function configRemoveRuleCommand(name: string): Promise<void> {
  const config = await loadConfig();

  if (!config) {
    console.log(chalk.red('No config file found.'));
    process.exit(1);
  }

  if (!config.regexRules || config.regexRules.length === 0) {
    console.log(chalk.yellow('No rules defined.'));
    process.exit(1);
  }

  const ruleIndex = config.regexRules.findIndex((r) => r.name === name);

  if (ruleIndex === -1) {
    console.log(chalk.red(`Rule "${name}" not found.`));
    process.exit(1);
  }

  config.regexRules.splice(ruleIndex, 1);

  const configPath = path.join(process.cwd(), '.envlyrc.json');
  await saveConfig(config, configPath);

  console.log(chalk.green(`Rule "${name}" removed successfully`));
}

export async function configSetCommand(options: { key: string; value: string }): Promise<void> {
  const config = await loadConfig();

  if (!config) {
    console.log(chalk.red('No config file found.'));
    console.log(chalk.gray('Run "envly config init" first.'));
    process.exit(1);
  }

  const validKeys = ['vaultPath', 'telemetry', 'docker', 'githubActions', 'heroku', 'vercel', 'aws'];

  if (!validKeys.includes(options.key)) {
    console.log(chalk.red(`Invalid config key: ${options.key}`));
    console.log(chalk.gray(`Valid keys: ${validKeys.join(', ')}`));
    process.exit(1);
  }

  let value: string | boolean = options.value;

  if (options.key === 'telemetry' || options.key.includes('Actions') ||
      options.key === 'docker' || options.key === 'heroku' ||
      options.key === 'vercel' || options.key === 'aws') {
    value = options.value === 'true' || options.value === '1';
  }

  (config as Record<string, unknown>)[options.key] = value;

  const configPath = path.join(process.cwd(), '.envlyrc.json');
  await saveConfig(config, configPath);

  console.log(chalk.green(`\n${options.key} set to ${value}`));
}

function createConfigShowCommand(): Command {
  return new Command('show')
    .description('Show current configuration')
    .action(configShowCommand);
}

function createConfigInitCommand(): Command {
  return new Command('init')
    .description('Initialize a new config file')
    .option('-p, --path <path>', 'Config file path')
    .action(configInitCommand);
}

function createConfigAddRuleCommand(): Command {
  return new Command('add-rule')
    .description('Add a regex validation rule')
    .requiredOption('-n, --name <name>', 'Rule name')
    .requiredOption('-p, --pattern <pattern>', 'Regex pattern')
    .option('-d, --description <description>', 'Rule description')
    .action(configAddRuleCommand);
}

function createConfigRemoveRuleCommand(): Command {
  return new Command('remove-rule')
    .description('Remove a regex validation rule')
    .argument('<name>', 'Rule name to remove')
    .action(configRemoveRuleCommand);
}

function createConfigSetCommand(): Command {
  return new Command('set')
    .description('Set a config value')
    .requiredOption('-k, --key <key>', 'Config key')
    .requiredOption('-v, --value <value>', 'Config value')
    .action(configSetCommand);
}

export function createConfigCommand(): Command {
  const cmd = new Command();
  cmd.name('config');
  cmd
    .description('Manage envly configuration')
    .addCommand(createConfigShowCommand())
    .addCommand(createConfigInitCommand())
    .addCommand(createConfigAddRuleCommand())
    .addCommand(createConfigRemoveRuleCommand())
    .addCommand(createConfigSetCommand());
  return cmd;
}
