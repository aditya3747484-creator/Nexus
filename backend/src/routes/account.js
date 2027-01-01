import { Router } from 'express';
import { pool } from '../db/pool.js';
import { getVapidPublicKey, savePushSubscription, sendPushToUser } from '../services/webPush.js';
import { requireAuth } from '../middleware/session.js';
import { getApproxIp } from '../utils/ua.js';

export const accountRouter = Router();

accountRouter.use(requireAuth);

const ALLOWED_THEMES = new Set(['light', 'dark', 'system']);
const DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_LEN = 350000; // ~250KB base64

accountRouter.get('/settings', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.email, u.display_name, u.avatar_url, u.role,
         COALESCE(us.theme, 'system') AS theme,
         COALESCE(us.share_online_status, TRUE) AS share_online_status,
         COALESCE(us.share_read_receipts, TRUE) AS share_read_receipts,
         COALESCE(us.share_typing_indicator, TRUE) AS share_typing_indicator,
         COALESCE(us.share_security_events, TRUE) AS share_security_events,
         COALESCE(us.notify_new_login, TRUE) AS notify_new_login,
         COALESCE(us.notify_new_message, TRUE) AS notify_new_message
       FROM users u
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.status(200).json({
      profile: {
        id: row.id,
        username: row.username,
        email: row.email || '',
        displayName: row.display_name,
        avatarUrl: row.avatar_url || '',
        role: row.role
      },
      preferences: {
        theme: row.theme,
        shareOnlineStatus: row.share_online_status,
        shareReadReceipts: row.share_read_receipts,
        shareTypingIndicator: row.share_typing_indicator,
        shareSecurityEvents: row.share_security_events,
        notifyNewLogin: row.notify_new_login,
        notifyNewMessage: row.notify_new_message
      }
    });
  } catch (err) {
    return next(err);
  }
});

accountRouter.patch('/profile', async (req, res, next) => {
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const email = emailRaw || null;
  const avatarUrlRaw = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim() : '';

  if (!displayName || displayName.length > 100) {
    return res.status(400).json({ error: 'Display name must be between 1 and 100 characters.' });
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }

  let avatarUrl = null;
  if (avatarUrlRaw) {
    if (avatarUrlRaw.length > MAX_AVATAR_LEN || !DATA_IMAGE_REGEX.test(avatarUrlRaw)) {
      return res.status(400).json({
        error: 'Avatar must be a PNG, JPEG, or WebP image under 250 KB.'
      });
    }
    avatarUrl = avatarUrlRaw;
  }

  try {
    const { rows } = await pool.query(
      `UPDATE users
       SET display_name = $1, email = $2, avatar_url = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, username, email, display_name, avatar_url, role`,
      [displayName, email, avatarUrl, req.user.id]
    );

    const updated = rows[0];
    return res.status(200).json({
      user: {
        id: updated.id,
        username: updated.username,
        email: updated.email,
        displayName: updated.display_name,
        avatarUrl: updated.avatar_url,
        role: updated.role
      }
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That email address is already in use.' });
    }
    return next(err);
  }
});


accountRouter.put('/preferences', async (req, res, next) => {
  try {
    const body = req.body || {};
    const patch = {};
    if (typeof body.themeMode === 'string') patch.themeMode = body.themeMode.slice(0, 32);
    if (typeof body.appEffect === 'string') patch.appEffect = body.appEffect.slice(0, 40);
    if (typeof body.appLayout === 'string') patch.appLayout = body.appLayout.slice(0, 40);
    if (Object.prototype.hasOwnProperty.call(body, 'customWallpaper')) {
      patch.customWallpaper = body.customWallpaper || null;
    }
    if (typeof body.chatTheme === 'string') patch.chatTheme = body.chatTheme.slice(0, 40);
    if (typeof body.chatEffect === 'string') patch.chatEffect = body.chatEffect.slice(0, 40);
    if (body.disguise && typeof body.disguise === 'object') {
      const d = body.disguise;
      const num = Number.parseInt(d.code, 10);
      const pinStr = String(d.secretChatPin || '').replace(/\D/g, '');
      patch.disguise = {
        enabled: Boolean(d.enabled),
        app: 'music',
        code: Number.isFinite(num) && num >= 1 && num <= 20 ? num : 7,
        secretChatPin: /^\d{6}$/.test(pinStr) ? pinStr : '',
        disguisedNotifications: Boolean(d.disguisedNotifications),
        notifText: typeof d.notifText === 'string' && d.notifText.trim()
          ? d.notifText.trim().slice(0, 100)
          : 'A new song was added'
      };
    }

    if (Object.keys(patch).length === 0) {
      return res.status(200).json({ ok: true });
    }

    const { rows } = await pool.query(
      `UPDATE users
       SET preferences = COALESCE(preferences, '{}'::jsonb) || $1::jsonb,
           updated_at = NOW()
       WHERE id = $2
       RETURNING COALESCE(preferences, '{}'::jsonb) AS preferences`,
      [JSON.stringify(patch), req.user.id]
    );

    return res.status(200).json({ ok: true, preferences: rows[0]?.preferences || {} });
  } catch (err) {
    return next(err);
  }
});

accountRouter.patch('/preferences', async (req, res, next) => {
  const body = req.body || {};
  const theme = typeof body.theme === 'string' && ALLOWED_THEMES.has(body.theme) ? body.theme : 'system';

  try {
    await pool.query(
      `INSERT INTO user_settings (
         user_id, theme, share_online_status, share_read_receipts,
         share_typing_indicator, share_security_events, notify_new_login, notify_new_message, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         theme = EXCLUDED.theme,
         share_online_status = EXCLUDED.share_online_status,
         share_read_receipts = EXCLUDED.share_read_receipts,
         share_typing_indicator = EXCLUDED.share_typing_indicator,
         share_security_events = EXCLUDED.share_security_events,
         notify_new_login = EXCLUDED.notify_new_login,
         notify_new_message = EXCLUDED.notify_new_message,
         updated_at = NOW()`,
      [
        req.user.id,
        theme,
        Boolean(body.shareOnlineStatus ?? true),
        Boolean(body.shareReadReceipts ?? true),
        Boolean(body.shareTypingIndicator ?? true),
        Boolean(body.shareSecurityEvents ?? true),
        Boolean(body.notifyNewLogin ?? true),
        Boolean(body.notifyNewMessage ?? true)
      ]
    );

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, ip_approx)
       VALUES ($1::uuid, $2, 'preferences_updated', 'user', $1::text, $3)`,
      [req.user.id, req.user.role, getApproxIp(req)]
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

accountRouter.get('/push/vapid-key', async (_req, res, next) => {
  try {
    const publicKey = await getVapidPublicKey();
    return res.status(200).json({ publicKey });
  } catch (err) {
    return next(err);
  }
});

accountRouter.post('/push/subscribe', async (req, res, next) => {
  try {
    const { subscription, disguised, notifText } = req.body || {};
    await savePushSubscription(req.user.id, subscription, { disguised, notifText });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

accountRouter.post('/push/test', async (req, res, next) => {
  try {
    const result = await sendPushToUser(req.user.id, {
      title: 'New Message • Nexus',
      body: 'Test notification from Nexus',
      tag: 'nexus-test-alert',
      url: '/'
    });
    return res.status(200).json({ ok: true, sent: result.sent, total: result.total || 0, errors: result.errors || [] });
  } catch (err) {
    return next(err);
  }
});
