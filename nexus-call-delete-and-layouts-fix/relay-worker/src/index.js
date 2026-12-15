import { DurableObject } from 'cloudflare:workers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PAYLOAD_BYTES = 32 * 1024;

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isPagesOrigin = /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin);
  const isCapacitorOrigin =
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    origin === 'capacitor://localhost';
  const allowOrigin =
    allowed.length === 0
      ? '*'
      : allowed.includes(origin) || isPagesOrigin || isCapacitorOrigin
        ? origin
        : allowed[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}


function normalizeLivekitConfig(env) {
  let url = String(env.LIVEKIT_URL || '').trim().replace(/\/+$/, '');
  if (url.startsWith('https://')) url = 'wss://' + url.slice(8);
  else if (url.startsWith('http://')) url = 'ws://' + url.slice(7);
  const apiKey = String(env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = String(env.LIVEKIT_API_SECRET || '').trim();
  return { url, apiKey, apiSecret };
}

async function signLivekitToken(apiKey, apiSecret, { identity, name, roomName, ttlSeconds = 7200 }) {
  const cleanKey = String(apiKey || '').trim();
  const cleanSecret = String(apiSecret || '').trim();
  const nowSec = Math.floor(Date.now() / 1000);
  const claims = {
    iss: cleanKey,
    sub: String(identity),
    name: String(name || identity),
    nbf: nowSec - 10,
    exp: nowSec + ttlSeconds,
    jti: String(identity),
    video: {
      roomJoin: true,
      room: String(roomName),
      canPublish: true,
      canSubscribe: true,
      canPublishData: true
    }
  };
  const enc = new TextEncoder();
  const headerPart = uint8ArrayToBase64Url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadPart = uint8ArrayToBase64Url(enc.encode(JSON.stringify(claims)));
  const signingInput = `${headerPart}.${payloadPart}`;
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(cleanSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
  return `${signingInput}.${uint8ArrayToBase64Url(new Uint8Array(sig))}`;
}

async function ensureCallLogsTable(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS call_logs (
      call_id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      caller_id TEXT NOT NULL,
      callee_id TEXT NOT NULL,
      call_type TEXT NOT NULL CHECK (call_type IN ('audio', 'video')),
      room_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'active', 'completed', 'declined', 'missed', 'failed')),
      end_reason TEXT,
      started_at TEXT NOT NULL,
      answered_at TEXT,
      ended_at TEXT,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synchronised')),
      fedora_synced_at TEXT,
      created_at TEXT NOT NULL
    )`
  ).run();
}

function jsonResponse(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(request, env)
    }
  });
}

function uint8ArrayToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signDeviceJwt(claims, secret, ttlSeconds = 30 * 24 * 60 * 60) {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullClaims = { ...claims, iat: nowSec, exp: nowSec + ttlSeconds };
  const enc = new TextEncoder();
  const headerPart = uint8ArrayToBase64Url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadPart = uint8ArrayToBase64Url(enc.encode(JSON.stringify(fullClaims)));
  const signingInput = `${headerPart}.${payloadPart}`;
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
  return {
    token: `${signingInput}.${uint8ArrayToBase64Url(new Uint8Array(sig))}`,
    expiresAt: new Date((nowSec + ttlSeconds) * 1000).toISOString()
  };
}

async function verifyPbkdf2Password(password, saltHex, expectedHex) {
  if (!password || !saltHex || !expectedHex) return false;
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 100000, hash: 'SHA-256' },
    baseKey,
    256
  );
  const derivedHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return constantTimeEqual(derivedHex, expectedHex);
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function base64UrlToUint8Array(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function verifyDeviceJwtToken(token, env) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || !env.RELAY_JWT_SECRET) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(env.RELAY_JWT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlToUint8Array(sigB64),
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    );
    if (!valid) return null;

    const claims = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims.userId || !claims.deviceId || !claims.exp || claims.exp < nowSec) {
      return null;
    }

    const revoked = await env.DB.prepare(
      'SELECT device_id FROM revoked_devices WHERE device_id = ? LIMIT 1'
    )
      .bind(String(claims.deviceId))
      .first();

    if (revoked) return null;
    return claims;
  } catch {
    return null;
  }
}

async function verifyDeviceJwt(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  return verifyDeviceJwtToken(auth.slice(7).trim(), env);
}

function verifyFedoraAuth(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.FEDORA_SYNC_SECRET) return false;
  return constantTimeEqual(auth.slice(7).trim(), env.FEDORA_SYNC_SECRET);
}

function computeServerStatus(row) {
  if (!row || !row.last_heartbeat_at) return 'offline';
  const ageMs = Date.now() - Date.parse(row.last_heartbeat_at);
  if (!Number.isFinite(ageMs)) return 'offline';
  if (ageMs <= 90_000) {
    return row.status === 'synchronising' ? 'synchronising' : 'online';
  }
  if (ageMs <= 300_000) return 'reconnecting';
  return 'offline';
}

async function notifyPairRoom(env, eventPayload) {
  if (!env.RELAY_ROOM) return;
  try {
    const id = env.RELAY_ROOM.idFromName('global-pair');
    const stub = env.RELAY_ROOM.get(id);
    await stub.fetch('https://relay-room.internal/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventPayload)
    });
  } catch {
    // Non-fatal: D1 fallback polling still delivers
  }
}

async function sendNtfyWakeup(env, title, message) {
  const topic = String(env.NTFY_TOPIC || '').trim();
  if (!topic) return;
  const baseUrl = String(env.NTFY_URL || 'https://ntfy.sh').replace(/\/+$/, '');
  try {
    await fetch(`${baseUrl}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: {
        Title: title,
        Priority: 'high',
        Tags: 'speech_balloon'
      },
      body: message
    });
  } catch {
    // Optional notification failure should never block relay
  }
}

