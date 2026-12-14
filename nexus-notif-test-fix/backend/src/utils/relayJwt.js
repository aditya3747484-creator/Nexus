import crypto from 'node:crypto';

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function signRelayDeviceJwt(payload, secret, ttlSeconds = 30 * 24 * 60 * 60) {
  if (!secret) {
    throw new Error('RELAY_JWT_SECRET is not configured on Fedora.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds
  };

  const headerPart = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadPart = toBase64Url(JSON.stringify(fullPayload));
  const signingInput = `${headerPart}.${payloadPart}`;
  const sig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  return {
    token: `${signingInput}.${toBase64Url(sig)}`,
    expiresAt: new Date((nowSec + ttlSeconds) * 1000).toISOString()
  };
}
