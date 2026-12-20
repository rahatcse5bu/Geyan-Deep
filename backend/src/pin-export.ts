import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from './env.js';

// Keep the export key separate from the signing secret. Login still uses scrypt.
const key = /^[0-9a-f]{64}$/i.test(env.pinExportKey) && env.pinExportKey !== env.jwtSecret
  ? Buffer.from(env.pinExportKey, 'hex') : null;
export const pinExportEnabled = !!key;

export function encryptPin(pin: string, pinHash: string) {
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  // Bind the copy to this particular issue of the PIN, including its random salt.
  cipher.setAAD(Buffer.from(pinHash));
  const data = Buffer.concat([cipher.update(pin), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function readPin(encrypted: string | null | undefined, pinHash: string) {
  if (!key || !encrypted) return null;
  const data = Buffer.from(encrypted, 'base64');
  if (data.length !== 12 + 16 + 6) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(pinHash));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString();
  } catch {
    // An old key, a changed hash or a damaged record must never produce a stale PIN.
    return null;
  }
}
