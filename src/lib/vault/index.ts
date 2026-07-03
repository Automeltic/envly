import path from 'path';
import fs from 'fs-extra';
import { v4 as uuidv4 } from 'uuid';
import {
  encrypt,
  decrypt,
  deriveKey,
  encryptWithPassphrase,
  decryptWithPassphrase,
  hashPassphrase,
  verifyPassphrase,
  EncryptedData,
} from '../encryption/crypto';
import {
  createVaultEntry,
  getVaultEntryByVariableId,
  deleteVaultEntryByVariableId,
  getAllVaultEntries,
  getVariable,
  getDatabase,
} from '../database';
import { VaultSession } from '../types';

const VAULT_SALT_FILE = 'vault.salt';
const VAULT_HASH_FILE = 'vault.hash';

let vaultSession: VaultSession = {
  isUnlocked: false,
  encryptionKey: null,
  token: null,
  expiresAt: null,
};

export function getVaultDir(customPath?: string): string {
  const homeDir = process.env.HOME || process.env.USERPROFILE || '.';
  return customPath || path.join(homeDir, '.envly');
}

export function isVaultInitialized(vaultPath?: string): boolean {
  const vaultDir = getVaultDir(vaultPath);
  return (
    fs.existsSync(path.join(vaultDir, VAULT_SALT_FILE)) &&
    fs.existsSync(path.join(vaultDir, VAULT_HASH_FILE))
  );
}

export function isVaultUnlocked(): boolean {
  return vaultSession.isUnlocked;
}

export function getVaultSession(): VaultSession {
  return { ...vaultSession };
}

export function initVault(passphrase: string, vaultPath?: string): void {
  const vaultDir = getVaultDir(vaultPath);
  fs.ensureDirSync(vaultDir);

  const salt = require('crypto').randomBytes(32);
  const hash = hashPassphrase(passphrase, salt);

  fs.writeFileSync(path.join(vaultDir, VAULT_SALT_FILE), salt);
  fs.writeFileSync(path.join(vaultDir, VAULT_HASH_FILE), hash);
}

export function unlockVault(passphrase: string, vaultPath?: string): boolean {
  const vaultDir = getVaultDir(vaultPath);
  const saltPath = path.join(vaultDir, VAULT_SALT_FILE);
  const hashPath = path.join(vaultDir, VAULT_HASH_FILE);

  if (!fs.existsSync(saltPath) || !fs.existsSync(hashPath)) {
    throw new Error('Vault is not initialized. Run "envly vault init" first.');
  }

  const salt = fs.readFileSync(saltPath);
  const storedHash = fs.readFileSync(hashPath, 'utf8');

  if (!verifyPassphrase(passphrase, salt, storedHash)) {
    return false;
  }

  const { key } = deriveKey(passphrase, salt);
  vaultSession = {
    isUnlocked: true,
    encryptionKey: key,
    token: null,
    expiresAt: null,
  };

  return true;
}

export function lockVault(): void {
  vaultSession = {
    isUnlocked: false,
    encryptionKey: null,
    token: null,
    expiresAt: null,
  };
}

export function storeSecret(
  variableId: string,
  value: string,
  vaultPath?: string
): void {
  if (!vaultSession.isUnlocked || !vaultSession.encryptionKey) {
    throw new Error('Vault is locked. Run "envly vault unlock" first.');
  }

  const existing = getVaultEntryByVariableId(variableId);
  if (existing) {
    deleteVaultEntryByVariableId(variableId);
  }

  const encrypted = encrypt(value, vaultSession.encryptionKey);
  const id = uuidv4();

  createVaultEntry(id, variableId, encrypted.encryptedValue, encrypted.iv, encrypted.authTag);
}

export function retrieveSecret(variableId: string, vaultPath?: string): string | null {
  if (!vaultSession.isUnlocked || !vaultSession.encryptionKey) {
    throw new Error('Vault is locked. Run "envly vault unlock" first.');
  }

  const entry = getVaultEntryByVariableId(variableId);
  if (!entry) {
    return null;
  }

  try {
    return decrypt(
      entry.encryptedValue,
      entry.iv,
      entry.authTag,
      vaultSession.encryptionKey
    );
  } catch {
    throw new Error('Failed to decrypt secret. The vault may have been tampered with.');
  }
}

export function listSecretVariableIds(): string[] {
  const entries = getAllVaultEntries();
  return entries.map((e) => e.variableId);
}

export function deleteSecret(variableId: string): void {
  deleteVaultEntryByVariableId(variableId);
}

export function backupVault(vaultPath?: string): string {
  const vaultDir = getVaultDir(vaultPath);
  const backupDir = path.join(vaultDir, 'backups');
  fs.ensureDirSync(backupDir);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `vault-backup-${timestamp}.db`);

  const dbPath = path.join(vaultDir, 'envly.db');
  if (fs.existsSync(dbPath)) {
    fs.copyFileSync(dbPath, backupFile);
  }

  return backupFile;
}

export function restoreVault(backupFile: string, vaultPath?: string): void {
  const vaultDir = getVaultDir(vaultPath);
  const dbPath = path.join(vaultDir, 'envly.db');
  fs.copyFileSync(backupFile, dbPath);
}

export function listBackups(vaultPath?: string): string[] {
  const vaultDir = getVaultDir(vaultPath);
  const backupDir = path.join(vaultDir, 'backups');

  if (!fs.existsSync(backupDir)) {
    return [];
  }

  return fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
}
