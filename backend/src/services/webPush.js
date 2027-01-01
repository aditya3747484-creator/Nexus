import webpush from 'web-push';
import { sendFcmNotification } from './fcmPush.js';
import { pool } from '../db/pool.js';

let vapidPromise = null;

async function ensureVapidKeys() {
  if (!vapidPromise) {
    vapidPromise = (async () => {
      const { rows } = await pool.query(
        `SELECT value FROM nexus_app_config WHERE key = 'vapid_keys'`
      );
      let keys = rows[0]?.value;
      if (!keys?.publicKey || !keys?.privateKey) {
        keys = webpush.generateVAPIDKeys();
        await pool.query(
          `INSERT INTO nexus_app_config (key, value, updated_at)
           VALUES ('vapid_keys', $1::jsonb, NOW())
           ON CONFLICT (key) DO NOTHING`,
          [JSON.stringify(keys)]
        );
        const check = await pool.query(
          `SELECT value FROM nexus_app_config WHERE key = 'vapid_keys'`
        );
        keys = check.rows[0]?.value || keys;
      }
      webpush.setVapidDetails('mailto:aditya@nexus-aditya.pages.dev', keys.publicKey, keys.privateKey);
      return keys;
    })().catch((err) => {
      vapidPromise = null;
      throw err;
    });
  }
  return vapidPromise;
}

export async function getVapidPublicKey() {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export async function savePushSubscription(userId, subscription, { disguised = false, notifText = 'A new song was added' } = {}) {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Invalid push subscription');
  }
  const cleanText = String(notifText || 'A new song was added').trim().slice(0, 100) || 'A new song was added';
  await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, disguised, notif_text, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (endpoint) DO UPDATE
     SET user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         disguised = EXCLUDED.disguised,
         notif_text = EXCLUDED.notif_text,
         updated_at = NOW()`,
    [userId, endpoint, p256dh, auth, Boolean(disguised), cleanText]
  );
}

export async function sendPushToUser(userId, { title = 'New Message • Nexus', body = 'You have a new message', tag = 'nexus-chat-msg', url = '/' } = {}) {
  if (!userId) return { sent: 0 };
  await ensureVapidKeys();
  const { rows } = await pool.query(
    `SELECT id, endpoint, p256dh, auth, disguised, notif_text
     FROM push_subscriptions
     WHERE user_id = $1`,
    [userId]
  );
  if (!rows.length) return { sent: 0 };

  let sent = 0;
  const errors = [];
  for (const sub of rows) {
    const msg = sub.disguised
      ? {
          title: 'Nexus Music',
          body: sub.notif_text || 'A new song was added',
          tag: 'nexus-music-update',
          url: '/'
        }
      : { title, body, tag, url };

    if (String(sub.endpoint || '').startsWith('fcm://')) {
      const fcmToken = sub.endpoint.slice('fcm://'.length).trim();
      if (!fcmToken) continue;
      try {
        const res = await sendFcmNotification(fcmToken, msg);
        if (res.ok) {
          sent += 1;
        } else {
          if (!res.skipped) errors.push(`FCM: ${res.error}`);
          if (res.shouldDelete) {
            await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]).catch(() => {});
          }
        }
      } catch (err) {
        console.error('FCM error:', err?.message || err);
        errors.push(`FCM: ${err?.message || 'Push failed'}`);
      }
      continue;
    }

    const payload = JSON.stringify(msg);
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        payload
      );
      sent += 1;
    } catch (err) {
      console.error('WebPush error:', err?.statusCode, err?.body || err?.message);
      errors.push(`${err?.statusCode || 'ERR'}: ${err?.body || err?.message || 'Push failed'}`);
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]).catch(() => {});
      }
    }
  }
  return { sent, total: rows.length, errors };
}
