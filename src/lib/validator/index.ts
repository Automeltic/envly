import validator from 'validator';
import { ValidationResult, ValidationError, ValidationWarning, ParsedVariable, RegexRule } from '../types';

export function validateVariable(value: string, pattern: string): boolean {
  try {
    const regex = new RegExp(pattern);
    return regex.test(value);
  } catch {
    return false;
  }
}

export function validatePort(port: string): boolean {
  const portNum = parseInt(port, 10);
  return !isNaN(portNum) && portNum >= 1 && portNum <= 65535;
}

export function validateEmail(email: string): boolean {
  return validator.isEmail(email);
}

export function validateUrl(url: string): boolean {
  return validator.isURL(url);
}

export function validateHex(hex: string, length?: number): boolean {
  const hexRegex = length
    ? new RegExp(`^[a-fA-F0-9]{${length}}$`)
    : /^[a-fA-F0-9]+$/;
  return hexRegex.test(hex);
}

export function validateBoolean(value: string): boolean {
  return ['true', 'false', '1', '0', 'yes', 'no'].includes(value.toLowerCase());
}

export function validateNumber(value: string): boolean {
  return !isNaN(parseFloat(value)) && isFinite(parseFloat(value));
}

export function validateInteger(value: string): boolean {
  return Number.isInteger(parseFloat(value));
}

export function validateJson(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

export function validateAgainstRules(
  variables: ParsedVariable[],
  rules: RegexRule[]
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  for (const variable of variables) {
    if (!variable.value && variable.value !== '0') {
      warnings.push({
        variable: variable.key,
        message: `Variable "${variable.key}" has no value`,
      });
      continue;
    }

    const matchingRule = rules.find((r) => r.name.toLowerCase().includes(variable.key.toLowerCase()) ||
                                           variable.key.toLowerCase().includes(r.name.toLowerCase()));

    if (matchingRule) {
      if (!validateVariable(variable.value, matchingRule.pattern)) {
        errors.push({
          variable: variable.key,
          message: `Value "${variable.value}" does not match pattern "${matchingRule.pattern}" for rule "${matchingRule.name}"`,
        });
      }
    }

    if (variable.key.toLowerCase().includes('email') && !validateEmail(variable.value)) {
      errors.push({
        variable: variable.key,
        message: `Invalid email format: ${variable.value}`,
      });
    }

    if (variable.key.toLowerCase().includes('url') && !validateUrl(variable.value)) {
      errors.push({
        variable: variable.key,
        message: `Invalid URL format: ${variable.value}`,
      });
    }

    if (variable.key.toLowerCase().includes('port') && !validatePort(variable.value)) {
      errors.push({
        variable: variable.key,
        message: `Invalid port number: ${variable.value}`,
      });
    }

    if (variable.key.toLowerCase().endsWith('_hex') && !validateHex(variable.value)) {
      errors.push({
        variable: variable.key,
        message: `Invalid hex format: ${variable.value}`,
      });
    }

    if (variable.key.toLowerCase().includes('is_') && !validateBoolean(variable.value)) {
      warnings.push({
        variable: variable.key,
        message: `Value "${variable.value}" does not look like a boolean`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateEnvContent(content: string, rules: RegexRule[] = []): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  const lines = content.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) {
      warnings.push({
        variable: '(unknown)',
        message: `Invalid line format: ${line}`,
      });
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

    const parsedVariable: ParsedVariable = { key, value, isSecret: false };

    if (rules.length > 0) {
      const result = validateAgainstRules([parsedVariable], rules);
      errors.push(...result.errors);
      warnings.push(...result.warnings);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function inferVariableType(key: string, value: string): string {
  if (key.toLowerCase().includes('email')) return 'email';
  if (key.toLowerCase().includes('url') || key.toLowerCase().includes('endpoint')) return 'url';
  if (key.toLowerCase().includes('port')) return 'port';
  if (key.toLowerCase().includes('host')) return 'string';
  if (key.toLowerCase().includes('path')) return 'path';
  if (key.toLowerCase().includes('is_') || key.toLowerCase().includes('enabled') || key.toLowerCase().includes('enabled')) return 'boolean';
  if (key.toLowerCase().includes('count') || key.toLowerCase().includes('num')) return 'number';
  if (key.toLowerCase().includes('hex')) return 'hex';
  if (key.toLowerCase().includes('secret') || key.toLowerCase().includes('password') || key.toLowerCase().includes('key')) return 'secret';
  if (key.toLowerCase().includes('token')) return 'token';

  if (value === 'true' || value === 'false' || value === '1' || value === '0') return 'boolean';
  if (!isNaN(parseFloat(value)) && isFinite(parseFloat(value))) return 'number';
  if (validator.isEmail(value)) return 'email';
  if (validator.isURL(value)) return 'url';
  if (validateJson(value)) return 'json';

  return 'string';
}

export function suggestDefaultValue(key: string, inferredType: string): string {
  switch (inferredType) {
    case 'port':
      return '3000';
    case 'boolean':
      return 'false';
    case 'number':
      return '0';
    case 'email':
      return 'user@example.com';
    case 'url':
      return 'https://api.example.com';
    case 'secret':
    case 'token':
      return '';
    case 'path':
      return '/path/to/resource';
    default:
      return '';
  }
}
