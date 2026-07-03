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

export async function generateCommand(
  options: {
    dir?: string;
    env?: string;
    output?: string;
    interactive?: boolean;
  }
): Promise<void> {
  const projectDir = options.dir || process.cwd();
  const spinner = ora('Generating .env file...').start();

  try {
    await initDatabase();
    const config = await loadConfig(projectDir);

    let project = getProjectByPath(projectDir);
    if (!project) {
      const projectId = uuidv4();
      project = createProject(projectId, path.basename(projectDir), projectDir);
      createEnvironment(uuidv4(), projectId, options.env || 'development', true);
    }

    let environment = getDefaultEnvironment(project.id);
    if (!environment) {
      environment = createEnvironment(
        uuidv4(),
        project.id,
        options.env || 'development',
        true
      );
    }

    const scanResults = await scanDirectory(projectDir);

    if (scanResults.length === 0) {
      spinner.fail(chalk.red('No .env.example files found'));
      console.log(chalk.yellow('Run "envly scan" first to discover .env.example files.'));
      process.exit(1);
    }

    const examplePath = scanResults[0].path;
    const exampleVars = await readEnvFile(examplePath);
    const existingEnvPath = options.output || path.join(projectDir, '.env');
    const existingVars = readExistingEnv(existingEnvPath);

    const variables: ParsedVariable[] = [];

    for (const exampleVar of exampleVars) {
      let value = existingVars.get(exampleVar.key) ?? exampleVar.value;
      const isSecret = exampleVar.isSecret;

      if (!value && options.interactive && isVaultUnlocked()) {
        const answers = await inquirer.prompt([
          {
            type: 'password',
            name: 'value',
            message: `Enter value for ${chalk.cyan(exampleVar.key)}:`,
            mask: '*',
          },
        ]);
        value = answers.value;
      } else if (!value) {
        const inferredType = inferVariableType(exampleVar.key, exampleVar.value);
        value = exampleVar.value || suggestDefaultValue(exampleVar.key, inferredType);
      }

      variables.push({
        key: exampleVar.key,
        value,
        isSecret,
        comment: exampleVar.comment,
      });

      upsertVariable(uuidv4(), environment.id, exampleVar.key, value, {
        isSecret: exampleVar.isSecret,
        source: 'example',
        regexRuleId: null,
      });

      if (isVaultUnlocked() && isSecret && value) {
        const varRecord = listVariables(environment.id).find((v) => v.key === exampleVar.key);
        if (varRecord) {
          storeSecret(varRecord.id, value);
        }
      }
    }

    writeEnvFileSync(existingEnvPath, variables);

    spinner.succeed(chalk.green(`Generated .env file at ${existingEnvPath}`));

    console.log(chalk.bold('\nSummary:'));
    console.log(chalk.gray(`  Added: ${variables.length} variables`));
    console.log(chalk.gray(`  File: ${existingEnvPath}`));

    if (config?.regexRules && config.regexRules.length > 0) {
      console.log(chalk.bold('\nValidation:'));
      const validationRules: RegexRule[] = config.regexRules.map((r) => ({
        id: '',
        projectId: '',
        name: r.name,
        pattern: r.pattern,
        description: r.description || null,
      }));
      const result = validateAgainstRules(variables, validationRules);

      if (result.valid) {
        console.log(chalk.green('  All variables passed validation'));
      } else {
        console.log(chalk.red(`  ${result.errors.length} validation error(s)`));
        for (const error of result.errors) {
          console.log(chalk.red(`    - ${error.variable}: ${error.message}`));
        }
      }
    }
  } catch (error) {
    spinner.fail(chalk.red('Generation failed'));
    console.error(chalk.red(`Error: ${error}`));
    process.exit(1);
  }
}
