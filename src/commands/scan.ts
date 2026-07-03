import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { scanDirectory } from '../lib/scanner';

export async function scanCommand(options: { dir?: string; pattern?: string }): Promise<void> {
  const spinner = ora('Scanning for .env.example files...').start();
  const projectDir = options.dir || process.cwd();

  try {
    const pattern = options.pattern || '**/.env.example';
    const results = await scanDirectory(projectDir, pattern);

    spinner.succeed(chalk.green(`Found ${results.length} .env.example file(s)`));

    if (results.length === 0) {
      console.log(chalk.yellow('No .env.example files found in the project.'));
      console.log(chalk.gray('Tip: Create a .env.example file with your environment variables.'));
      return;
    }

    console.log(chalk.bold('\nDiscovered files:\n'));

    for (const result of results) {
      const relativePath = result.path.replace(projectDir, '.').replace(/^\.\//, '');
      console.log(chalk.cyan(`📄 ${relativePath}`));
      console.log(chalk.gray(`   ${result.variables.length} variables defined\n`));

      for (const variable of result.variables.slice(0, 5)) {
        const displayValue = variable.isSecret
          ? chalk.red('********')
          : variable.value || chalk.gray('(empty)');
        console.log(chalk.gray(`   ${variable.key}=${displayValue}`));
      }

      if (result.variables.length > 5) {
        console.log(chalk.gray(`   ... and ${result.variables.length - 5} more`));
      }

      console.log();
    }

    console.log(chalk.bold('Run ') + chalk.cyan('envly generate') + chalk.bold(' to create .env files from these templates.'));
  } catch (error) {
    spinner.fail(chalk.red('Scan failed'));
    console.error(chalk.red(`Error: ${error}`));
    process.exit(1);
  }
}
