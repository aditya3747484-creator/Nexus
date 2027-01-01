import { Router } from 'express';
import { ensureTwoFactorSchema, decryptTotpSecret, verifyTotpCode, consumeRecoveryCode } from '../utils/totp.js';
import { pool } from '../db/pool.js';
import { ensureActivitySchema } from './activity.js';
import { env } from '../config/env.js';
import crypto from 'node:crypto';
import { generateCsrfToken, hashPassword, hashToken, verifyPassword } from '../utils/crypto.js';
import { signRelayDeviceJwt } from '../utils/relayJwt.js';
import { syncRelayUsersNow } from '../services/relaySync.js';
import { getApproxIp, parseDeviceInfo } from '../utils/ua.js';
import { createSessionToken, requireAuth } from '../middleware/session.js';
import { ensureCsrfToken } from '../middleware/csrf.js';
import { loginRateLimiter, recoveryRateLimiter } from '../middleware/rateLimit.js';

export const authRouter = Router();

const MIN_PASSWORD_LENGTH = 10;

function computeRelayVerifier(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    return res.status(200).json({ authenticated: false, user: null, csrfToken: null });
  }
  const csrfToken = ensureCsrfToken(req);
  return res.status(200).json({
    authenticated: true,
    user: req.user,
    csrfToken,
    sessionToken: createSessionToken(req.authSid || req.sessionID, req.user.id)
  });
});

