import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import path from 'path';
import fs from 'fs-extra';
import {
  Project,
  Environment,
  Variable,
  VaultEntry,
  RegexRule,
} from '../types';

let db: SqlJsDatabase | null = null;
let dbPath: string = '';

export function getDbPath(customPath?: string): string {
  const homeDir = process.env.HOME || process.env.USERPROFILE || '.';
  const envlyDir = customPath || path.join(homeDir, '.envly');
  fs.ensureDirSync(envlyDir);
  return path.join(envlyDir, 'envly.db');
}

export async function initDatabase(dbPathParam?: string): Promise<SqlJsDatabase> {
  const dbPathFull = getDbPath(dbPathParam);
  dbPath = dbPathFull;

  if (db) {
    return db;
  }

  const SQL = await initSqlJs();

  if (fs.existsSync(dbPathFull)) {
    const buffer = fs.readFileSync(dbPathFull);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      root_path TEXT NOT NULL UNIQUE,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS environments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, name)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS variables (
      id TEXT PRIMARY KEY,
      environment_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT,
      is_secret INTEGER DEFAULT 0,
      source TEXT DEFAULT 'generated',
      regex_rule_id TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (environment_id) REFERENCES environments(id) ON DELETE CASCADE,
      UNIQUE(environment_id, key)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS vault_entries (
      id TEXT PRIMARY KEY,
      variable_id TEXT NOT NULL UNIQUE,
      encrypted_value BLOB NOT NULL,
      iv BLOB NOT NULL,
      auth_tag BLOB NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (variable_id) REFERENCES variables(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS regex_rules (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      pattern TEXT NOT NULL,
      description TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, name)
    )
  `);

  saveDatabase();

  return db;
}

export function getDatabase(): SqlJsDatabase {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase first.');
  }
  return db;
}

export function saveDatabase(): void {
  if (db && dbPath) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

export function closeDatabase(): void {
  if (db) {
    saveDatabase();
    db.close();
    db = null;
  }
}

export function createProject(id: string, name: string, rootPath: string): Project {
  const database = getDatabase();
  database.run(
    'INSERT INTO projects (id, name, root_path) VALUES (?, ?, ?)',
    [id, name, rootPath]
  );
  saveDatabase();
  return getProject(id)!;
}

export function getProject(id: string): Project | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM projects WHERE id = ?');
  stmt.bind([id]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      name: row.name as string,
      rootPath: row.root_path as string,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function getProjectByPath(rootPath: string): Project | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM projects WHERE root_path = ?');
  stmt.bind([rootPath]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      name: row.name as string,
      rootPath: row.root_path as string,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function listProjects(): Project[] {
  const database = getDatabase();
  const results: Project[] = [];
  const stmt = database.prepare('SELECT * FROM projects ORDER BY created_at DESC');

  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as string,
      name: row.name as string,
      rootPath: row.root_path as string,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    });
  }

  stmt.free();
  return results;
}

export function deleteProject(id: string): void {
  const database = getDatabase();
  database.run('DELETE FROM projects WHERE id = ?', [id]);
  saveDatabase();
}

export function createEnvironment(
  id: string,
  projectId: string,
  name: string,
  isDefault = false
): Environment {
  const database = getDatabase();
  database.run(
    'INSERT INTO environments (id, project_id, name, is_default) VALUES (?, ?, ?, ?)',
    [id, projectId, name, isDefault ? 1 : 0]
  );
  saveDatabase();
  return getEnvironment(id)!;
}

export function getEnvironment(id: string): Environment | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM environments WHERE id = ?');
  stmt.bind([id]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      isDefault: row.is_default as number,
      createdAt: row.created_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function listEnvironments(projectId: string): Environment[] {
  const database = getDatabase();
  const results: Environment[] = [];
  const stmt = database.prepare('SELECT * FROM environments WHERE project_id = ? ORDER BY created_at');
  stmt.bind([projectId]);

  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      isDefault: row.is_default as number,
      createdAt: row.created_at as string,
    });
  }

  stmt.free();
  return results;
}

export function getDefaultEnvironment(projectId: string): Environment | undefined {
  const database = getDatabase();
  const stmt = database.prepare(
    'SELECT * FROM environments WHERE project_id = ? AND is_default = 1'
  );
  stmt.bind([projectId]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      isDefault: row.is_default as number,
      createdAt: row.created_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function createVariable(
  id: string,
  environmentId: string,
  key: string,
  value: string | null,
  options: {
    isSecret?: boolean;
    source?: 'example' | 'user' | 'generated';
    regexRuleId?: string | null;
  } = {}
): Variable {
  const database = getDatabase();
  const { isSecret = false, source = 'generated', regexRuleId = null } = options;
  database.run(
    'INSERT INTO variables (id, environment_id, key, value, is_secret, source, regex_rule_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, environmentId, key, value, isSecret ? 1 : 0, source, regexRuleId]
  );
  saveDatabase();
  return getVariable(id)!;
}

export function getVariable(id: string): Variable | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM variables WHERE id = ?');
  stmt.bind([id]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      environmentId: row.environment_id as string,
      key: row.key as string,
      value: row.value as string | null,
      isSecret: row.is_secret as number,
      source: row.source as 'example' | 'user' | 'generated',
      regexRuleId: row.regex_rule_id as string | null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function listVariables(environmentId: string): Variable[] {
  const database = getDatabase();
  const results: Variable[] = [];
  const stmt = database.prepare('SELECT * FROM variables WHERE environment_id = ? ORDER BY key');
  stmt.bind([environmentId]);

  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as string,
      environmentId: row.environment_id as string,
      key: row.key as string,
      value: row.value as string | null,
      isSecret: row.is_secret as number,
      source: row.source as 'example' | 'user' | 'generated',
      regexRuleId: row.regex_rule_id as string | null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    });
  }

  stmt.free();
  return results;
}

export function updateVariable(id: string, value: string | null): void {
  const database = getDatabase();
  database.run(
    "UPDATE variables SET value = ?, updated_at = datetime('now') WHERE id = ?",
    [value, id]
  );
  saveDatabase();
}

export function deleteVariable(id: string): void {
  const database = getDatabase();
  database.run('DELETE FROM variables WHERE id = ?', [id]);
  saveDatabase();
}

export function upsertVariable(
  id: string,
  environmentId: string,
  key: string,
  value: string | null,
  options: {
    isSecret?: boolean;
    source?: 'example' | 'user' | 'generated';
    regexRuleId?: string | null;
  } = {}
): Variable {
  const existing = getVariableByKey(environmentId, key);
  if (existing) {
    updateVariable(existing.id, value);
    return getVariable(existing.id)!;
  }
  return createVariable(id, environmentId, key, value, options);
}

export function getVariableByKey(environmentId: string, key: string): Variable | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM variables WHERE environment_id = ? AND key = ?');
  stmt.bind([environmentId, key]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      environmentId: row.environment_id as string,
      key: row.key as string,
      value: row.value as string | null,
      isSecret: row.is_secret as number,
      source: row.source as 'example' | 'user' | 'generated',
      regexRuleId: row.regex_rule_id as string | null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function createVaultEntry(
  id: string,
  variableId: string,
  encryptedValue: Buffer,
  iv: Buffer,
  authTag: Buffer
): VaultEntry {
  const database = getDatabase();
  database.run(
    'INSERT INTO vault_entries (id, variable_id, encrypted_value, iv, auth_tag) VALUES (?, ?, ?, ?, ?)',
    [id, variableId, encryptedValue, iv, authTag]
  );
  saveDatabase();
  return getVaultEntry(id)!;
}

export function getVaultEntry(id: string): VaultEntry | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM vault_entries WHERE id = ?');
  stmt.bind([id]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      variableId: row.variable_id as string,
      encryptedValue: Buffer.from(row.encrypted_value as unknown as Uint8Array),
      iv: Buffer.from(row.iv as unknown as Uint8Array),
      authTag: Buffer.from(row.auth_tag as unknown as Uint8Array),
      createdAt: row.created_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function getVaultEntryByVariableId(variableId: string): VaultEntry | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM vault_entries WHERE variable_id = ?');
  stmt.bind([variableId]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      variableId: row.variable_id as string,
      encryptedValue: Buffer.from(row.encrypted_value as unknown as Uint8Array),
      iv: Buffer.from(row.iv as unknown as Uint8Array),
      authTag: Buffer.from(row.auth_tag as unknown as Uint8Array),
      createdAt: row.created_at as string,
    };
  }

  stmt.free();
  return undefined;
}

export function deleteVaultEntry(id: string): void {
  const database = getDatabase();
  database.run('DELETE FROM vault_entries WHERE id = ?', [id]);
  saveDatabase();
}

export function deleteVaultEntryByVariableId(variableId: string): void {
  const database = getDatabase();
  database.run('DELETE FROM vault_entries WHERE variable_id = ?', [variableId]);
  saveDatabase();
}

export function createRegexRule(
  id: string,
  projectId: string,
  name: string,
  pattern: string,
  description?: string | null
): RegexRule {
  const database = getDatabase();
  database.run(
    'INSERT INTO regex_rules (id, project_id, name, pattern, description) VALUES (?, ?, ?, ?, ?)',
    [id, projectId, name, pattern, description || null]
  );
  saveDatabase();
  return getRegexRule(id)!;
}

export function getRegexRule(id: string): RegexRule | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM regex_rules WHERE id = ?');
  stmt.bind([id]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      pattern: row.pattern as string,
      description: row.description as string | null,
    };
  }

  stmt.free();
  return undefined;
}

export function listRegexRules(projectId: string): RegexRule[] {
  const database = getDatabase();
  const results: RegexRule[] = [];
  const stmt = database.prepare('SELECT * FROM regex_rules WHERE project_id = ? ORDER BY name');
  stmt.bind([projectId]);

  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      pattern: row.pattern as string,
      description: row.description as string | null,
    });
  }

  stmt.free();
  return results;
}

export function getRegexRuleByName(projectId: string, name: string): RegexRule | undefined {
  const database = getDatabase();
  const stmt = database.prepare('SELECT * FROM regex_rules WHERE project_id = ? AND name = ?');
  stmt.bind([projectId, name]);

  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return {
      id: row.id as string,
      projectId: row.project_id as string,
      name: row.name as string,
      pattern: row.pattern as string,
      description: row.description as string | null,
    };
  }

  stmt.free();
  return undefined;
}

export function deleteRegexRule(id: string): void {
  const database = getDatabase();
  database.run('DELETE FROM regex_rules WHERE id = ?', [id]);
  saveDatabase();
}

export function getAllVaultEntries(): VaultEntry[] {
  const database = getDatabase();
  const results: VaultEntry[] = [];
  const stmt = database.prepare('SELECT * FROM vault_entries');

  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as string,
      variableId: row.variable_id as string,
      encryptedValue: Buffer.from(row.encrypted_value as unknown as Uint8Array),
      iv: Buffer.from(row.iv as unknown as Uint8Array),
      authTag: Buffer.from(row.auth_tag as unknown as Uint8Array),
      createdAt: row.created_at as string,
    });
  }

  stmt.free();
  return results;
}
