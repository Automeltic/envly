import path from 'path';
import fs from 'fs-extra';
import { EnvlyConfig, RegexRuleConfig, IntegrationConfig } from '../types';

const MODULE_NAME = 'envly';
const CONFIG_FILES = [
  '.envlyrc',
  '.envlyrc.json',
  '.envlyrc.yaml',
  '.envlyrc.yml',
  'envly.config.json',
  'envly.config.yaml',
  'envly.config.yml',
];

function findConfigFileSync(searchFrom?: string): string | null {
  const startDir = searchFrom || process.cwd();

  let currentDir = startDir;
  while (currentDir !== path.parse(currentDir).root) {
    for (const configFile of CONFIG_FILES) {
      const fullPath = path.join(currentDir, configFile);
      if (fs.existsSync(fullPath)) {
        return fullPath;
      }
    }

    const packageJsonPath = path.join(currentDir, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      try {
        const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
        if (packageJson.envly) {
          return packageJsonPath;
        }
      } catch {
      }
    }

    currentDir = path.dirname(currentDir);
  }

  return null;
}

function loadConfigFromFile(filePath: string): EnvlyConfig | null {
  try {
    const ext = path.extname(filePath).toLowerCase();
    const dir = path.dirname(filePath);

    if (ext === '.json' && !filePath.endsWith('package.json')) {
      const config = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (config.vaultPath) {
        config.vaultPath = path.resolve(dir, config.vaultPath);
      }
      return config as EnvlyConfig;
    }

    if (ext === '.yaml' || ext === '.yml') {
      const yaml = require('js-yaml');
      const config = yaml.load(fs.readFileSync(filePath, 'utf8'));
      if (config && config.vaultPath) {
        config.vaultPath = path.resolve(dir, config.vaultPath);
      }
      return config as EnvlyConfig;
    }

    if (filePath.endsWith('package.json')) {
      const packageJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (packageJson.envly) {
        const config = packageJson.envly;
        if (config.vaultPath) {
          config.vaultPath = path.resolve(dir, config.vaultPath);
        }
        return config as EnvlyConfig;
      }
      return null;
    }

    return null;
  } catch (error) {
    console.error(`Error loading config from ${filePath}:`, error);
    return null;
  }
}

export async function loadConfig(
  searchFrom?: string,
  silent = false
): Promise<EnvlyConfig | null> {
  const filePath = findConfigFileSync(searchFrom);

  if (!filePath) {
    if (!silent) {
      console.warn('No config file found. Using defaults.');
    }
    return null;
  }

  return loadConfigFromFile(filePath);
}

export function loadConfigSync(
  searchFrom?: string,
  silent = false
): EnvlyConfig | null {
  const filePath = findConfigFileSync(searchFrom);

  if (!filePath) {
    if (!silent) {
      console.warn('No config file found. Using defaults.');
    }
    return null;
  }

  return loadConfigFromFile(filePath);
}

export async function findConfigFile(searchFrom?: string): Promise<string | null> {
  return Promise.resolve(findConfigFileSync(searchFrom));
}

export function getConfigDir(searchFrom?: string): string {
  const filePath = findConfigFileSync(searchFrom);
  return filePath ? path.dirname(filePath) : process.cwd();
}

export function createDefaultConfig(): EnvlyConfig {
  return {
    vaultPath: undefined,
    regexRules: [],
    integrations: {
      docker: true,
      githubActions: true,
      heroku: true,
      vercel: true,
      aws: true,
    },
    telemetry: false,
  };
}

export async function saveConfig(
  config: EnvlyConfig,
  targetPath?: string
): Promise<void> {
  const configPath = targetPath || path.join(process.cwd(), '.envlyrc.json');
  await fs.writeJson(configPath, config, { spaces: 2 });
}

export function mergeConfigs(base: EnvlyConfig, override: Partial<EnvlyConfig>): EnvlyConfig {
  return {
    ...base,
    ...override,
    integrations: {
      ...(base.integrations || {}),
      ...(override.integrations || {}),
    },
    regexRules: override.regexRules || base.regexRules,
  };
}

export function validateRegexRules(rules: RegexRuleConfig[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const rule of rules) {
    if (!rule.name) {
      errors.push('Rule name is required');
    }

    if (!rule.pattern) {
      errors.push(`Pattern for rule "${rule.name}" is required`);
    }

    try {
      new RegExp(rule.pattern);
    } catch {
      errors.push(`Invalid regex pattern for rule "${rule.name}": ${rule.pattern}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function getProjectConfig(projectRoot: string): EnvlyConfig | null {
  return loadConfigSync(projectRoot, true);
}

export function hasConfigFile(searchFrom?: string): boolean {
  return findConfigFileSync(searchFrom) !== null;
}