function extractYtText(obj) {
  if (!obj) return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function parseDurationToSeconds(text = '') {
  const parts = String(text).trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function collectYouTubeVideos(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object' || out.length >= 28) return out;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectYouTubeVideos(item, out, seen);
      if (out.length >= 28) break;
    }
    return out;
  }
  const vr = node.videoRenderer;
  if (vr?.videoId && !seen.has(vr.videoId)) {
    seen.add(vr.videoId);
    const durText = extractYtText(vr.lengthText);
    const durSec = parseDurationToSeconds(durText);
    const thumbs = vr.thumbnail?.thumbnails || [];
    const thumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
    out.push({
      videoId: vr.videoId,
      title: extractYtText(vr.title) || 'Untitled',
      channelTitle: extractYtText(vr.ownerText || vr.longBylineText || vr.shortBylineText) || 'YouTube',
      channelId: vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
      thumbnailUrl: thumb,
      durationText: durText,
      durationSec: durSec,
      isShort: durSec > 0 && durSec <= 60
    });
  }
  const rr = node.reelItemRenderer;
  if (rr?.videoId && !seen.has(rr.videoId)) {
    seen.add(rr.videoId);
    const thumbs = rr.thumbnail?.thumbnails || [];
    out.push({
      videoId: rr.videoId,
      title: extractYtText(rr.headline) || 'Short',
      channelTitle: 'YouTube Shorts',
      channelId: '',
      thumbnailUrl: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${rr.videoId}/hqdefault.jpg`,
      durationText: '0:45',
      durationSec: 45,
      isShort: true
    });
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      collectYouTubeVideos(val, out, seen);
      if (out.length >= 28) break;
    }
  }
  return out;
}

async function fetchEdgeYouTubeSearch(query, { isMusic = false } = {}) {
  const q = isMusic ? `${query} song audio` : query;
  const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const resp = await fetch(ytUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'
    }
  });
  if (!resp.ok) throw new Error(`YouTube edge search failed (${resp.status})`);
  const html = await resp.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!match) return [];
  const data = JSON.parse(match[1]);
  const videos = collectYouTubeVideos(data);
  if (isMusic) {
    return videos.map((v) => ({
      videoId: v.videoId,
      title: v.title,
      artist: v.channelTitle,
      thumbnailUrl: v.thumbnailUrl,
      durationText: v.durationText
    }));
  }
  return videos;
}

export class PairRelayRoom extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const userId = url.searchParams.get('userId') || '';
      const deviceId = url.searchParams.get('deviceId') || '';
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const tags = [];
      if (userId) tags.push(`user:${userId}`);
      if (deviceId) tags.push(`device:${deviceId}`);
      this.ctx.acceptWebSocket(server, tags);

      server.send(JSON.stringify({ type: 'relay:connected', userId, deviceId, ts: new Date().toISOString() }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/broadcast' && request.method === 'POST') {
      const payload = await request.json().catch(() => null);
      if (!payload) return new Response('Bad payload', { status: 400 });
      const text = JSON.stringify(payload);
      const targetUserIds = Array.isArray(payload.targetUserIds) ? payload.targetUserIds.map(String) : null;

      const sockets = targetUserIds && targetUserIds.length > 0
        ? targetUserIds.flatMap((uid) => this.ctx.getWebSockets(`user:${uid}`))
        : this.ctx.getWebSockets();

      const seen = new Set();
      for (const ws of sockets) {
        if (seen.has(ws)) continue;
        seen.add(ws);
        try {
          ws.send(text);
        } catch {
          try { ws.close(1011, 'Send failed'); } catch {}
        }
      }
      return new Response(JSON.stringify({ ok: true, deliveredSockets: seen.size }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws, message) {
    try {
      const data = typeof message === 'string' ? JSON.parse(message) : null;
      if (data?.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      }
    } catch {
      // Ignore malformed client frames
    }
  }

  async webSocketClose(ws) {
    try { ws.close(1000, 'Closed'); } catch {}
  }

  async webSocketError(ws) {
    try { ws.close(1011, 'Error'); } catch {}
  }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // 0. Real-Time WebSocket Upgrade via Durable Object
      if (path === '/relay/ws' && request.method === 'GET') {
        const token = url.searchParams.get('token') || '';
        const claims = await verifyDeviceJwtToken(token, env);
        if (!claims) {
          return new Response('Unauthorized device', { status: 401 });
        }
        if (!env.RELAY_ROOM) {
          return new Response('Relay WebSocket room not configured', { status: 503 });
        }
        const id = env.RELAY_ROOM.idFromName('global-pair');
        const stub = env.RELAY_ROOM.get(id);
        const wsUrl = new URL('https://relay-room.internal/ws');
        wsUrl.searchParams.set('userId', String(claims.userId));
        wsUrl.searchParams.set('deviceId', String(claims.deviceId));
        return stub.fetch(new Request(wsUrl.toString(), request));
      }

      // 1. Relay & Fedora Health
      if (path === '/relay/health' && request.method === 'GET') {
        const row = await env.DB.prepare(
          'SELECT status, last_heartbeat_at, last_sync_at FROM server_health WHERE id = 1'
        ).first();
        return jsonResponse(
          {
            relay: 'online',
            websocket: Boolean(env.RELAY_ROOM),
            retentionDays: Math.max(1, Number.parseInt(String(env.RETENTION_DAYS || '5'), 10) || 5),
            fedoraStatus: computeServerStatus(row),
            lastHeartbeatAt: row?.last_heartbeat_at || null,
            lastSyncAt: row?.last_sync_at || null
          },
          200,
          request,
          env
        );
      }

      // 2. Phone: Submit message idempotently + Instant Durable Object Push
      if (path === '/relay/messages' && request.method === 'POST') {
        const claims = await verifyDeviceJwt(request, env);
        if (!claims) return jsonResponse({ error: 'Unauthorized device' }, 401, request, env);

        const body = await request.json().catch(() => null);
        if (!body || !UUID_RE.test(String(body.client_message_id || ''))) {
          return jsonResponse({ error: 'Valid client_message_id (UUID) is required.' }, 400, request, env);
        }

        const recipientId = String(body.recipient_id || '').trim();
        const encryptedPayload = String(body.encrypted_payload || '');
        if (!recipientId || !encryptedPayload || encryptedPayload.length > MAX_PAYLOAD_BYTES) {
          return jsonResponse({ error: 'Invalid recipient_id or payload.' }, 400, request, env);
        }

        const nowIso = new Date().toISOString();
        const createdAt = body.created_at ? String(body.created_at) : nowIso;
        const conversationId = String(body.conversation_id || [claims.userId, recipientId].sort().join(':'));
        const replyToClientId = body.reply_to_client_id ? String(body.reply_to_client_id) : null;
        const seq = Number.isFinite(Number(body.client_sequence_number))
          ? Number(body.client_sequence_number)
          : 0;
        const version = Number.isFinite(Number(body.message_version))
          ? Number(body.message_version)
          : 1;

        const existing = await env.DB.prepare(
          'SELECT client_message_id, relay_received_at, sync_status, delivery_status FROM relay_messages WHERE client_message_id = ?'
        )
          .bind(body.client_message_id)
          .first();

        if (existing) {
          return jsonResponse(
            {
              ok: true,
              duplicate: true,
              client_message_id: existing.client_message_id,
              relay_received_at: existing.relay_received_at,
              relay_status: 'accepted',
              delivery_status: existing.delivery_status,
              sync_status: existing.sync_status
            },
            200,
            request,
            env
          );
        }

        const senderId = String(claims.userId);
        const senderDeviceId = String(claims.deviceId);

        await env.DB.prepare(
          `INSERT INTO relay_messages (
             client_message_id, conversation_id, sender_id, recipient_id, encrypted_payload,
             reply_to_client_id, sender_device_id, client_sequence_number, message_version,
             created_at, relay_received_at, relay_status, delivery_status, sync_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'accepted', 'pending', 'pending')`
        )
          .bind(
            body.client_message_id,
            conversationId,
            senderId,
            recipientId,
            encryptedPayload,
            replyToClientId,
            senderDeviceId,
            seq,
            version,
            createdAt,
            nowIso
          )
          .run();

        const pushedMessage = {
          client_message_id: body.client_message_id,
          conversation_id: conversationId,
          sender_id: senderId,
          recipient_id: recipientId,
          encrypted_payload: encryptedPayload,
          reply_to_client_id: replyToClientId,
          sender_device_id: senderDeviceId,
          client_sequence_number: seq,
          message_version: version,
          created_at: createdAt,
          relay_received_at: nowIso,
          relay_status: 'accepted',
          delivery_status: 'pending',
          sync_status: 'pending'
        };

        if (ctx?.waitUntil) {
          ctx.waitUntil(
            Promise.all([
              notifyPairRoom(env, {
                type: 'relay:message',
                targetUserIds: [senderId, recipientId],
                message: pushedMessage
              }),
              sendNtfyWakeup(env, 'Nexus Relay Message', 'New encrypted message waiting in Nexus')
            ])
          );
        }

        return jsonResponse(
          {
            ok: true,
            duplicate: false,
            client_message_id: body.client_message_id,
            relay_received_at: nowIso,
            relay_status: 'accepted',
            delivery_status: 'pending',
            sync_status: 'pending'
          },
          201,
          request,
          env
        );
      }

      // 3. Phone: Pull recent 5-day history & pending messages (newest 400 first, returned chronological)
      if (path === '/relay/messages/pending' && request.method === 'GET') {
        const claims = await verifyDeviceJwt(request, env);
        if (!claims) return jsonResponse({ error: 'Unauthorized device' }, 401, request, env);

        const since = url.searchParams.get('since') || '1970-01-01T00:00:00.000Z';
        const { results } = await env.DB.prepare(
          `SELECT *
           FROM relay_messages
           WHERE (recipient_id = ? AND (delivery_status = 'pending' OR sync_status != 'synchronised' OR created_at > ?))
              OR (sender_id = ? AND (sync_status != 'synchronised' OR created_at > ?))
           ORDER BY created_at DESC, client_sequence_number DESC
           LIMIT 400`
        )
          .bind(String(claims.userId), since, String(claims.userId), since)
          .all();

        const chronological = Array.isArray(results) ? results.slice().reverse() : [];

        const health = await env.DB.prepare(
          'SELECT status, last_heartbeat_at, last_sync_at FROM server_health WHERE id = 1'
        ).first();

        return jsonResponse(
          {
            messages: chronological,
            fedoraStatus: computeServerStatus(health),
            lastSyncAt: health?.last_sync_at || null
          },
          200,
          request,
          env
        );
      }

      // 4. Phone: Acknowledge delivery / read
      if (path === '/relay/messages/ack-delivery' && request.method === 'POST') {
        const claims = await verifyDeviceJwt(request, env);
        if (!claims) return jsonResponse({ error: 'Unauthorized device' }, 401, request, env);

        const body = await request.json().catch(() => ({}));
        const deliveredIds = Array.isArray(body.deliveredIds) ? body.deliveredIds.slice(0, 200) : [];
        const readIds = Array.isArray(body.readIds) ? body.readIds.slice(0, 200) : [];
        const nowIso = new Date().toISOString();

        for (const id of deliveredIds) {
          if (!UUID_RE.test(String(id))) continue;
          await env.DB.prepare(
            `UPDATE relay_messages
             SET delivered_at = COALESCE(delivered_at, ?),
                 delivery_status = CASE WHEN delivery_status = 'read' THEN 'read' ELSE 'delivered' END
             WHERE client_message_id = ? AND recipient_id = ?`
          )
            .bind(nowIso, String(id), String(claims.userId))
            .run();
        }

        for (const id of readIds) {
          if (!UUID_RE.test(String(id))) continue;
          await env.DB.prepare(
            `UPDATE relay_messages
             SET delivered_at = COALESCE(delivered_at, ?),
                 read_at = COALESCE(read_at, ?),
                 delivery_status = 'read'
             WHERE client_message_id = ? AND recipient_id = ?`
          )
            .bind(nowIso, nowIso, String(id), String(claims.userId))
            .run();
        }

        if ((deliveredIds.length > 0 || readIds.length > 0) && ctx?.waitUntil) {
          ctx.waitUntil(
            notifyPairRoom(env, {
              type: 'relay:delivery',
              deliveredIds,
              readIds,
              at: nowIso
            })
          );
        }

        return jsonResponse({ ok: true }, 200, request, env);
      }

      // 5. Fedora: Pull unsynchronised messages
      if (path === '/relay/fedora/pending' && request.method === 'GET') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }

        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          "UPDATE server_health SET status = 'synchronising', last_heartbeat_at = ? WHERE id = 1"
        )
          .bind(nowIso)
          .run();

        const { results } = await env.DB.prepare(
          `SELECT *
           FROM relay_messages
           WHERE sync_status != 'synchronised'
           ORDER BY created_at ASC, client_sequence_number ASC
           LIMIT 100`
        ).all();

        return jsonResponse({ messages: results || [] }, 200, request, env);
      }

      // 6. Fedora: Acknowledge permanent sync (supports partial batch ACKs)
      if (path === '/relay/fedora/ack-sync' && request.method === 'POST') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }

        const body = await request.json().catch(() => ({}));
        const synced = Array.isArray(body.synced) ? body.synced.slice(0, 200) : [];
        const failed = Array.isArray(body.failed) ? body.failed.slice(0, 200) : [];
        const nowIso = new Date().toISOString();
        const syncedIds = [];

        for (const item of synced) {
          const id = typeof item === 'string' ? item : item?.client_message_id;
          if (!UUID_RE.test(String(id || ''))) continue;
          const syncedAt = item?.fedora_synced_at ? String(item.fedora_synced_at) : nowIso;
          await env.DB.prepare(
            `UPDATE relay_messages
             SET sync_status = 'synchronised', fedora_synced_at = ?
             WHERE client_message_id = ?`
          )
            .bind(syncedAt, String(id))
            .run();
          syncedIds.push(String(id));
        }

        for (const item of failed) {
          const id = typeof item === 'string' ? item : item?.client_message_id;
          if (!UUID_RE.test(String(id || ''))) continue;
          await env.DB.prepare(
            `UPDATE relay_messages
             SET sync_status = 'failed'
             WHERE client_message_id = ? AND sync_status != 'synchronised'`
          )
            .bind(String(id))
            .run();
        }

        await env.DB.prepare(
          "UPDATE server_health SET status = 'online', last_heartbeat_at = ?, last_sync_at = ? WHERE id = 1"
        )
          .bind(nowIso, nowIso)
          .run();

        if (syncedIds.length > 0 && ctx?.waitUntil) {
          ctx.waitUntil(
            notifyPairRoom(env, {
              type: 'relay:synced',
              syncedIds,
              fedoraSyncedAt: nowIso
            })
          );
        }

        return jsonResponse({ ok: true, syncedCount: syncedIds.length }, 200, request, env);
      }

      // 7. Fedora: Heartbeat
      if (path === '/relay/fedora/heartbeat' && request.method === 'POST') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }
        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          "UPDATE server_health SET status = 'online', last_heartbeat_at = ? WHERE id = 1"
        )
          .bind(nowIso)
          .run();
        return jsonResponse({ ok: true, lastHeartbeatAt: nowIso }, 200, request, env);
      }

      // 8. Fedora: Revoke device
      if (path === '/relay/fedora/revoke-device' && request.method === 'POST') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }
        const body = await request.json().catch(() => ({}));
        const deviceId = String(body.device_id || '').trim();
        if (!deviceId) {
          return jsonResponse({ error: 'device_id is required' }, 400, request, env);
        }
        await env.DB.prepare(
          'INSERT OR REPLACE INTO revoked_devices (device_id, revoked_at, reason) VALUES (?, ?, ?)'
        )
          .bind(deviceId, new Date().toISOString(), String(body.reason || 'Revoked by user/admin'))
          .run();
        return jsonResponse({ ok: true, deviceId }, 200, request, env);
      }

      // 9. Public: Offline Login for the 2 messaging users (never admin)
      if (path === '/relay/auth/login' && request.method === 'POST') {
        if (!env.RELAY_JWT_SECRET) {
          return jsonResponse({ error: 'Relay auth not configured.' }, 503, request, env);
        }
        const ipKey = (request.headers.get('CF-Connecting-IP') || 'unknown').slice(0, 64);
        const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const attemptRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM relay_login_attempts WHERE ip_key = ? AND attempted_at > ?'
        )
          .bind(ipKey, cutoffIso)
          .first();
        if (Number(attemptRow?.cnt || 0) >= 12) {
          return jsonResponse({ error: 'Too many login attempts. Wait 15 minutes.' }, 429, request, env);
        }

        const body = await request.json().catch(() => null);
        const username = String(body?.username || '').trim();
        const password = String(body?.password || '');
        const deviceId = String(body?.deviceId || crypto.randomUUID()).trim().slice(0, 128);
        if (!username || !password) {
          return jsonResponse({ error: 'Username and password are required.' }, 400, request, env);
        }

        const revoked = await env.DB.prepare('SELECT device_id FROM revoked_devices WHERE device_id = ? LIMIT 1')
          .bind(deviceId)
          .first();
        if (revoked) {
          return jsonResponse({ error: 'This device has been revoked.' }, 403, request, env);
        }

        const user = await env.DB.prepare(
          'SELECT * FROM relay_users WHERE LOWER(username) = LOWER(?) LIMIT 1'
        )
          .bind(username)
          .first();

        const valid = user ? await verifyPbkdf2Password(password, user.password_salt, user.password_hash) : false;
        if (!user || !valid || Number(user.is_active) !== 1) {
          await env.DB.prepare('INSERT INTO relay_login_attempts (ip_key, attempted_at) VALUES (?, ?)')
            .bind(ipKey, new Date().toISOString())
            .run();
          return jsonResponse({ error: 'Invalid username or password (or user has not logged in online once yet).' }, 401, request, env);
        }

        const partner = await env.DB.prepare(
          'SELECT id, username, display_name, avatar_url, is_active FROM relay_users WHERE id != ? AND is_active = 1 LIMIT 1'
        )
          .bind(user.id)
          .first();

        const { token, expiresAt } = await signDeviceJwt(
          { userId: user.id, deviceId, role: 'user' },
          env.RELAY_JWT_SECRET
        );

        return jsonResponse(
          {
            authenticated: true,
            viaRelay: true,
            token,
            deviceId,
            expiresAt,
            user: {
              id: user.id,
              username: user.username,
              displayName: user.display_name,
              avatarUrl: user.avatar_url,
              role: 'user'
            },
            partnerId: partner?.id || null,
            partner: partner
              ? {
                  id: partner.id,
                  username: partner.username,
                  displayName: partner.display_name,
                  avatarUrl: partner.avatar_url,
                  isActive: Boolean(partner.is_active),
                  isOnline: false
                }
              : null
          },
          200,
          request,
          env
        );
      }

      // 10. Fedora: Sync messaging users' salted PBKDF2 verifiers for offline login
      if (path === '/relay/fedora/sync-users' && request.method === 'POST') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }
        const body = await request.json().catch(() => ({}));
        const users = Array.isArray(body.users) ? body.users.slice(0, 2) : [];
        const nowIso = new Date().toISOString();
        for (const u of users) {
          if (!u?.id || !u?.username || !u?.password_salt || !u?.password_hash) continue;
          await env.DB.prepare(
            `INSERT INTO relay_users (id, username, display_name, avatar_url, password_salt, password_hash, is_active, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               username = excluded.username,
               display_name = excluded.display_name,
               avatar_url = excluded.avatar_url,
               password_salt = excluded.password_salt,
               password_hash = excluded.password_hash,
               is_active = excluded.is_active,
               updated_at = excluded.updated_at`
          )
            .bind(
              String(u.id),
              String(u.username),
              String(u.display_name || u.username),
              u.avatar_url ? String(u.avatar_url) : null,
              String(u.password_salt),
              String(u.password_hash),
              u.is_active ? 1 : 0,
              nowIso
            )
            .run();
        }
        return jsonResponse({ ok: true, syncedUsers: users.length }, 200, request, env);
      }

      // 11. Edge YouTube discovery for Nextube & NexTune when Fedora is offline
      if (path === '/relay/media/nextube-search' && request.method === 'GET') {
        const q = String(url.searchParams.get('q') || '').trim();
        if (!q) return jsonResponse({ items: [] }, 200, request, env);
        const items = await fetchEdgeYouTubeSearch(q, { isMusic: false });
        return jsonResponse({ items }, 200, request, env);
      }

      if (path === '/relay/media/nextune-search' && request.method === 'GET') {
        const q = String(url.searchParams.get('q') || '').trim();
        if (!q) return jsonResponse({ items: [], artists: [], albums: [] }, 200, request, env);
        const items = await fetchEdgeYouTubeSearch(q, { isMusic: true });
        return jsonResponse({ items, artists: [], albums: [] }, 200, request, env);
      }


      // 12. NexConnect / NexCall: Cloud-first E2EE LiveKit signaling & call history (independent of Fedora)
      if (path === '/relay/calls/config-check' && request.method === 'GET') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        const lk = normalizeLivekitConfig(env);
        let urlHost = '';
        try { urlHost = new URL(lk.url.replace(/^ws/, 'http')).host; } catch {}
        return jsonResponse({
          hasUrl: Boolean(lk.url),
          urlHost,
          keyPrefix: lk.apiKey.slice(0, 6),
          keyLen: lk.apiKey.length,
          secretLen: lk.apiSecret.length
        }, 200, request, env);
      }

      if (path === '/relay/calls/initiate' && request.method === 'POST') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
          return jsonResponse({ error: 'LiveKit Cloud secrets (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured on relay-worker yet.' }, 503, request, env);
        }
        await ensureCallLogsTable(env);
        const body = await request.json().catch(() => ({}));
        const calleeId = String(body.calleeId || '').trim();
        const callType = body.callType === 'video' ? 'video' : 'audio';
        const conversationId = String(body.conversationId || 'direct').trim();
        if (!calleeId || calleeId === String(auth.userId)) {
          return jsonResponse({ error: 'Valid calleeId is required' }, 400, request, env);
        }

        const callId = crypto.randomUUID();
        const roomName = `nxcall-${callId}`;
        const nowIso = new Date().toISOString();

        const callerRow = await env.DB.prepare(
          'SELECT display_name, username, avatar_url FROM relay_users WHERE id = ? LIMIT 1'
        ).bind(String(auth.userId)).first();
        const callerName = callerRow?.display_name || callerRow?.username || `User ${auth.userId}`;

        await env.DB.prepare(
          `INSERT INTO call_logs (
            call_id, conversation_id, caller_id, callee_id, call_type, room_name,
            status, started_at, sync_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'ringing', ?, 'pending', ?)`
        ).bind(
          callId,
          conversationId,
          String(auth.userId),
          calleeId,
          callType,
          roomName,
          nowIso,
          nowIso
        ).run();

        const lk = normalizeLivekitConfig(env);
        if (!lk.apiKey.startsWith('API') && lk.apiSecret.startsWith('API')) {
          return jsonResponse({ error: 'LIVEKIT_API_KEY and LIVEKIT_API_SECRET appear swapped in Cloudflare Worker secrets.' }, 500, request, env);
        }
        const token = await signLivekitToken(lk.apiKey, lk.apiSecret, {
          identity: String(auth.userId),
          name: callerName,
          roomName
        });

        await notifyPairRoom(env, {
          type: 'call:incoming',
          callId,
          conversationId,
          callerId: String(auth.userId),
          callerName,
          callerAvatarUrl: callerRow?.avatar_url || null,
          calleeId,
          callType,
          roomName,
          startedAt: nowIso
        });

        await sendNtfyWakeup(
          env,
          `NexCall from ${callerName}`,
          callType === 'video' ? 'Incoming encrypted video call...' : 'Incoming encrypted voice call...'
        );

        return jsonResponse({
          callId,
          conversationId,
          roomName,
          callType,
          livekitUrl: lk.url,
          token,
          startedAt: nowIso
        }, 200, request, env);
      }

      if (path === '/relay/calls/accept' && request.method === 'POST') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
          return jsonResponse({ error: 'LiveKit Cloud secrets not configured' }, 503, request, env);
        }
        await ensureCallLogsTable(env);
        const body = await request.json().catch(() => ({}));
        const callId = String(body.callId || '').trim();
        if (!callId) return jsonResponse({ error: 'callId is required' }, 400, request, env);

        const row = await env.DB.prepare('SELECT * FROM call_logs WHERE call_id = ? LIMIT 1').bind(callId).first();
        if (!row) return jsonResponse({ error: 'Call not found' }, 404, request, env);
        if (String(row.callee_id) !== String(auth.userId) && String(row.caller_id) !== String(auth.userId)) {
          return jsonResponse({ error: 'Forbidden for this call' }, 403, request, env);
        }
        if (['completed', 'declined', 'missed', 'failed'].includes(row.status)) {
          return jsonResponse({ error: 'Call already ended' }, 409, request, env);
        }

        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          `UPDATE call_logs SET status = 'active', answered_at = COALESCE(answered_at, ?), sync_status = 'pending' WHERE call_id = ?`
        ).bind(nowIso, callId).run();

        const userRow = await env.DB.prepare(
          'SELECT display_name, username FROM relay_users WHERE id = ? LIMIT 1'
        ).bind(String(auth.userId)).first();
        const myName = userRow?.display_name || userRow?.username || `User ${auth.userId}`;

        const lk = normalizeLivekitConfig(env);
        if (!lk.apiKey.startsWith('API') && lk.apiSecret.startsWith('API')) {
          return jsonResponse({ error: 'LIVEKIT_API_KEY and LIVEKIT_API_SECRET appear swapped in Cloudflare Worker secrets.' }, 500, request, env);
        }
        const token = await signLivekitToken(lk.apiKey, lk.apiSecret, {
          identity: String(auth.userId),
          name: myName,
          roomName: row.room_name
        });

        await notifyPairRoom(env, {
          type: 'call:accepted',
          callId,
          acceptedBy: String(auth.userId),
          answeredAt: nowIso
        });

        return jsonResponse({
          callId,
          roomName: row.room_name,
          callType: row.call_type,
          livekitUrl: lk.url,
          token,
          answeredAt: nowIso
        }, 200, request, env);
      }

      if ((path === '/relay/calls/decline' || path === '/relay/calls/end') && request.method === 'POST') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        await ensureCallLogsTable(env);
        const body = await request.json().catch(() => ({}));
        const callId = String(body.callId || '').trim();
        const reason = String(body.reason || (path.endsWith('/decline') ? 'declined' : 'hangup')).slice(0, 64);
        if (!callId) return jsonResponse({ error: 'callId is required' }, 400, request, env);

        const row = await env.DB.prepare('SELECT * FROM call_logs WHERE call_id = ? LIMIT 1').bind(callId).first();
        if (!row) return jsonResponse({ error: 'Call not found' }, 404, request, env);
        if (String(row.callee_id) !== String(auth.userId) && String(row.caller_id) !== String(auth.userId)) {
          return jsonResponse({ error: 'Forbidden' }, 403, request, env);
        }

        const nowIso = new Date().toISOString();
        const startMs = Date.parse(row.answered_at || row.started_at) || Date.now();
        const durationSec = row.answered_at ? Math.max(0, Math.round((Date.now() - startMs) / 1000)) : 0;
        const nextStatus = path.endsWith('/decline')
          ? 'declined'
          : row.answered_at
            ? 'completed'
            : (reason === 'missed' ? 'missed' : 'completed');

        await env.DB.prepare(
          `UPDATE call_logs
           SET status = ?, end_reason = ?, ended_at = COALESCE(ended_at, ?),
               duration_sec = CASE WHEN duration_sec > 0 THEN duration_sec ELSE ? END,
               sync_status = 'pending'
           WHERE call_id = ?`
        ).bind(nextStatus, reason, nowIso, durationSec, callId).run();

        await notifyPairRoom(env, {
          type: 'call:ended',
          callId,
          endedBy: String(auth.userId),
          status: nextStatus,
          reason,
          endedAt: nowIso,
          durationSec
        });

        return jsonResponse({ ok: true, callId, status: nextStatus, endedAt: nowIso, durationSec }, 200, request, env);
      }

      if (path === '/relay/calls/incoming' && request.method === 'GET') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        await ensureCallLogsTable(env);
        const row = await env.DB.prepare(
          `SELECT c.*, u.display_name AS caller_name, u.avatar_url AS caller_avatar_url
           FROM call_logs c
           LEFT JOIN relay_users u ON u.id = c.caller_id
           WHERE c.callee_id = ?
             AND c.status = 'ringing'
             AND datetime(c.started_at) >= datetime('now', '-60 seconds')
           ORDER BY datetime(c.started_at) DESC
           LIMIT 1`
        ).bind(String(auth.userId)).first();
        return jsonResponse({ incoming: row || null }, 200, request, env);
      }

      if (path === '/relay/calls/history' && request.method === 'GET') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        await ensureCallLogsTable(env);
        const rows = await env.DB.prepare(
          `SELECT * FROM call_logs
           WHERE caller_id = ? OR callee_id = ?
           ORDER BY datetime(created_at) DESC
           LIMIT 50`
        ).bind(String(auth.userId), String(auth.userId)).all();
        return jsonResponse({ calls: rows?.results || [] }, 200, request, env);
      }

      if (path === '/relay/calls/history' && request.method === 'DELETE') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        await ensureCallLogsTable(env);
        await env.DB.prepare(
          'DELETE FROM call_logs WHERE caller_id = ? OR callee_id = ?'
        ).bind(String(auth.userId), String(auth.userId)).run();
        return jsonResponse({ ok: true }, 200, request, env);
      }

      if (path.startsWith('/relay/calls/history/') && request.method === 'DELETE') {
        const auth = await verifyDeviceJwt(request, env);
        if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        await ensureCallLogsTable(env);
        const callId = decodeURIComponent(path.slice('/relay/calls/history/'.length)).trim();
        if (!callId) return jsonResponse({ error: 'callId is required' }, 400, request, env);
        await env.DB.prepare(
          'DELETE FROM call_logs WHERE call_id = ? AND (caller_id = ? OR callee_id = ?)'
        ).bind(callId, String(auth.userId), String(auth.userId)).run();
        return jsonResponse({ ok: true, callId }, 200, request, env);
      }

      if (path === '/relay/calls/sync/pending' && request.method === 'GET') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }
        await ensureCallLogsTable(env);
        const rows = await env.DB.prepare(
          `SELECT * FROM call_logs WHERE sync_status = 'pending' AND ended_at IS NOT NULL ORDER BY datetime(created_at) ASC LIMIT 100`
        ).all();
        return jsonResponse({ calls: rows?.results || [] }, 200, request, env);
      }

      if (path === '/relay/calls/sync/ack' && request.method === 'POST') {
        if (!verifyFedoraAuth(request, env)) {
          return jsonResponse({ error: 'Unauthorized server' }, 401, request, env);
        }
        await ensureCallLogsTable(env);
        const body = await request.json().catch(() => ({}));
        const callIds = Array.isArray(body.callIds) ? body.callIds.map(String).filter(Boolean).slice(0, 100) : [];
        const nowIso = new Date().toISOString();
        for (const id of callIds) {
          await env.DB.prepare(
            `UPDATE call_logs SET sync_status = 'synchronised', fedora_synced_at = ? WHERE call_id = ?`
          ).bind(nowIso, id).run();
        }
        return jsonResponse({ ok: true, acknowledged: callIds.length }, 200, request, env);
      }

      return jsonResponse({ error: 'Not found' }, 404, request, env);
    } catch (err) {
      return jsonResponse({ error: err.message || 'Relay internal error' }, 500, request, env);
    }
  },

  async scheduled(_event, env) {
    const days = Math.max(1, Number.parseInt(String(env.RETENTION_DAYS || '5'), 10) || 5);
    // Prune only messages that Fedora has permanently confirmed syncing, older than RETENTION_DAYS (5 days)
    await env.DB.prepare(
      `DELETE FROM relay_messages
       WHERE sync_status IN ('synchronised', 'synced')
         AND fedora_synced_at IS NOT NULL
         AND datetime(fedora_synced_at) <= datetime('now', ?)`
    )
      .bind(`-${days} days`)
      .run();

    // Also prune stale login rate-limit rows older than 1 day
    await env.DB.prepare(
      `DELETE FROM relay_login_attempts
       WHERE datetime(attempted_at) <= datetime('now', '-1 day')`
    ).run();
  }
};
