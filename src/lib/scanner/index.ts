import path from 'path';
import fs from 'fs-extra';
import { glob } from 'glob';
import { ParsedVariable, ScanResult } from '../types';

export async function findEnvExampleFiles(
  rootPath: string,
  pattern = '**/.env.example'
): Promise<string[]> {
  const files = await glob(pattern, {
    cwd: rootPath,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/coverage/**'],
    absolute: true,
  });

  return files;
}

export function parseEnvFile(content: string): ParsedVariable[] {
  const variables: ParsedVariable[] = [];
  const lines = content.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) {
      continue;
    }

    const key = trimmed.substring(0, equalsIndex).trim();
    let value = trimmed.substring(equalsIndex + 1).trim();

    const firstQuote = value.charAt(0);
    const lastQuote = value.charAt(value.length - 1);

    if (
      (firstQuote === '"' && lastQuote === '"') ||
      (firstQuote === "'" && lastQuote === "'")
    ) {
      value = value.slice(1, -1);
    }

    const isSecret = key.toLowerCase().includes('secret') ||
                     key.toLowerCase().includes('password') ||
                     key.toLowerCase().includes('key') ||
                     key.toLowerCase().includes('token') ||
                     key.toLowerCase().includes('api_key') ||
                     key.toLowerCase().includes('apikey') ||
                     key.toLowerCase().includes('private');

    let comment: string | undefined;
    const commentIndex = value.indexOf(' #');
    if (commentIndex !== -1) {
      comment = value.substring(commentIndex + 2).trim();
      value = value.substring(0, commentIndex).trim();
    }

    variables.push({ key, value, isSecret, comment });
  }

  return variables;
}

export async function readEnvFile(filePath: string): Promise<ParsedVariable[]> {
  const content = await fs.readFile(filePath, 'utf8');
  return parseEnvFile(content);
}

export function readEnvFileSync(filePath: string): ParsedVariable[] {
  const content = fs.readFileSync(filePath, 'utf8');
  return parseEnvFile(content);
}

export async function scanDirectory(
  rootPath: string,
  pattern = '**/.env.example'
): Promise<ScanResult[]> {
  const files = await findEnvExampleFiles(rootPath, pattern);
  const results: ScanResult[] = [];

  for (const file of files) {
    const variables = await readEnvFile(file);
    results.push({ path: file, variables });
  }

  return results;
}

export function generateEnvContent(variables: ParsedVariable[]): string {
  const lines: string[] = [];

  for (const variable of variables) {
    let line = `${variable.key}=${variable.value}`;

    if (variable.isSecret) {
      line += ' # secret';
    }

    if (variable.comment) {
      line += ` # ${variable.comment}`;
    }

    lines.push(line);
  }

  return lines.join('\n') + '\n';
}

export function readExistingEnv(envPath: string): Map<string, string> {
  const envVars = new Map<string, string>();

  if (!fs.existsSync(envPath)) {
    return envVars;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  const variables = parseEnvFile(content);

  for (const variable of variables) {
    envVars.set(variable.key, variable.value);
  }

  return envVars;
}

export async function writeEnvFile(
  envPath: string,
  variables: ParsedVariable[]
): Promise<void> {
  const content = generateEnvContent(variables);
  await fs.writeFile(envPath, content, 'utf8');
}

export function writeEnvFileSync(envPath: string, variables: ParsedVariable[]): void {
  const content = generateEnvContent(variables);
  fs.writeFileSync(envPath, content, 'utf8');
}

export async function compareEnvFiles(
  existingPath: string,
  examplePath: string
): Promise<{
  missing: ParsedVariable[];
  extra: string[];
  common: string[];
}> {
  const existingVars = await readEnvFile(existingPath);
  const exampleVars = await readEnvFile(examplePath);

  const existingKeys = new Set(existingVars.map((v) => v.key));
  const exampleKeys = new Set(exampleVars.map((v) => v.key));

  const missing = exampleVars.filter((v) => !existingKeys.has(v.key));
  const extra = existingVars.filter((v) => !exampleKeys.has(v.key)).map((v) => v.key);
  const common = exampleVars.filter((v) => existingKeys.has(v.key)).map((v) => v.key);

  return { missing, extra, common };
}
