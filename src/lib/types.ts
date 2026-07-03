export interface Project {
  id: string;
  name: string;
  rootPath: string;
  createdAt: string;
  updatedAt: string;
}

export interface Environment {
  id: string;
  projectId: string;
  name: string;
  isDefault: number;
  createdAt: string;
}

export interface Variable {
  id: string;
  environmentId: string;
  key: string;
  value: string | null;
  isSecret: number;
  source: 'example' | 'user' | 'generated';
  regexRuleId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultEntry {
  id: string;
  variableId: string;
  encryptedValue: Buffer;
  iv: Buffer;
  authTag: Buffer;
  createdAt: string;
}

export interface RegexRule {
  id: string;
  projectId: string;
  name: string;
  pattern: string;
  description: string | null;
}

export interface EnvlyConfig {
  vaultPath?: string;
  regexRules?: RegexRuleConfig[];
  integrations?: IntegrationConfig;
  telemetry?: boolean;
}

export interface RegexRuleConfig {
  name: string;
  pattern: string;
  description?: string;
}

export interface IntegrationConfig {
  docker?: boolean;
  githubActions?: boolean;
  heroku?: boolean;
  vercel?: boolean;
  aws?: boolean;
}

export interface VaultSession {
  isUnlocked: boolean;
  encryptionKey: Buffer | null;
  token: string | null;
  expiresAt: Date | null;
}

export interface ScanResult {
  path: string;
  variables: ParsedVariable[];
}

export interface ParsedVariable {
  key: string;
  value: string;
  isSecret: boolean;
  comment?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  variable: string;
  message: string;
}

export interface ValidationWarning {
  variable: string;
  message: string;
}

export interface DiffResult {
  added: string[];
  removed: string[];
  changed: ChangedVariable[];
}

export interface ChangedVariable {
  key: string;
  oldValue: string;
  newValue: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
