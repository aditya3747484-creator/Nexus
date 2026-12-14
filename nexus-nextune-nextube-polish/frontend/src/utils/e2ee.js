// Client-side End-to-End Encryption (AES-256-GCM + PBKDF2)
// Keys never leave the browser.

const PREFIX = 'e2ee:v1:';
const SALT = 'nexus-private-space-e2ee-v1';

function getStorageKey(userId) {
  return `nexus_e2ee_jwk_${userId}`;
}

function getEnabledKey(userId) {
  return `nexus_e2ee_enabled_${userId}`;
}

function toBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveE2eeKey(passphrase) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase.trim()),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(SALT),
      iterations: 150000,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function getKeyFingerprint(key) {
  if (!key) return '';
  const jwk = await crypto.subtle.exportKey('jwk', key);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jwk.k || ''));
  return Array.from(new Uint8Array(digest))
    .slice(0, 4)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('-');
}

export async function saveE2eeKey(userId, key, enabled = true) {
  const jwk = await crypto.subtle.exportKey('jwk', key);
  localStorage.setItem(getStorageKey(userId), JSON.stringify(jwk));
  localStorage.setItem(getEnabledKey(userId), enabled ? '1' : '0');
}

export function setE2eeEnabledFlag(userId, enabled) {
  localStorage.setItem(getEnabledKey(userId), enabled ? '1' : '0');
}

export function clearE2eeKey(userId) {
  localStorage.removeItem(getStorageKey(userId));
  localStorage.removeItem(getEnabledKey(userId));
}

export async function loadE2eeState(userId) {
  try {
    const rawJwk = localStorage.getItem(getStorageKey(userId));
    const enabled = localStorage.getItem(getEnabledKey(userId)) === '1';
    if (!rawJwk) return { key: null, enabled: false, fingerprint: '' };
    const jwk = JSON.parse(rawJwk);
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const fingerprint = await getKeyFingerprint(key);
    return { key, enabled, fingerprint };
  } catch {
    return { key: null, enabled: false, fingerprint: '' };
  }
}

export function isEncryptedPayload(text) {
  return typeof text === 'string' && text.startsWith(PREFIX);
}

export async function encryptText(plainText, key) {
  if (!plainText || !key) return plainText;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plainText);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `${PREFIX}${toBase64(iv)}:${toBase64(cipherBuf)}`;
}

export async function decryptText(payload, key) {
  if (!isEncryptedPayload(payload)) {
    return { text: payload || '', encrypted: false, locked: false };
  }
  if (!key) {
    return { text: 'Encrypted message — set your E2EE key to read', encrypted: true, locked: true };
  }
  try {
    const rest = payload.slice(PREFIX.length);
    const [ivB64, cipherB64] = rest.split(':');
    if (!ivB64 || !cipherB64) {
      return { text: 'Encrypted message (invalid format)', encrypted: true, locked: true };
    }
    const iv = fromBase64(ivB64);
    const cipherBytes = fromBase64(cipherB64);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    return {
      text: new TextDecoder().decode(plainBuf),
      encrypted: true,
      locked: false
    };
  } catch {
    return {
      text: 'Encrypted with a different E2EE key',
      encrypted: true,
      locked: true
    };
  }
}
