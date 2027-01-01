import crypto from 'node:crypto';
import fs from 'node:fs';

let cachedServiceAccount = null;
let loadedFromEnv = false;
let cachedAccessToken = null;
let cachedTokenExpiresAt = 0;

function loadServiceAccount() {
  if (loadedFromEnv) return cachedServiceAccount;
  loadedFromEnv = true;
  try {
    const rawJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (rawJson) {
      cachedServiceAccount = JSON.parse(rawJson);
      return cachedServiceAccount;
    }
    const rawPath = String(process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim();
    if (rawPath && fs.existsSync(rawPath)) {
      cachedServiceAccount = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
      return cachedServiceAccount;
    }
  } catch (err) {
    console.error('[FCM] Failed to load Firebase service account:', err?.message || err);
  }
  return null;
}

export function isFcmConfigured() {
  const sa = loadServiceAccount();
  return Boolean(sa?.project_id && sa?.client_email && sa?.private_key);
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken() {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt - 5 * 60 * 1000) {
    return cachedAccessToken;
  }
  const sa = loadServiceAccount();
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('Firebase service account not configured');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  signer.end();
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${header}.${claim}.${signature}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }),
    signal: AbortSignal.timeout(10000)
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) {
    throw new Error(`FCM OAuth error (${resp.status}): ${data.error_description || data.error || 'unknown'}`);
  }

  cachedAccessToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

export async function sendFcmNotification(token, { title, body, tag = 'nexus-alert', url = '/' } = {}) {
  const sa = loadServiceAccount();
  if (!sa?.project_id) {
    return { ok: false, skipped: true, error: 'FCM not configured' };
  }
  const accessToken = await getAccessToken();
  const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: {
        token,
        notification: {
          title: String(title || 'Nexus'),
          body: String(body || 'New notification')
        },
        android: {
          priority: 'HIGH',
          notification: {
            tag: String(tag || 'nexus-alert'),
            sound: 'default',
            default_vibrate_timings: true
          }
        },
        data: {
          url: String(url || '/'),
          tag: String(tag || 'nexus-alert')
        }
      }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (resp.ok) return { ok: true };

  const errData = await resp.json().catch(() => ({}));
  const errCode = errData?.error?.details?.[0]?.errorCode || errData?.error?.status || '';
  const shouldDelete = errCode === 'UNREGISTERED' || resp.status === 404;
  return {
    ok: false,
    status: resp.status,
    shouldDelete,
    error: errData?.error?.message || `FCM HTTP ${resp.status}`
  };
}
