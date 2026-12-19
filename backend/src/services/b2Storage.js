import crypto from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 20000;

function readConfig() {
  const endpointRaw = String(process.env.B2_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = String(process.env.B2_BUCKET || '').trim();
  const keyId = String(process.env.B2_KEY_ID || '').trim();
  const applicationKey = String(process.env.B2_APPLICATION_KEY || '').trim();
  const explicitRegion = String(process.env.B2_REGION || '').trim();

  if (!endpointRaw || !bucket || !keyId || !applicationKey) {
    return null;
  }

  let normalizedEndpoint = endpointRaw;
  if (!/^https?:\/\//i.test(normalizedEndpoint)) {
    normalizedEndpoint = `https://${normalizedEndpoint}`;
  }

  let host;
  try {
    host = new URL(normalizedEndpoint).host;
  } catch {
    return null;
  }

  let region = explicitRegion;
  if (!region) {
    // Auto-extract region from endpoints like s3.us-west-004.backblazeb2.com
    const match = host.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
    region = match ? match[1] : 'us-west-004';
  }

  return {
    endpoint: normalizedEndpoint,
    host,
    bucket,
    keyId,
    applicationKey,
    region
  };
}

export function isB2Configured() {
  return readConfig() !== null;
}

export function buildAttachmentKey({ messageId, fileName }) {
  const safeBase = String(fileName || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'file';
  const rand = crypto.randomBytes(6).toString('hex');
  return `attachments/${messageId}/${Date.now()}-${rand}-${safeBase}`;
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value, 'utf8').digest();
}

function encodeS3Path(key) {
  return String(key)
    .split('/')
    .map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/');
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8) // YYYYMMDD
  };
}

function buildSignedRequest({ cfg, method, key, body = null, contentType = '' }) {
  const { amzDate, dateStamp } = formatAmzDate();
  const payload = body === null ? Buffer.alloc(0) : Buffer.isBuffer(body) ? body : Buffer.from(body);
  const payloadHash = sha256Hex(payload);

  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeS3Path(key)}`;
  const url = `${cfg.endpoint}${canonicalUri}`;

  const headersToSign = {
    host: cfg.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  if (contentType) {
    headersToSign['content-type'] = contentType;
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${String(headersToSign[k]).trim()}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`AWS4${cfg.applicationKey}`, dateStamp);
  const kRegion = hmac(kDate, cfg.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders = {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: authorization
  };
  if (contentType) {
    fetchHeaders['Content-Type'] = contentType;
  }

  return { url, headers: fetchHeaders, payload };
}

async function fetchWithTimeout(url, options, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadAttachmentBuffer({ key, buffer, contentType }) {
  const cfg = readConfig();
  if (!cfg) {
    throw new Error('Backblaze B2 is not configured.');
  }
  const { url, headers, payload } = buildSignedRequest({
    cfg,
    method: 'PUT',
    key,
    body: buffer,
    contentType: contentType || 'application/octet-stream'
  });
  const res = await fetchWithTimeout(url, {
    method: 'PUT',
    headers,
    body: payload
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`B2 upload failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`);
  }
  return { key, provider: 'b2' };
}

export async function downloadAttachmentBuffer(key) {
  const cfg = readConfig();
  if (!cfg) {
    throw new Error('Backblaze B2 is not configured.');
  }
  const { url, headers } = buildSignedRequest({
    cfg,
    method: 'GET',
    key
  });
  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`B2 download failed (HTTP ${res.status})`);
  }
  const arrBuf = await res.arrayBuffer();
  return Buffer.from(arrBuf);
}

export async function deleteAttachmentObject(key) {
  if (!key) return false;
  const cfg = readConfig();
  if (!cfg) return false;
  try {
    const { url, headers } = buildSignedRequest({
      cfg,
      method: 'DELETE',
      key
    });
    const res = await fetchWithTimeout(url, {
      method: 'DELETE',
      headers
    }, 10000);
    return res.ok || res.status === 404;
  } catch (err) {
    console.warn('[b2] Delete skipped:', err?.message || err);
    return false;
  }
}

export async function deleteAttachmentObjects(keys) {
  const list = Array.isArray(keys) ? keys.filter(Boolean) : [];
  if (!list.length || !isB2Configured()) return;
  await Promise.allSettled(list.map((k) => deleteAttachmentObject(k)));
}

export function buildScopedKey({ prefix = 'cloud', fileName = 'file' }) {
  const safePrefix = String(prefix || 'cloud').replace(/^\/+|\/+$/g, '');
  const safeBase = String(fileName || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'file';
  const rand = crypto.randomBytes(6).toString('hex');
  return `${safePrefix}/${Date.now()}-${rand}-${safeBase}`;
}

export function getB2PublicConfig() {
  const cfg = readConfig();
  if (!cfg) {
    return { configured: false, bucket: null, region: null, endpoint: null, maxUploadMb: Number(process.env.MAX_ATTACHMENT_MB || 15) };
  }
  return {
    configured: true,
    bucket: cfg.bucket,
    region: cfg.region,
    endpoint: cfg.endpoint,
    maxUploadMb: Number(process.env.MAX_ATTACHMENT_MB || 15)
  };
}

export async function probeB2Availability() {
  const cfg = readConfig();
  if (!cfg) {
    return { configured: false, online: false, latencyMs: null, statusCode: null, error: 'Backblaze B2 environment variables are missing.' };
  }

  const startedAt = Date.now();
  try {
    // Lightweight signed ListObjectsV2 check (max-keys=1) against the private bucket
    const { amzDate, dateStamp } = formatAmzDate();
    const canonicalUri = `/${encodeURIComponent(cfg.bucket)}`;
    const canonicalQuery = 'list-type=2&max-keys=1';
    const payloadHash = sha256Hex(Buffer.alloc(0));
    const canonicalHeaders = `host:${cfg.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = ['GET', canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
    const kDate = hmac(`AWS4${cfg.applicationKey}`, dateStamp);
    const kRegion = hmac(kDate, cfg.region);
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await fetchWithTimeout(`${cfg.endpoint}${canonicalUri}?${canonicalQuery}`, {
      method: 'GET',
      headers: {
        'x-amz-date': amzDate,
        'x-amz-content-sha256': payloadHash,
        Authorization: authorization
      }
    }, 10000);

    const latencyMs = Date.now() - startedAt;
    if (res.ok) {
      return { configured: true, online: true, latencyMs, statusCode: res.status, error: null, checkedAt: new Date().toISOString() };
    }
    return { configured: true, online: false, latencyMs, statusCode: res.status, error: `HTTP ${res.status} from Backblaze B2`, checkedAt: new Date().toISOString() };
  } catch (err) {
    return {
      configured: true,
      online: false,
      latencyMs: Date.now() - startedAt,
      statusCode: null,
      error: err?.name === 'AbortError' ? 'Connection timed out (10s)' : (err?.message || 'Fetch failed'),
      checkedAt: new Date().toISOString()
    };
  }
}
