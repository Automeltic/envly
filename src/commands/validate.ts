import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import path from 'path';
import fs from 'fs-extra';
import { loadConfig } from '../lib/config';
import { readEnvFile, readExistingEnv } from '../lib/scanner';
import { validateEnvContent } from '../lib/validator';
import { initDatabase, listRegexRules } from '../lib/database';

export async function validateCommand(
  options: {
    dir?: string;
    env?: string;
    file?: string;
  }
): Promise<void> {
  const projectDir = options.dir || process.cwd();
  const spinner = ora('Validating environment variables...').start();

  try {
    await initDatabase();
    const config = await loadConfig(projectDir);

    let envFilePath = options.file;

    if (!envFilePath) {
      const possiblePaths = [
        path.join(projectDir, '.env'),
        path.join(projectDir, `.env.${options.env || 'development'}`),
        path.join(projectDir, `.env.${options.env || 'development'}.local`),
      ];

      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          envFilePath = p;
          break;
        }
      }

      if (!envFilePath) {
        envFilePath = possiblePaths[0];
      }
    }

    if (!fs.existsSync(envFilePath)) {
      spinner.fail(chalk.red(`File not found: ${envFilePath}`));
      console.log(chalk.yellow('Run "envly generate" first to create an .env file.'));
      process.exit(1);
    }

    const content = fs.readFileSync(envFilePath, 'utf8');
    const rules = config?.regexRules || [];

    spinner.succeed(chalk.green(`Validated ${path.basename(envFilePath)}`));

    const result = validateEnvContent(content, rules.map((r) => ({
      id: '',
      projectId: '',
      name: r.name,
      pattern: r.pattern,
      description: r.description || null,
    })));

    if (result.valid) {
      console.log(chalk.green('\n✓ All variables are valid'));
    } else {
      console.log(chalk.red(`\n✗ ${result.errors.length} validation error(s) found`));
      for (const error of result.errors) {
        console.log(chalk.red(`  ✗ ${error.variable}: ${error.message}`));
      }
    }

    if (result.warnings.length > 0) {
      console.log(chalk.yellow(`\n⚠ ${result.warnings.length} warning(s)`));
      for (const warning of result.warnings) {
        console.log(chalk.yellow(`  ⚠ ${warning.variable}: ${warning.message}`));
      }
    }

    if (!result.valid) {
      process.exit(1);
    }
  } catch (error) {
    spinner.fail(chalk.red('Validation failed'));
    console.error(chalk.red(`Error: ${error}`));
    process.exit(1);
  }
}