authRouter.post('/login', loginRateLimiter, async (req, res, next) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const device = parseDeviceInfo(req.headers['user-agent'] || '');
  const ipApprox = getApproxIp(req);

  try {
    await ensureActivitySchema();
    await ensureTwoFactorSchema();
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.email, u.display_name, u.avatar_url, u.password_hash, u.role, u.is_active, COALESCE(u.activity_allowed, FALSE) AS activity_allowed, COALESCE(u.preferences, '{}'::jsonb) AS preferences,
              COALESCE(u.totp_enabled, FALSE) AS totp_enabled,
              u.totp_secret_enc,
              COALESCE(u.totp_recovery_hashes, '[]'::jsonb) AS totp_recovery_hashes,
              COALESCE(us.share_security_events, TRUE) AS share_security_events,
              COALESCE(us.notify_new_login, TRUE) AS notify_new_login
       FROM users u
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE LOWER(u.username) = LOWER($1)
       LIMIT 1`,
      [username]
    );

    const user = rows[0];
    const passwordValid = user ? await verifyPassword(user.password_hash, password) : false;

    if (!user || !passwordValid) {
      await pool.query(
        `INSERT INTO login_events (user_id, username_attempted, success, failure_reason, device_type, os_name, browser_name, ip_approx, user_agent)
         VALUES ($1, $2, FALSE, $3, $4, $5, $6, $7, $8)`,
        [
          user ? user.id : null,
          username.slice(0, 64),
          'Invalid credentials',
          device.deviceType,
          device.osName,
          device.browserName,
          ipApprox,
          device.userAgent
        ]
      );
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!user.is_active) {
      await pool.query(
        `INSERT INTO login_events (user_id, username_attempted, success, failure_reason, device_type, os_name, browser_name, ip_approx, user_agent)
         VALUES ($1, $2, FALSE, $3, $4, $5, $6, $7, $8)`,
        [
          user.id,
          username.slice(0, 64),
          'Account disabled',
          device.deviceType,
          device.osName,
          device.browserName,
          ipApprox,
          device.userAgent
        ]
      );
      return res.status(403).json({ error: 'This account has been disabled by the administrator.' });
    }

    // Optional Two-Factor Authentication (TOTP or one-time recovery code)
    if (user.totp_enabled && user.totp_secret_enc) {
      const totpCode = typeof req.body?.totpCode === 'string' ? req.body.totpCode.trim() : '';
      if (!totpCode) {
        return res.status(401).json({
          requires2FA: true,
          error: 'Enter the 6-digit code from your authenticator app (or a recovery code).'
        });
      }
      const secret = decryptTotpSecret(user.totp_secret_enc);
      const validTotp = secret ? verifyTotpCode(secret, totpCode, 1) : false;
      let usedRecovery = false;
      if (!validTotp) {
        const recResult = consumeRecoveryCode(user.totp_recovery_hashes, totpCode);
        if (recResult.matched) {
          usedRecovery = true;
          await pool.query(
            `UPDATE users SET totp_recovery_hashes = $2::jsonb WHERE id = $1`,
            [user.id, JSON.stringify(recResult.remaining)]
          );
          await pool.query(
            `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
             VALUES ($1::uuid, $2, '2fa_recovery_used', 'user', $3::text, $4::jsonb, $5)`,
            [user.id, user.role, String(user.id), JSON.stringify({ remaining: recResult.remaining.length }), ipApprox]
          ).catch(() => {});
        }
      }
      if (!validTotp && !usedRecovery) {
        await pool.query(
          `INSERT INTO login_events (user_id, username_attempted, success, failure_reason, device_type, os_name, browser_name, ip_approx, user_agent)
           VALUES ($1, $2, FALSE, $3, $4, $5, $6, $7, $8)`,
          [
            user.id,
            username.slice(0, 64),
            'Invalid 2FA code',
            device.deviceType,
            device.osName,
            device.browserName,
            ipApprox,
            device.userAgent
          ]
        );
        return res.status(401).json({
          requires2FA: true,
          error: 'Invalid 2FA or recovery code. Please try again.'
        });
      }
    }

    let sessionId = null;
    let csrfToken = null;

    if (req.session) {
      try {
        await new Promise((resolve, reject) => {
          req.session.regenerate((err) => (err ? reject(err) : resolve()));
        });
        req.session.userId = user.id;
        csrfToken = ensureCsrfToken(req);
        await new Promise((resolve, reject) => {
          req.session.save((err) => (err ? reject(err) : resolve()));
        });
        sessionId = req.sessionID;
        await pool.query(
          `UPDATE sessions
           SET user_id = $1, device_type = $2, os_name = $3, browser_name = $4, ip_approx = $5, user_agent = $6, last_active_at = NOW()
           WHERE sid = $7`,
          [user.id, device.deviceType, device.osName, device.browserName, ipApprox, device.userAgent, sessionId]
        );
      } catch {
        sessionId = null;
      }
    }

    if (!sessionId) {
      sessionId = crypto.randomBytes(24).toString('base64url');
      csrfToken = generateCsrfToken();
      const ttlMs = env.sessionTtlDays * 24 * 60 * 60 * 1000;
      const sessPayload = {
        cookie: {
          originalMaxAge: ttlMs,
          expires: new Date(Date.now() + ttlMs).toISOString(),
          secure: env.isProd,
          httpOnly: true,
          path: '/',
          sameSite: env.isProd ? 'none' : 'lax'
        },
        userId: user.id,
        csrfToken
      };
      await pool.query(
        `INSERT INTO sessions (sid, sess, expire, user_id, device_type, os_name, browser_name, ip_approx, user_agent, last_active_at)
         VALUES ($1, $2::jsonb, NOW() + ($3 || ' days')::interval, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (sid) DO UPDATE SET
           sess = EXCLUDED.sess,
           expire = EXCLUDED.expire,
           user_id = EXCLUDED.user_id,
           is_revoked = FALSE,
           last_active_at = NOW()`,
        [
          sessionId,
          JSON.stringify(sessPayload),
          String(env.sessionTtlDays),
          user.id,
          device.deviceType,
          device.osName,
          device.browserName,
          ipApprox,
          device.userAgent
        ]
      );
    }

    // Record successful login event
    await pool.query(
      `INSERT INTO login_events (user_id, username_attempted, success, device_type, os_name, browser_name, ip_approx, user_agent, session_id)
       VALUES ($1, $2, TRUE, $3, $4, $5, $6, $7, $8)`,
      [user.id, user.username, device.deviceType, device.osName, device.browserName, ipApprox, device.userAgent, sessionId]
    );

    // Store salted PBKDF2-SHA256 verifier for messaging users (never admin) for offline Relay login
    if (user.role === 'user') {
      const { salt, hash } = computeRelayVerifier(password);
      await pool.query(
        'UPDATE users SET relay_pwd_salt = $1, relay_pwd_hash = $2 WHERE id = $3',
        [salt, hash, user.id]
      );
      syncRelayUsersNow().catch(() => {});
    }

    // Record security notification for the account owner
    if (user.notify_new_login) {
      const shareWithPartner = user.role === 'user' && Boolean(user.share_security_events);
      await pool.query(
        `INSERT INTO security_notifications (user_id, event_type, title, message, metadata, is_shared_with_partner)
         VALUES ($1, 'new_login', 'New login detected', $2, $3, $4)`,
        [
          user.id,
          `Signed in from ${device.deviceType} (${device.browserName} on ${device.osName})`,
          JSON.stringify({
            deviceType: device.deviceType,
            osName: device.osName,
            browserName: device.browserName,
            ipApprox
          }),
          shareWithPartner
        ]
      );
    }

    return res.status(200).json({
      authenticated: true,
      csrfToken,
      sessionToken: createSessionToken(sessionId, user.id),
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
        role: user.role,
        activityAllowed: Boolean(user.activity_allowed),
        nexecoAllowed: Boolean(user.role === 'admin' || user.preferences?.nexecoAllowed === true),
        preferences: user.preferences || {}
      }
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  const sid = req.authSid || req.sessionID;
  try {
    await pool.query('UPDATE sessions SET is_revoked = TRUE WHERE sid = $1', [sid]);
    await new Promise((resolve) => {
      req.session.destroy(() => resolve());
    });
    res.clearCookie(env.sessionCookieName);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    });
  }

  try {
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const user = rows[0];
    if (!user || !(await verifyPassword(user.password_hash, currentPassword))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await hashPassword(newPassword);
    if (req.user.role === 'user') {
      const { salt, hash } = computeRelayVerifier(newPassword);
      await pool.query(
        'UPDATE users SET password_hash = $1, relay_pwd_salt = $2, relay_pwd_hash = $3, updated_at = NOW() WHERE id = $4',
        [newHash, salt, hash, req.user.id]
      );
      syncRelayUsersNow().catch(() => {});
    } else {
      await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
        newHash,
        req.user.id
      ]);
    }

    // Revoke all other sessions for security while keeping current session active
    const currentSid = req.authSid || req.sessionID;
    await pool.query(
      'UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1 AND sid <> $2 AND is_revoked = FALSE',
      [req.user.id, currentSid]
    );

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, ip_approx)
       VALUES ($1::uuid, $2, 'password_changed', 'user', $3::text, $4)`,
      [req.user.id, req.user.role, String(req.user.id), getApproxIp(req)]
    ).catch((logErr) => console.warn('password_changed audit log warning:', logErr.message));

    await pool.query(
      'UPDATE relay_devices SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [req.user.id]
    ).catch(() => {});
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${req.user.id}`).emit('session:revoked', { allOthers: true, keepSid: currentSid });
      }
    } catch {}
    return res.status(200).json({ ok: true, message: 'Password updated and other sessions revoked.' });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/recovery/reset', recoveryRateLimiter, async (req, res, next) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const recoveryCode =
    typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode.trim().toUpperCase() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!username || !recoveryCode || !newPassword) {
    return res.status(400).json({
      error: 'Username, one-time recovery code, and new password are required.'
    });
  }

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: userRows } = await client.query(
      'SELECT id, is_active, role FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
      [username]
    );
    const user = userRows[0];

    if (!user || !user.is_active) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid username or recovery code.' });
    }

    const codeHash = hashToken(recoveryCode);
    const { rows: tokenRows } = await client.query(
      `SELECT id FROM password_recovery_tokens
       WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL AND expires_at > NOW()
       LIMIT 1`,
      [user.id, codeHash]
    );

    const token = tokenRows[0];
    if (!token) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid or expired recovery code.' });
    }

    const newHash = await hashPassword(newPassword);

    await client.query('UPDATE password_recovery_tokens SET used_at = NOW() WHERE id = $1', [token.id]);
    if (user.role === 'user') {
      const { salt, hash } = computeRelayVerifier(newPassword);
      await client.query(
        'UPDATE users SET password_hash = $1, relay_pwd_salt = $2, relay_pwd_hash = $3, updated_at = NOW() WHERE id = $4',
        [newHash, salt, hash, user.id]
      );
    } else {
      await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
        newHash,
        user.id
      ]);
    }
    await client.query('UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1', [user.id]);

    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, ip_approx)
       VALUES ($1::uuid, $2, 'password_recovered', 'user', $1::text, $3)`,
      [user.id, user.role, getApproxIp(req)]
    );

    await client.query('COMMIT');
    if (user.role === 'user') {
      syncRelayUsersNow().catch(() => {});
    }
    return res.status(200).json({
      ok: true,
      message: 'Password has been reset. You can now log in with your new password.'
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

authRouter.post('/relay-token', requireAuth, async (req, res, next) => {
  if (!env.relayJwtSecret) {
    return res.status(503).json({ error: 'Cloud relay is not configured on Fedora yet.' });
  }
  const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
  const deviceId = rawDeviceId ? rawDeviceId.slice(0, 128) : crypto.randomUUID();
  const deviceLabel = typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim().slice(0, 128) : null;

  try {
    const { rows: existingDev } = await pool.query(
      'SELECT device_id, is_revoked FROM relay_devices WHERE device_id = $1 LIMIT 1',
      [deviceId]
    );
    if (existingDev[0]?.is_revoked) {
      return res.status(403).json({ error: 'This device has been revoked.' });
    }

    await pool.query(
      `INSERT INTO relay_devices (device_id, user_id, device_label, last_token_issued_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (device_id) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         device_label = COALESCE(EXCLUDED.device_label, relay_devices.device_label),
         last_token_issued_at = NOW()`,
      [deviceId, req.user.id, deviceLabel]
    );

    const { rows: partnerRows } = await pool.query(
      `SELECT p.id, p.username, p.display_name, p.avatar_url, p.is_active
       FROM users u
       JOIN users p ON p.id = u.partner_id
       WHERE u.id = $1 AND p.role = 'user' AND p.is_active = TRUE
       LIMIT 1`,
      [req.user.id]
    );

    const { token, expiresAt } = signRelayDeviceJwt(
      { userId: req.user.id, deviceId, role: req.user.role },
      env.relayJwtSecret
    );

    return res.status(200).json({
      token,
      deviceId,
      relayUrl: env.relayUrl,
      partnerId: partnerRows[0]?.id || null,
      partner: partnerRows[0]
        ? {
            id: partnerRows[0].id,
            username: partnerRows[0].username,
            displayName: partnerRows[0].display_name,
            avatarUrl: partnerRows[0].avatar_url,
            isActive: partnerRows[0].is_active,
            isOnline: false
          }
        : null,
      expiresAt
    });
  } catch (err) {
    return next(err);
  }
});

// Verify current user's login password (used for Gallery Lock and sensitive actions)
authRouter.post('/verify-password', requireAuth, async (req, res, next) => {
  try {
    const password = String(req.body?.password || '');
    if (!password) {
      return res.status(400).json({ error: 'Password is required.' });
    }
    const { rows } = await pool.query(
      `SELECT password_hash FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(user.password_hash, password))) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
