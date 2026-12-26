import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { env } from '../config/env.js';
import { dbTlsStatus } from '../db/pool.js';
import { verifyPassword } from '../utils/crypto.js';
import {
  ensureTwoFactorSchema,
  generateTotpSecret,
  buildOtpAuthUri,
  encryptTotpSecret,
  decryptTotpSecret,
  verifyTotpCode,
  generateRecoveryCodes,
  consumeRecoveryCode
} from '../utils/totp.js';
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

// ---------- Two-Factor Authentication (TOTP) & Hardening Status ----------
securityRouter.get('/2fa/status', async (req, res, next) => {
  try {
    await ensureTwoFactorSchema();
    const { rows } = await pool.query(
      `SELECT COALESCE(totp_enabled, FALSE) AS totp_enabled,
              totp_enabled_at,
              COALESCE(totp_recovery_hashes, '[]'::jsonb) AS totp_recovery_hashes
       FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const row = rows[0] || {};
    const hashes = Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes : [];
    return res.json({
      enabled: Boolean(row.totp_enabled),
      enabledAt: row.totp_enabled_at || null,
      recoveryCodesLeft: hashes.length,
      hardening: {
        dedicatedSyncSecret: Boolean(env.fedoraSyncSecret),
        dbTlsEnabled: dbTlsStatus.enabled,
        dbTlsVerified: dbTlsStatus.rejectUnauthorized,
        dbIsLocal: dbTlsStatus.isLocal
      }
    });
  } catch (err) {
    return next(err);
  }
});

securityRouter.post('/2fa/setup', async (req, res, next) => {
  try {
    await ensureTwoFactorSchema();
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    await pool.query(
      `UPDATE users SET totp_pending_secret_enc = $2 WHERE id = $1`,
      [req.user.id, encrypted]
    );
    const otpauthUri = buildOtpAuthUri({ username: req.user.username, secret, issuer: 'Nexus' });
    return res.json({ secret, otpauthUri });
  } catch (err) {
    return next(err);
  }
});

securityRouter.post('/2fa/verify-enable', async (req, res, next) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!code) return res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });

  try {
    await ensureTwoFactorSchema();
    const { rows } = await pool.query(
      `SELECT totp_pending_secret_enc FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const pendingEnc = rows[0]?.totp_pending_secret_enc;
    if (!pendingEnc) {
      return res.status(400).json({ error: 'No pending 2FA setup found. Start setup again.' });
    }
    const secret = decryptTotpSecret(pendingEnc);
    if (!secret || !verifyTotpCode(secret, code, 1)) {
      return res.status(400).json({ error: 'Invalid 6-digit code. Check your phone clock and try again.' });
    }
    const { codes, hashes } = generateRecoveryCodes(8);
    await pool.query(
      `UPDATE users
       SET totp_enabled = TRUE,
           totp_secret_enc = $2,
           totp_pending_secret_enc = NULL,
           totp_recovery_hashes = $3::jsonb,
           totp_enabled_at = NOW()
       WHERE id = $1`,
      [req.user.id, pendingEnc, JSON.stringify(hashes)]
    );
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1::uuid, $2, '2fa_enabled', 'user', $3::text, '{}'::jsonb, $4)`,
      [req.user.id, req.user.role, String(req.user.id), getApproxIp(req)]
    ).catch(() => {});
    return res.json({ ok: true, enabled: true, recoveryCodes: codes });
  } catch (err) {
    return next(err);
  }
});

securityRouter.post('/2fa/disable', async (req, res, next) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!password || !code) {
    return res.status(400).json({ error: 'Current password and a 6-digit 2FA (or recovery) code are required.' });
  }

  try {
    await ensureTwoFactorSchema();
    const { rows } = await pool.query(
      `SELECT password_hash, totp_enabled, totp_secret_enc, COALESCE(totp_recovery_hashes, '[]'::jsonb) AS totp_recovery_hashes
       FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const user = rows[0];
    if (!user || !user.totp_enabled) {
      return res.status(400).json({ error: 'Two-factor authentication is not enabled.' });
    }
    const pwOk = await verifyPassword(user.password_hash, password);
    if (!pwOk) return res.status(401).json({ error: 'Incorrect password.' });

    const secret = decryptTotpSecret(user.totp_secret_enc);
    const totpOk = secret ? verifyTotpCode(secret, code, 1) : false;
    const recOk = !totpOk && consumeRecoveryCode(user.totp_recovery_hashes, code).matched;
    if (!totpOk && !recOk) {
      return res.status(401).json({ error: 'Invalid 2FA or recovery code.' });
    }

    await pool.query(
      `UPDATE users
       SET totp_enabled = FALSE,
           totp_secret_enc = NULL,
           totp_pending_secret_enc = NULL,
           totp_recovery_hashes = '[]'::jsonb,
           totp_enabled_at = NULL
       WHERE id = $1`,
      [req.user.id]
    );
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1::uuid, $2, '2fa_disabled', 'user', $3::text, '{}'::jsonb, $4)`,
      [req.user.id, req.user.role, String(req.user.id), getApproxIp(req)]
    ).catch(() => {});
    return res.json({ ok: true, enabled: false });
  } catch (err) {
    return next(err);
  }
});

securityRouter.get('/backup-status', async (req, res, next) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }
    const candidates = [
      process.env.BACKUP_STATUS_FILE,
      '/host_backups/latest-status.json',
      '/srv/server/backups/nexus-chat/latest-status.json',
      '/host_project/latest-backup-status.json'
    ].filter(Boolean);

    let foundPath = null;
    let raw = null;
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          raw = fs.readFileSync(p, 'utf8');
          foundPath = p;
          break;
        }
      } catch {
        // ignore unreadable path
      }
    }

    if (!raw) {
      return res.json({
        found: false,
        ok: false,
        message: 'No latest-status.json found inside container yet. Run scripts/backup.sh on Fedora and mount /srv/server/backups/nexus-chat:/host_backups:ro (optional).'
      });
    }

    const parsed = JSON.parse(raw);
    const ts = parsed.timestamp || parsed.finishedAt || parsed.createdAt || null;
    let ageHours = null;
    if (ts) {
      const ms = Date.now() - new Date(ts).getTime();
      if (Number.isFinite(ms)) ageHours = Math.max(0, Math.round((ms / 3600000) * 10) / 10);
    }

    return res.json({
      found: true,
      ok: Boolean(parsed.ok ?? parsed.verified ?? parsed.status === 'ok'),
      statusFile: path.basename(foundPath),
      timestamp: ts,
      ageHours,
      dbSizeBytes: parsed.dbSizeBytes ?? parsed.db_size_bytes ?? null,
      filesCount: parsed.filesCount ?? parsed.files_count ?? null,
      retentionDays: parsed.retentionDays ?? parsed.retention_days ?? null,
      verified: Boolean(parsed.verified ?? parsed.ok ?? false),
      details: parsed.message || parsed.note || null
    });
  } catch (err) {
    return next(err);
  }
});
