import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import { getApproxIp } from '../utils/ua.js';
import { getPartnerId } from '../utils/partner.js';

export const securityRouter = Router();

securityRouter.use(requireAuth);

securityRouter.get('/overview', async (req, res, next) => {
  try {
    const partnerId = req.user.role === 'user' ? await getPartnerId(req.user.id) : null;
    const [sessionsRes, loginEventsRes, notificationsRes] = await Promise.all([
      pool.query(
        `SELECT sid, device_type, os_name, browser_name, ip_approx, is_revoked, created_at, last_active_at, expire
         FROM sessions
         WHERE user_id = $1 AND expire > NOW()
         ORDER BY last_active_at DESC`,
        [req.user.id]
      ),
      pool.query(
        `SELECT id, success, failure_reason, device_type, os_name, browser_name, ip_approx, created_at
         FROM login_events
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 30`,
        [req.user.id]
      ),
      pool.query(
        `SELECT
           sn.id, sn.user_id, u.display_name AS actor_name, u.username AS actor_username,
           sn.event_type, sn.title, sn.message, sn.metadata,
           sn.is_shared_with_partner, sn.is_read, sn.created_at
         FROM security_notifications sn
         JOIN users u ON u.id = sn.user_id
         WHERE sn.user_id = $1
            OR ($2 = 'user' AND $3::uuid IS NOT NULL AND sn.is_shared_with_partner = TRUE AND sn.user_id = $3::uuid)
         ORDER BY sn.created_at DESC
         LIMIT 40`,
        [req.user.id, req.user.role, partnerId]
      )
    ]);

    const sessions = sessionsRes.rows.map((s) => ({
      id: s.sid,
      deviceType: s.device_type || 'Unknown device',
      osName: s.os_name || 'Unknown OS',
      browserName: s.browser_name || 'Unknown browser',
      ipApprox: s.ip_approx || 'Unknown',
      isCurrent: s.sid === (req.authSid || req.sessionID),
      isRevoked: Boolean(s.is_revoked),
      createdAt: s.created_at,
      lastActiveAt: s.last_active_at,
      expiresAt: s.expire
    }));

    const notifications = notificationsRes.rows.map((n) => ({
      id: n.id,
      isOwn: n.user_id === req.user.id,
      actorName: n.actor_name,
      actorUsername: n.actor_username,
      eventType: n.event_type,
      title: n.title,
      message: n.message,
      metadata: n.metadata,
      isSharedWithPartner: Boolean(n.is_shared_with_partner),
      isRead: Boolean(n.is_read),
      createdAt: n.created_at
    }));

    const unreadCount = notifications.filter((n) => n.isOwn && !n.isRead).length;

    return res.status(200).json({
      sessions,
      loginEvents: loginEventsRes.rows,
      notifications,
      unreadCount
    });
  } catch (err) {
    return next(err);
  }
});

securityRouter.post('/notifications/read', async (req, res, next) => {
  try {
    await pool.query(
      'UPDATE security_notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE',
      [req.user.id]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

securityRouter.delete('/sessions/:sid', async (req, res, next) => {
  const targetSid = req.params.sid;
  const currentSid = req.authSid || req.sessionID;
  if (targetSid === currentSid) {
    return res.status(400).json({ error: 'Use Log out to end your current session.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE sessions
       SET is_revoked = TRUE
       WHERE sid = $1 AND user_id = $2 AND is_revoked = FALSE
       RETURNING sid`,
      [targetSid, req.user.id]
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'Active session not found.' });
    }

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, ip_approx)
       VALUES ($1, $2, 'session_revoked', 'session', $3, $4)`,
      [req.user.id, req.user.role, targetSid.slice(0, 16), getApproxIp(req)]
    );

    // Kick live Socket.IO connections belonging to this user on revoked devices
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${req.user.id}`).emit('session:revoked', { sid: targetSid });
      }
    } catch {}

    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

securityRouter.post('/sessions/revoke-others', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `UPDATE sessions
       SET is_revoked = TRUE
       WHERE user_id = $1 AND sid <> $2 AND is_revoked = FALSE`,
      [req.user.id, req.authSid || req.sessionID]
    );

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, details, ip_approx)
       VALUES ($1, $2, 'other_sessions_revoked', 'session', $3, $4)`,
      [req.user.id, req.user.role, JSON.stringify({ count: rowCount }), getApproxIp(req)]
    );

    // Also revoke relay devices so old APKs cannot keep talking through Cloudflare Relay
    await pool.query(
      'UPDATE relay_devices SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [req.user.id]
    ).catch(() => {});

    // Notify & force refresh on live Socket.IO clients for this user
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${req.user.id}`).emit('session:revoked', { allOthers: true, keepSid: req.authSid || req.sessionID });
      }
    } catch {}

    return res.status(200).json({ ok: true, revokedCount: rowCount });
  } catch (err) {
    return next(err);
  }
});
