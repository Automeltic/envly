import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const SALT_LENGTH = 32;
const PBKDF2_ITERATIONS = 600000;
const DIGEST = 'sha512';

export interface EncryptedData {
  encryptedValue: Buffer;
  iv: Buffer;
  authTag: Buffer;
}

export interface KeyDerivationResult {
  key: Buffer;
  salt: Buffer;
}

export function deriveKey(passphrase: string, salt?: Buffer): KeyDerivationResult {
  const useSalt = salt || crypto.randomBytes(SALT_LENGTH);
  const key = crypto.pbkdf2Sync(
    passphrase,
    useSalt,
    PBKDF2_ITERATIONS,
    KEY_LENGTH,
    DIGEST
  );
  return { key, salt: useSalt };
}

export function encrypt(plaintext: string, key: Buffer): EncryptedData {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return {
    encryptedValue: encrypted,
    iv,
    authTag,
  };
}

export function decrypt(
  encryptedValue: Buffer,
  iv: Buffer,
  authTag: Buffer,
  key: Buffer
): string {
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encryptedValue),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

export function encryptWithPassphrase(
  plaintext: string,
  passphrase: string
): { data: EncryptedData; salt: Buffer } {
  const { key, salt } = deriveKey(passphrase);
  const data = encrypt(plaintext, key);
  return { data, salt };
}

export function decryptWithPassphrase(
  encryptedValue: Buffer,
  iv: Buffer,
  authTag: Buffer,
  passphrase: string,
  salt: Buffer
): string {
  const { key } = deriveKey(passphrase, salt);
  return decrypt(encryptedValue, iv, authTag, key);
}

export function generateRandomHex(length: number): string {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

export function hashPassphrase(passphrase: string, salt: Buffer): string {
  return crypto
    .pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, 64, DIGEST)
    .toString('hex');
}

export function verifyPassphrase(
  passphrase: string,
  salt: Buffer,
  expectedHash: string
): boolean {
  const hash = hashPassphrase(passphrase, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(expectedHash, 'hex'));
}
