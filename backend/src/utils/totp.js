import crypto from 'crypto';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
let schemaReady = false;

export async function ensureTwoFactorSchema() {
  if (schemaReady) return;
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS totp_secret_enc TEXT,
      ADD COLUMN IF NOT EXISTS totp_pending_secret_enc TEXT,
      ADD COLUMN IF NOT EXISTS totp_recovery_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS totp_enabled_at TIMESTAMPTZ
  `);
  schemaReady = true;
}

function getEncryptionKey() {
  const seed = env.totpEncryptionKey || env.sessionSecret || 'dev_only_change_in_production';
  return crypto.createHash('sha256').update(`nexus-totp-key-v1:${seed}`).digest();
}

export function encryptTotpSecret(secretBase32) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(secretBase32), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str) {
  const clean = String(str || '')
    .toUpperCase()
    .replace(/=+$/g, '')
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri({ username, secret, issuer = 'Nexus' }) {
  const label = encodeURIComponent(`${issuer}:${username}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function hotp(secretBase32, counter, digits = 6) {
  const key = base32Decode(secretBase32);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 10 ** digits).padStart(digits, '0');
}

export function verifyTotpCode(secretBase32, token, windowSteps = 1) {
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanToken) || !secretBase32) return false;
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const tokenBuf = Buffer.from(cleanToken, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const candidate = hotp(secretBase32, currentStep + delta, 6);
    const candBuf = Buffer.from(candidate, 'utf8');
    if (tokenBuf.length === candBuf.length && crypto.timingSafeEqual(tokenBuf, candBuf)) {
      return true;
    }
  }
  return false;
}

export function hashRecoveryCode(code) {
  const normalized = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(`nexus-2fa-rec-v1:${normalized}`).digest('hex');
}

export function generateRecoveryCodes(count = 8) {
  const codes = [];
  const hashes = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    codes.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }
  return { codes, hashes };
}

export function consumeRecoveryCode(storedHashes, candidateCode) {
  if (!Array.isArray(storedHashes) || !candidateCode) return { matched: false, remaining: storedHashes || [] };
  const targetHash = hashRecoveryCode(candidateCode);
  const targetBuf = Buffer.from(targetHash, 'hex');
  let matchIndex = -1;
  for (let i = 0; i < storedHashes.length; i += 1) {
    const h = String(storedHashes[i] || '');
    if (!/^[0-9a-f]{64}$/i.test(h)) continue;
    const hBuf = Buffer.from(h, 'hex');
    if (hBuf.length === targetBuf.length && crypto.timingSafeEqual(hBuf, targetBuf)) {
      matchIndex = i;
      break;
    }
  }
  if (matchIndex === -1) return { matched: false, remaining: storedHashes };
  const remaining = storedHashes.filter((_, idx) => idx !== matchIndex);
  return { matched: true, remaining };
}
