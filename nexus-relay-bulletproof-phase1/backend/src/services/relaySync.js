import { pool } from '../db/pool.js';
import { env } from '../config/env.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let syncTimer = null;
let failureStreak = 0;
let lastHeartbeatAt = 0;
let lastUsersSyncAt = 0;

function nextDelayMs(hadFullBatch = false) {
  if (failureStreak === 0) return hadFullBatch ? 400 : 3_000;
  const base = Math.min(60_000, 4_000 * Math.pow(2, Math.min(failureStreak, 4)));
  const jitter = Math.floor(Math.random() * 1200);
  return base + jitter;
}

async function relayFetch(path, options = {}) {
  const res = await fetch(`${env.relayUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.fedoraSyncSecret}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Relay HTTP ${res.status}`);
  }
  return data;
}

export async function revokeRelayDevice(deviceId, reason = 'Revoked by user or admin') {
  if (!env.relayUrl || !env.fedoraSyncSecret || !deviceId) return;
  try {
    await relayFetch('/relay/fedora/revoke-device', {
      method: 'POST',
      body: JSON.stringify({ device_id: deviceId, reason })
    });
  } catch (err) {
    console.warn('Relay device revocation notify failed:', err.message);
  }
}

export async function syncRelayUsersNow() {
  if (!env.relayUrl || !env.fedoraSyncSecret) return;
  const { rows } = await pool.query(
    `SELECT id, username, display_name, avatar_url,
            relay_pwd_salt AS password_salt,
            relay_pwd_hash AS password_hash,
            is_active
     FROM users
     WHERE role = 'user'
       AND relay_pwd_salt IS NOT NULL
       AND relay_pwd_hash IS NOT NULL
     ORDER BY created_at ASC`
  );
  if (rows.length === 0) return;

  await relayFetch('/relay/fedora/sync-users', {
    method: 'POST',
    body: JSON.stringify({ users: rows })
  });
  lastUsersSyncAt = Date.now();
}

async function syncPendingFromRelay(io) {
  if (!env.relayUrl || !env.fedoraSyncSecret) return false;

  const nowMs = Date.now();
  if (nowMs - lastUsersSyncAt >= 5 * 60_000) {
    await syncRelayUsersNow().catch((err) => {
      console.warn('Relay user verifier sync failed:', err.message);
    });
  }

  const data = await relayFetch('/relay/fedora/pending', { method: 'GET' });
  const pending = Array.isArray(data?.messages) ? data.messages : [];

  if (pending.length === 0) {
    const now = Date.now();
    if (now - lastHeartbeatAt >= 30_000) {
      await relayFetch('/relay/fedora/heartbeat', { method: 'POST', body: '{}' });
      lastHeartbeatAt = now;
    }
    return false;
  }

  const synced = [];
  const failed = [];

  for (const item of pending) {
    const clientMsgId = String(item.client_message_id || '');
    if (!UUID_RE.test(clientMsgId)) {
      failed.push({ client_message_id: clientMsgId });
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const nowIso = new Date().toISOString();
      const createdAt = item.created_at || nowIso;
      const relayReceivedAt = item.relay_received_at || nowIso;

      const { rows: inserted } = await client.query(
        `INSERT INTO messages (
           sender_id, recipient_id, body,
           client_message_id, sender_device_id, client_sequence_number,
           relay_received_at, fedora_synced_at, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8)
         ON CONFLICT (client_message_id) WHERE client_message_id IS NOT NULL DO NOTHING
         RETURNING id, sender_id, recipient_id, body, client_message_id,
                   sender_device_id, client_sequence_number,
                   relay_received_at, fedora_synced_at, created_at`,
        [
          item.sender_id,
          item.recipient_id,
          item.encrypted_payload,
          clientMsgId,
          item.sender_device_id || null,
          Number.isFinite(Number(item.client_sequence_number)) ? Number(item.client_sequence_number) : 0,
          relayReceivedAt,
          createdAt
        ]
      );

      let msgId = inserted[0]?.id;
      if (!msgId) {
        const { rows: existing } = await client.query(
          'SELECT id FROM messages WHERE client_message_id = $1 LIMIT 1',
          [clientMsgId]
        );
        msgId = existing[0]?.id;
      }

      if (msgId) {
        await client.query(
          `INSERT INTO message_read_receipts (message_id, user_id, delivered_at, read_at)
           VALUES ($1, $2, COALESCE($3::timestamptz, NOW()), $4::timestamptz)
           ON CONFLICT (message_id, user_id) DO UPDATE SET
             delivered_at = COALESCE(message_read_receipts.delivered_at, EXCLUDED.delivered_at),
             read_at = COALESCE(message_read_receipts.read_at, EXCLUDED.read_at)`,
          [msgId, item.recipient_id, item.delivered_at || null, item.read_at || null]
        );
      }

      await client.query('COMMIT');

      if (inserted[0] && io) {
        const row = inserted[0];
        io.to(`user:${row.sender_id}`).to(`user:${row.recipient_id}`).emit('message:new', {
          id: row.id,
          clientMessageId: row.client_message_id,
          senderId: row.sender_id,
          recipientId: row.recipient_id,
          replyToId: null,
          replyTo: null,
          body: row.body,
          isEdited: false,
          editedAt: null,
          isDeleted: false,
          deletedAt: null,
          createdAt: row.created_at,
          relayReceivedAt: row.relay_received_at,
          fedoraSyncedAt: row.fedora_synced_at,
          deliveredAt: item.delivered_at || null,
          readAt: item.read_at || null,
          attachments: [],
          reactions: []
        });
      }

      synced.push({
        client_message_id: clientMsgId,
        fedora_synced_at: nowIso
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.warn('Relay sync row error:', clientMsgId, err.message);
      failed.push({ client_message_id: clientMsgId });
    } finally {
      client.release();
    }
  }

  if (synced.length > 0 || failed.length > 0) {
    await relayFetch('/relay/fedora/ack-sync', {
      method: 'POST',
      body: JSON.stringify({ synced, failed })
    });
    lastHeartbeatAt = Date.now();
  }

  return pending.length >= 100;
}

export function startRelaySyncWorker(io) {
  if (!env.relayUrl || !env.fedoraSyncSecret) {
    console.log('Relay sync worker disabled (RELAY_URL or FEDORA_SYNC_SECRET not set).');
    return () => {};
  }

  let stopped = false;

  const tick = async () => {
    if (stopped) return;
    let hadFullBatch = false;
    try {
      hadFullBatch = await syncPendingFromRelay(io);
      failureStreak = 0;
    } catch (err) {
      failureStreak += 1;
      if (failureStreak <= 3 || failureStreak % 10 === 0) {
        console.warn('Relay sync cycle failed:', err.message);
      }
    } finally {
      if (!stopped) {
        syncTimer = setTimeout(tick, nextDelayMs(hadFullBatch));
      }
    }
  };

  syncTimer = setTimeout(tick, 1500);

  return () => {
    stopped = true;
    if (syncTimer) clearTimeout(syncTimer);
  };
}
