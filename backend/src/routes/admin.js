import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
import { Router } from 'express';
import { pool, checkDatabaseHealth } from '../db/pool.js';
import { requireAdmin } from '../middleware/session.js';
import { computeRelayVerifier, generateRecoveryCode, hashPassword, hashToken } from '../utils/crypto.js';
import { syncRelayUsersNow } from '../services/relaySync.js';
import { isUserConnected } from '../realtime/presence.js';
import { getApproxIp } from '../utils/ua.js';
import { ensureNextcloudSchema } from './nextcloud.js';
import { ensureActivitySchema, getLiveActivityForUser } from './activity.js';
import { runServerDiagnostics, buildWeeklyReportMarkdown, generateAndSaveWeeklyReport, ensureDiagnosticsSchema, runDiagnosticScript } from '../services/diagnostics.js';
import { scanServerCache, runServerCleanup } from '../services/cleaner.js';
import { getSecuritySummary } from '../middleware/securityHardening.js';

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/users', async (_req, res, next) => {
  try {
    await ensureNextcloudSchema();
    await ensureActivitySchema();
    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.email, u.display_name, u.role, u.is_active, u.last_seen_at, u.created_at,
         u.nextcloud_allowed AS "nextcloudAllowed",
         COALESCE(u.activity_allowed, FALSE) AS "activityAllowed",
         COALESCE((u.preferences->>'nexecoAllowed')::boolean, FALSE) AS "nexecoAllowed",
         u.partner_id, p.username AS partner_username, p.display_name AS partner_display_name,
         COUNT(s.sid) FILTER (WHERE s.expire > NOW() AND s.is_revoked = FALSE)::int AS active_device_count,
         (
           SELECT COUNT(*)::int FROM messages m
           WHERE m.sender_id = u.id OR m.recipient_id = u.id
         ) AS message_count
       FROM users u
       LEFT JOIN users p ON p.id = u.partner_id
       LEFT JOIN sessions s ON s.user_id = u.id
       GROUP BY u.id, p.username, p.display_name
       ORDER BY u.role ASC, u.created_at ASC`
    );
    return res.status(200).json({
      users: rows.map((u) => ({
        ...u,
        is_online: isUserConnected(u.id)
      }))
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/system', async (_req, res, next) => {
  try {
    const [dbHealth, statsRes, dbSizeRes, securityRes, devicesRes] = await Promise.all([
      checkDatabaseHealth(),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users WHERE role = 'user') AS messaging_users,
          (SELECT COUNT(*)::int FROM messages) AS total_messages,
          (SELECT COUNT(*)::int FROM sessions WHERE expire > NOW() AND is_revoked = FALSE) AS active_sessions,
          (SELECT COUNT(*)::int FROM login_events WHERE created_at > NOW() - INTERVAL '24 hours') AS logins_24h,
          (SELECT COUNT(*)::int FROM login_events WHERE created_at > NOW() - INTERVAL '24 hours' AND success = FALSE) AS failed_logins_24h
      `),
      pool.query('SELECT pg_database_size(current_database())::bigint AS size_bytes'),
      pool.query(`
        SELECT id, actor_type, action, target_type, ip_approx, created_at
        FROM audit_logs
        ORDER BY created_at DESC
        LIMIT 25
      `),
      pool.query(`
        SELECT
          u.id AS user_id,
          u.username,
          u.display_name,
          u.role,
          COUNT(s.sid) FILTER (WHERE s.expire > NOW() AND s.is_revoked = FALSE)::int AS active_devices
        FROM users u
        LEFT JOIN sessions s ON s.user_id = u.id
        GROUP BY u.id
        ORDER BY u.role ASC, u.created_at ASC
      `)
    ]);

    const mem = process.memoryUsage();
    const totalSysMem = os.totalmem();
    const freeSysMem = os.freemem();

    return res.status(200).json({
      application: {
        status: 'healthy',
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        processMemoryMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024))
      },
      server: {
        platform: `${os.type()} ${os.release()}`,
        loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
        memoryUsedPercent: Math.round(((totalSysMem - freeSysMem) / totalSysMem) * 100),
        totalMemoryGb: Number((totalSysMem / (1024 * 1024 * 1024)).toFixed(1))
      },
      database: {
        ...dbHealth,
        sizeMb: Number((Number(dbSizeRes.rows[0]?.size_bytes || 0) / (1024 * 1024)).toFixed(2)),
        counts: statsRes.rows[0]
      },
      activeDevicesByUser: devicesRes.rows,
      auditLogs: securityRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/sessions', async (req, res, next) => {
  try {
    const [sessionsRes, countsRes] = await Promise.all([
      pool.query(`
        SELECT
          s.sid,
          s.user_id,
          u.username,
          u.display_name,
          u.role,
          s.device_type,
          s.os_name,
          s.browser_name,
          s.ip_approx,
          s.user_agent,
          s.is_revoked,
          s.created_at,
          s.last_active_at,
          s.expire
        FROM sessions s
        LEFT JOIN users u ON u.id = s.user_id
        WHERE s.expire > NOW()
        ORDER BY s.is_revoked ASC, s.last_active_at DESC
      `),
      pool.query(`
        SELECT
          u.id AS user_id,
          u.username,
          u.display_name,
          u.role,
          COUNT(s.sid) FILTER (WHERE s.expire > NOW() AND s.is_revoked = FALSE)::int AS active_count
        FROM users u
        LEFT JOIN sessions s ON s.user_id = u.id
        GROUP BY u.id
        ORDER BY u.role ASC, u.created_at ASC
      `)
    ]);

    const sessions = sessionsRes.rows.map((s) => ({
      id: s.sid,
      userId: s.user_id,
      username: s.username || 'unknown',
      displayName: s.display_name || 'Unknown User',
      role: s.role || 'user',
      deviceType: s.device_type || 'Unknown device',
      osName: s.os_name || 'Unknown OS',
      browserName: s.browser_name || 'Unknown browser',
      ipApprox: s.ip_approx || 'Unknown',
      userAgent: s.user_agent || '',
      isCurrent: s.sid === (req.authSid || req.sessionID),
      isRevoked: Boolean(s.is_revoked),
      createdAt: s.created_at,
      lastActiveAt: s.last_active_at,
      expiresAt: s.expire
    }));

    return res.status(200).json({
      sessions,
      activeDevicesByUser: countsRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/sessions/:sid', async (req, res, next) => {
  const targetSid = req.params.sid;
  if (targetSid === (req.authSid || req.sessionID)) {
    return res.status(400).json({ error: 'Use Log out to end your own current session.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE sessions
       SET is_revoked = TRUE
       WHERE sid = $1 AND is_revoked = FALSE
       RETURNING sid, user_id`,
      [targetSid]
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'Active session not found.' });
    }

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'admin_session_revoked', 'session', $2, $3, $4)`,
      [
        req.user.id,
        targetSid.slice(0, 16),
        JSON.stringify({ targetUserId: rows[0].user_id }),
        getApproxIp(req)
      ]
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/login-events', async (req, res, next) => {
  const status = req.query.status === 'success' || req.query.status === 'failed' ? req.query.status : 'all';
  const rawLimit = Number.parseInt(String(req.query.limit || '100'), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;

  try {
    const whereClause =
      status === 'success'
        ? 'WHERE le.success = TRUE'
        : status === 'failed'
          ? 'WHERE le.success = FALSE'
          : '';

    const [eventsRes, summaryRes] = await Promise.all([
      pool.query(
        `SELECT
           le.id,
           le.user_id,
           le.username_attempted,
           u.username AS matched_username,
           u.display_name AS matched_display_name,
           u.role AS matched_role,
           le.success,
           le.failure_reason,
           le.device_type,
           le.os_name,
           le.browser_name,
           le.ip_approx,
           le.user_agent,
           le.session_id,
           le.created_at
         FROM login_events le
         LEFT JOIN users u ON u.id = le.user_id
         ${whereClause}
         ORDER BY le.created_at DESC
         LIMIT $1`,
        [limit]
      ),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours')::int AS total_24h,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours' AND success = TRUE)::int AS success_24h,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours' AND success = FALSE)::int AS failed_24h
        FROM login_events
      `)
    ]);

    return res.status(200).json({
      loginEvents: eventsRes.rows,
      summary: summaryRes.rows[0] || { total_24h: 0, success_24h: 0, failed_24h: 0 }
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/users', async (req, res, next) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const email = typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim() : null;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const partnerId = typeof req.body?.partnerId === 'string' && req.body.partnerId.trim() ? req.body.partnerId.trim() : null;

  if (!username || !displayName || password.length < 10) {
    return res.status(400).json({
      error: 'Username, displayName, and a password of at least 10 characters are required.'
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (partnerId) {
      const { rows: pRows } = await client.query(
        "SELECT id, partner_id FROM users WHERE id = $1 AND role = 'user' LIMIT 1",
        [partnerId]
      );
      if (!pRows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Selected partner account was not found.' });
      }
      if (pRows[0].partner_id) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Selected partner account is already paired.' });
      }
    }

    const passwordHash = await hashPassword(password);
    const { salt: relaySalt, hash: relayHash } = computeRelayVerifier(password);
    const { rows } = await client.query(
      `INSERT INTO users (username, email, display_name, password_hash, relay_pwd_salt, relay_pwd_hash, role, partner_id)
       VALUES ($1, $2, $3, $4, $5, $6, 'user', $7)
       RETURNING id, username, email, display_name, role, is_active, partner_id, created_at`,
      [username, email, displayName, passwordHash, relaySalt, relayHash, partnerId]
    );
    const createdUser = rows[0];

    if (partnerId) {
      await client.query('UPDATE users SET partner_id = $1, updated_at = NOW() WHERE id = $2', [
        createdUser.id,
        partnerId
      ]);
    }

    await client.query('INSERT INTO user_settings (user_id) VALUES ($1)', [createdUser.id]);
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'user_created', 'user', $2, $3, $4)`,
      [
        req.user.id,
        createdUser.id,
        JSON.stringify({ username: createdUser.username, partnerId }),
        getApproxIp(req)
      ]
    );

    await client.query('COMMIT');
    syncRelayUsersNow().catch(() => {});
    return res.status(201).json({ user: createdUser });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username or email already exists.' });
    }
    return next(err);
  } finally {
    client.release();
  }
});

adminRouter.post('/pairs', async (req, res, next) => {
  const u1 = req.body?.user1 || {};
  const u2 = req.body?.user2 || {};

  const parseUser = (u) => ({
    username: typeof u.username === 'string' ? u.username.trim() : '',
    displayName: typeof u.displayName === 'string' ? u.displayName.trim() : '',
    email: typeof u.email === 'string' && u.email.trim() ? u.email.trim() : null,
    password: typeof u.password === 'string' ? u.password : ''
  });

  const a = parseUser(u1);
  const b = parseUser(u2);

  if (!a.username || !a.displayName || a.password.length < 10) {
    return res.status(400).json({ error: 'Account 1 requires username, display name, and password (>= 10 chars).' });
  }
  if (!b.username || !b.displayName || b.password.length < 10) {
    return res.status(400).json({ error: 'Account 2 requires username, display name, and password (>= 10 chars).' });
  }
  if (a.username.toLowerCase() === b.username.toLowerCase()) {
    return res.status(400).json({ error: 'Account 1 and Account 2 must have different usernames.' });
  }
  if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) {
    return res.status(400).json({ error: 'Account 1 and Account 2 must have different emails.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const [hashA, hashB] = await Promise.all([hashPassword(a.password), hashPassword(b.password)]);
    const relayA = computeRelayVerifier(a.password);
    const relayB = computeRelayVerifier(b.password);

    const { rows: rowsA } = await client.query(
      `INSERT INTO users (username, email, display_name, password_hash, relay_pwd_salt, relay_pwd_hash, role)
       VALUES ($1, $2, $3, $4, $5, $6, 'user')
       RETURNING id, username, email, display_name, role, is_active, created_at`,
      [a.username, a.email, a.displayName, hashA, relayA.salt, relayA.hash]
    );
    const createdA = rowsA[0];

    const { rows: rowsB } = await client.query(
      `INSERT INTO users (username, email, display_name, password_hash, relay_pwd_salt, relay_pwd_hash, role, partner_id)
       VALUES ($1, $2, $3, $4, $5, $6, 'user', $7)
       RETURNING id, username, email, display_name, role, is_active, partner_id, created_at`,
      [b.username, b.email, b.displayName, hashB, relayB.salt, relayB.hash, createdA.id]
    );
    const createdB = rowsB[0];

    await client.query('UPDATE users SET partner_id = $1 WHERE id = $2', [createdB.id, createdA.id]);
    createdA.partner_id = createdB.id;

    await client.query('INSERT INTO user_settings (user_id) VALUES ($1), ($2)', [createdA.id, createdB.id]);
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'pair_created', 'user', $2, $3, $4)`,
      [
        req.user.id,
        createdA.id,
        JSON.stringify({ user1: createdA.username, user2: createdB.username }),
        getApproxIp(req)
      ]
    );

    await client.query('COMMIT');
    syncRelayUsersNow().catch(() => {});
    return res.status(201).json({ users: [createdA, createdB] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'One of the usernames or emails already exists.' });
    }
    return next(err);
  } finally {
    client.release();
  }
});

adminRouter.post('/pairs/link', async (req, res, next) => {
  const userId1 = typeof req.body?.userId1 === 'string' ? req.body.userId1.trim() : '';
  const userId2 = typeof req.body?.userId2 === 'string' ? req.body.userId2.trim() : '';

  if (!userId1 || !userId2 || userId1 === userId2) {
    return res.status(400).json({ error: 'Two distinct user accounts are required to pair.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      "SELECT id, username, partner_id FROM users WHERE id = ANY($1::uuid[]) AND role = 'user'",
      [[userId1, userId2]]
    );
    if (rows.length !== 2) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Both messaging accounts must exist.' });
    }
    if (rows.some((r) => r.partner_id)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'One or both accounts are already paired. Unpair them first.' });
    }

    await client.query('UPDATE users SET partner_id = $1, updated_at = NOW() WHERE id = $2', [userId2, userId1]);
    await client.query('UPDATE users SET partner_id = $1, updated_at = NOW() WHERE id = $2', [userId1, userId2]);

    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'pair_linked', 'user', $2, $3, $4)`,
      [
        req.user.id,
        userId1,
        JSON.stringify({ userId1, userId2 }),
        getApproxIp(req)
      ]
    );

    await client.query('COMMIT');
    return res.status(200).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

adminRouter.post('/pairs/unlink', async (req, res, next) => {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
  if (!userId) {
    return res.status(400).json({ error: 'userId is required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      "SELECT id, partner_id FROM users WHERE id = $1 AND role = 'user' LIMIT 1",
      [userId]
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User account not found.' });
    }
    const partnerId = rows[0].partner_id;
    await client.query('UPDATE users SET partner_id = NULL, updated_at = NOW() WHERE id = $1 OR partner_id = $1', [userId]);
    if (partnerId) {
      await client.query('UPDATE users SET partner_id = NULL, updated_at = NOW() WHERE id = $1 OR partner_id = $1', [partnerId]);
    }
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'pair_unlinked', 'user', $2, $3, $4)`,
      [req.user.id, userId, JSON.stringify({ userId, partnerId }), getApproxIp(req)]
    );
    await client.query('COMMIT');
    return res.status(200).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

adminRouter.patch('/users/:id', async (req, res, next) => {
  const targetId = req.params.id;
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const email = req.body?.email !== undefined
    ? (typeof req.body.email === 'string' && req.body.email.trim() ? req.body.email.trim() : null)
    : undefined;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (password && password.length < 10) {
    return res.status(400).json({ error: 'New password must be at least 10 characters.' });
  }

  try {
    const { rows: existingRows } = await pool.query(
      "SELECT id, username, display_name, email FROM users WHERE id = $1 AND role = 'user' LIMIT 1",
      [targetId]
    );
    if (!existingRows[0]) {
      return res.status(404).json({ error: 'Messaging user account not found.' });
    }

    const nextUsername = username || existingRows[0].username;
    const nextDisplayName = displayName || existingRows[0].display_name;
    const nextEmail = email !== undefined ? email : existingRows[0].email;

    if (password) {
      const passwordHash = await hashPassword(password);
      const { salt, hash } = computeRelayVerifier(password);
      await pool.query(
        `UPDATE users
         SET username = $1, display_name = $2, email = $3,
             password_hash = $4, relay_pwd_salt = $5, relay_pwd_hash = $6, updated_at = NOW()
         WHERE id = $7`,
        [nextUsername, nextDisplayName, nextEmail, passwordHash, salt, hash, targetId]
      );
      syncRelayUsersNow().catch(() => {});
    } else {
      await pool.query(
        `UPDATE users
         SET username = $1, display_name = $2, email = $3, updated_at = NOW()
         WHERE id = $4`,
        [nextUsername, nextDisplayName, nextEmail, targetId]
      );
    }

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'user_updated', 'user', $2, $3, $4)`,
      [
        req.user.id,
        targetId,
        JSON.stringify({ username: nextUsername, passwordChanged: Boolean(password) }),
        getApproxIp(req)
      ]
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username or email already exists.' });
    }
    return next(err);
  }
});

adminRouter.post('/users/:id/remote-wipe', async (req, res, next) => {
  const targetId = req.params.id;
  const wipeAt = Date.now();
  try {
    await pool.query(
      `UPDATE users
       SET preferences = COALESCE(preferences, '{}'::jsonb) || jsonb_build_object('remoteWipeAt', $2::bigint),
           updated_at = NOW()
       WHERE id = $1`,
      [targetId, wipeAt]
    );
    const revSess = await pool.query(
      'UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [targetId]
    );
    const revRelay = await pool.query(
      'UPDATE relay_devices SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [targetId]
    ).catch(() => ({ rowCount: 0 }));
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1::uuid, 'admin', 'admin_user_sessions_revoked', 'user', $2::text, $3, $4)`,
      [req.user.id, String(targetId), JSON.stringify({ remoteWipe: true, wipeAt, revokedSessions: revSess.rowCount || 0, revokedRelay: revRelay.rowCount || 0 }), getApproxIp(req)]
    ).catch(() => {});
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${targetId}`).emit('user:remote-wipe', { wipeAt });
        io.to(`user:${targetId}`).emit('session:revoked', { allOthers: true, wipe: true });
      }
    } catch {}
    return res.status(200).json({ ok: true, wipeAt, revokedSessions: revSess.rowCount || 0, revokedRelay: revRelay.rowCount || 0 });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/users/:id/kill-app', async (req, res, next) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Cannot disable your own admin account.' });
  }
  const wipeAt = Date.now();
  try {
    await pool.query(
      `UPDATE users
       SET is_active = FALSE,
           preferences = COALESCE(preferences, '{}'::jsonb) || jsonb_build_object('remoteWipeAt', $2::bigint),
           updated_at = NOW()
       WHERE id = $1`,
      [targetId, wipeAt]
    );
    const revSess = await pool.query(
      'UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [targetId]
    );
    const revRelay = await pool.query(
      'UPDATE relay_devices SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [targetId]
    ).catch(() => ({ rowCount: 0 }));
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1::uuid, 'admin', 'admin_user_sessions_revoked', 'user', $2::text, $3, $4)`,
      [req.user.id, String(targetId), JSON.stringify({ killApp: true, wipeAt, revokedSessions: revSess.rowCount || 0, revokedRelay: revRelay.rowCount || 0 }), getApproxIp(req)]
    ).catch(() => {});
    syncRelayUsersNow().catch(() => {});
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${targetId}`).emit('user:remote-wipe', { wipeAt, killed: true });
        io.to(`user:${targetId}`).emit('session:revoked', { allOthers: true, killed: true });
      }
    } catch {}
    return res.status(200).json({ ok: true, wipeAt, revokedSessions: revSess.rowCount || 0, revokedRelay: revRelay.rowCount || 0 });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/users/:id/revoke-sessions', async (req, res, next) => {
  const targetId = req.params.id;
  try {
    const result = await pool.query(
      'UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
      [targetId]
    );
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'admin_user_sessions_revoked', 'user', $2, $3, $4)`,
      [req.user.id, targetId, JSON.stringify({ revokedCount: result.rowCount || 0 }), getApproxIp(req)]
    );
    return res.status(200).json({ ok: true, revokedCount: result.rowCount || 0 });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/users/:id', async (req, res, next) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Administrator cannot delete their own account.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: targetRows } = await client.query(
      "SELECT id, username, partner_id FROM users WHERE id = $1 AND role = 'user' LIMIT 1",
      [targetId]
    );
    if (!targetRows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Messaging user account not found.' });
    }
    const partnerId = targetRows[0].partner_id;

    // Unlink partner and clean up pair game state if needed
    await client.query('UPDATE users SET partner_id = NULL WHERE partner_id = $1', [targetId]);
    if (partnerId) {
      const pairKey = [String(targetId), String(partnerId)].sort().join(':');
      await client.query('DELETE FROM couple_game_state WHERE pair_key = $1', [pairKey]);
    }
    await client.query('DELETE FROM couple_game_state WHERE pair_key = $1', [`solo:${targetId}`]);

    // Clean up tables with RESTRICT/NO ACTION FKs on users
    await client.query('DELETE FROM messages WHERE sender_id = $1 OR recipient_id = $1', [targetId]);
    await client.query('DELETE FROM scheduled_messages WHERE sender_id = $1 OR recipient_id = $1', [targetId]);
    await client.query('DELETE FROM memories WHERE created_by = $1', [targetId]);
    await client.query('DELETE FROM journal_entries WHERE author_id = $1', [targetId]);
    await client.query('DELETE FROM music_tracks WHERE uploaded_by = $1', [targetId]);
    await client.query('DELETE FROM music_playlists WHERE created_by = $1', [targetId]);
    await client.query('DELETE FROM music_queue WHERE added_by = $1', [targetId]);
    await client.query('DELETE FROM soundboard_clips WHERE user_id = $1', [targetId]);
    await client.query('DELETE FROM sessions WHERE user_id = $1', [targetId]);
    await client.query('DELETE FROM users WHERE id = $1', [targetId]);

    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'user_deleted', 'user', $2, $3, $4)`,
      [req.user.id, targetId, JSON.stringify({ username: targetRows[0].username }), getApproxIp(req)]
    );

    await client.query('COMMIT');
    syncRelayUsersNow().catch(() => {});
    return res.status(200).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

adminRouter.patch('/users/:id/status', async (req, res, next) => {
  const targetId = req.params.id;
  const isActive = Boolean(req.body?.isActive);

  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Administrator cannot disable their own account.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE users SET is_active = $1, updated_at = NOW()
       WHERE id = $2 AND role = 'user'
       RETURNING id, username, is_active`,
      [isActive, targetId]
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    if (!isActive) {
      await pool.query('UPDATE sessions SET is_revoked = TRUE WHERE user_id = $1', [targetId]);
    }

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', $2, 'user', $3, $4, $5)`,
      [
        req.user.id,
        isActive ? 'user_enabled' : 'user_disabled',
        targetId,
        JSON.stringify({ isActive }),
        getApproxIp(req)
      ]
    );

    return res.status(200).json({ user: rows[0] });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/users/:id/recovery-code', async (req, res, next) => {
  const targetId = req.params.id;

  try {
    const { rows: userRows } = await pool.query(
      'SELECT id, username FROM users WHERE id = $1 AND is_active = TRUE',
      [targetId]
    );
    if (!userRows[0]) {
      return res.status(404).json({ error: 'Active user account not found.' });
    }

    const rawCode = generateRecoveryCode();
    const codeHash = hashToken(rawCode);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await pool.query(
      'UPDATE password_recovery_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [targetId]
    );

    await pool.query(
      `INSERT INTO password_recovery_tokens (user_id, token_hash, token_type, expires_at)
       VALUES ($1, $2, 'one_time_code', $3)`,
      [targetId, codeHash, expiresAt]
    );

    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, ip_approx)
       VALUES ($1, 'admin', 'recovery_code_generated', 'user', $2, $3)`,
      [req.user.id, targetId, getApproxIp(req)]
    );

    return res.status(201).json({
      username: userRows[0].username,
      recoveryCode: rawCode,
      expiresAt: expiresAt.toISOString(),
      note: 'Share this one-time code securely with the user. It expires in 15 minutes and cannot be viewed again.'
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/database', async (_req, res, next) => {
  try {
    const [dbSizeRes, tableStatsRes, cleanableRes] = await Promise.all([
      pool.query('SELECT pg_database_size(current_database())::bigint AS size_bytes'),
      pool.query(`
        SELECT
          relname AS table_name,
          n_live_tup::bigint AS row_estimate,
          pg_total_relation_size(relid)::bigint AS total_bytes
        FROM pg_stat_user_tables
        ORDER BY pg_total_relation_size(relid) DESC
      `),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM sessions WHERE expire <= NOW() OR is_revoked = TRUE) AS expired_or_revoked_sessions,
          (SELECT COUNT(*)::int FROM user_statuses WHERE expires_at <= NOW()) AS expired_statuses,
          (SELECT COUNT(*)::int FROM password_recovery_tokens WHERE used_at IS NOT NULL OR expires_at <= NOW()) AS used_or_expired_tokens,
          (SELECT COUNT(*)::int FROM scheduled_messages WHERE status IN ('sent', 'cancelled')) AS finished_scheduled_messages,
          (SELECT COUNT(*)::int FROM security_notifications WHERE is_read = TRUE AND created_at < NOW() - INTERVAL '14 days') AS old_read_notifications,
          (SELECT COUNT(*)::int FROM login_events WHERE created_at < NOW() - INTERVAL '30 days') AS old_login_events,
          (SELECT COUNT(*)::int FROM audit_logs WHERE created_at < NOW() - INTERVAL '60 days') AS old_audit_logs,
          (SELECT COUNT(*)::int FROM messages WHERE is_deleted = TRUE) AS soft_deleted_messages,
          (SELECT COUNT(*)::int FROM messages WHERE created_at < NOW() - INTERVAL '90 days') AS old_messages_90d,
          (SELECT COUNT(*)::int FROM messages WHERE created_at < NOW() - INTERVAL '30 days') AS old_messages_30d
      `)
    ]);

    const sizeBytes = Number(dbSizeRes.rows[0]?.size_bytes || 0);
    const tables = tableStatsRes.rows.map((t) => ({
      name: t.table_name,
      rows: Number(t.row_estimate || 0),
      sizeKb: Number((Number(t.total_bytes || 0) / 1024).toFixed(1))
    }));

    return res.status(200).json({
      databaseSizeMb: Number((sizeBytes / (1024 * 1024)).toFixed(2)),
      tables,
      cleanable: cleanableRes.rows[0]
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/database/cleanup', async (req, res, next) => {
  const action = typeof req.body?.action === 'string' ? req.body.action : '';
  const allowed = [
    'safe_cache',
    'expired_sessions',
    'expired_statuses',
    'old_logs',
    'deleted_messages',
    'old_messages_90d',
    'old_messages_30d',
    'vacuum'
  ];

  if (!allowed.includes(action)) {
    return res.status(400).json({ error: 'Invalid database cleanup action.' });
  }

  if (action === 'vacuum') {
    try {
      await pool.query('VACUUM ANALYZE');
      await pool.query(
        `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, ip_approx)
         VALUES ($1, 'admin', 'admin_db_vacuum', 'database', $2)`,
        [req.user.id, getApproxIp(req)]
      );
      return res.status(200).json({
        ok: true,
        action,
        deleted: {},
        totalDeleted: 0,
        message: 'Database VACUUM ANALYZE completed.'
      });
    } catch (err) {
      return next(err);
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const deleted = {};

    if (action === 'safe_cache' || action === 'expired_sessions') {
      const r = await client.query('DELETE FROM sessions WHERE expire <= NOW() OR is_revoked = TRUE');
      deleted.sessions = r.rowCount || 0;
    }

    if (action === 'safe_cache' || action === 'expired_statuses') {
      const r = await client.query('DELETE FROM user_statuses WHERE expires_at <= NOW()');
      deleted.expiredStatuses = r.rowCount || 0;
    }

    if (action === 'safe_cache') {
      const r1 = await client.query('DELETE FROM password_recovery_tokens WHERE used_at IS NOT NULL OR expires_at <= NOW()');
      const r2 = await client.query("DELETE FROM scheduled_messages WHERE status IN ('sent', 'cancelled')");
      deleted.recoveryTokens = r1.rowCount || 0;
      deleted.scheduledMessages = r2.rowCount || 0;
    }

    if (action === 'safe_cache' || action === 'old_logs') {
      const r1 = await client.query("DELETE FROM security_notifications WHERE is_read = TRUE AND created_at < NOW() - INTERVAL '14 days'");
      const r2 = await client.query("DELETE FROM login_events WHERE created_at < NOW() - INTERVAL '30 days'");
      deleted.readNotifications = r1.rowCount || 0;
      deleted.loginEvents = r2.rowCount || 0;
      if (action === 'old_logs') {
        const r3 = await client.query("DELETE FROM audit_logs WHERE created_at < NOW() - INTERVAL '60 days'");
        deleted.auditLogs = r3.rowCount || 0;
      }
    }

    if (action === 'deleted_messages') {
      const r = await client.query('DELETE FROM messages WHERE is_deleted = TRUE');
      deleted.softDeletedMessages = r.rowCount || 0;
    }

    if (action === 'old_messages_90d') {
      const r = await client.query("DELETE FROM messages WHERE created_at < NOW() - INTERVAL '90 days'");
      deleted.messages90d = r.rowCount || 0;
    }

    if (action === 'old_messages_30d') {
      const r = await client.query("DELETE FROM messages WHERE created_at < NOW() - INTERVAL '30 days'");
      deleted.messages30d = r.rowCount || 0;
    }

    const totalDeleted = Object.values(deleted).reduce((sum, n) => sum + Number(n || 0), 0);

    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, details, ip_approx)
       VALUES ($1, 'admin', 'admin_db_cleanup', 'database', $2, $3)`,
      [req.user.id, JSON.stringify({ action, deleted, totalDeleted }), getApproxIp(req)]
    );

    await client.query('COMMIT');
    return res.status(200).json({
      ok: true,
      action,
      deleted,
      totalDeleted,
      message: `Cleaned ${totalDeleted} record(s) safely.`
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});


adminRouter.post('/backup-pendrive', async (req, res, next) => {
  const driveRoot = '/host_media/clickmeuqt';
  const targetDir = path.join(driveRoot, 'dont touch this');

  try {
    if (!fs.existsSync('/host_media')) {
      return res.status(500).json({
        error: 'Host media folder (/run/media/aditya) is not mounted into backend. Please recreate backend with updated compose.yaml.'
      });
    }
    if (!fs.existsSync(driveRoot)) {
      return res.status(400).json({
        error: "Pendrive 'clickmeuqt' is not mounted at /run/media/aditya/clickmeuqt. Please plug it in and try again."
      });
    }
    if (!fs.existsSync('/host_project')) {
      return res.status(500).json({ error: 'Project directory is not mounted into backend.' });
    }

    fs.mkdirSync(targetDir, { recursive: true });

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `sys-snapshot-${stamp}.tar.gz`;
    const destPath = path.join(targetDir, fileName);
    const dumpPath = `/tmp/nexus_db_${Date.now()}.sql`;
    const tmpTarPath = `/tmp/${fileName}`;

    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return res.status(500).json({ error: 'DATABASE_URL is not configured.' });
    }

    let step = 'pg_dump';
    try {
      await execFile('pg_dump', [dbUrl, '-f', dumpPath], { timeout: 60_000 });
      step = 'tar';
      await execFile(
        'tar',
        [
          '--exclude=node_modules',
          '--exclude=.git',
          '--exclude=dist',
          '--exclude=.cache',
          '-czf',
          tmpTarPath,
          '-C',
          '/host_project',
          '.',
          '-C',
          '/tmp',
          path.basename(dumpPath)
        ],
        { timeout: 120_000 }
      );
      step = 'copy_to_pendrive';
      fs.copyFileSync(tmpTarPath, destPath);
    } finally {
      fs.rmSync(dumpPath, { force: true });
      fs.rmSync(tmpTarPath, { force: true });
    }

    const stat = fs.statSync(destPath);
    try {
      await pool.query(
        `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, ip_approx, metadata)
         VALUES ($1, 'admin', 'admin_pendrive_backup', 'system', $2, $3)`,
        [req.user.id, getApproxIp(req), JSON.stringify({ fileName, sizeBytes: stat.size })]
      );
    } catch {
      // Non-fatal if audit_logs insert fails
    }

    return res.status(200).json({
      ok: true,
      fileName,
      path: `clickmeuqt/dont touch this/${fileName}`,
      sizeBytes: stat.size,
      message: `Full backup saved to clickmeuqt/dont touch this/${fileName}`
    });
  } catch (err) {
    const detail = (err?.stderr || err?.message || String(err)).toString().trim();
    return res.status(500).json({ error: `Pendrive backup failed: ${detail}` });
  }
});


adminRouter.post('/broadcast-update', async (req, res) => {
  const message = String(req.body?.message || 'A new Nexus update is available! Reload to apply or download the latest APK.').trim().slice(0, 400);
  const apkUrl = String(req.body?.apkUrl || 'https://github.com/aditya3747484-creator/Nexus/actions/workflows/build-apk.yml').trim().slice(0, 500);
  const forceReload = Boolean(req.body?.forceReload);
  const payload = {
    id: Date.now(),
    message,
    apkUrl,
    forceReload,
    createdAt: new Date().toISOString()
  };
  req.app.set('latestAppUpdate', payload);
  try {
    req.app.get('io')?.emit('system:app_update', payload);
  } catch {
    // Ignore socket emit error
  }
  return res.status(200).json({ ok: true, update: payload });
});

let announcementsReady = false;
async function ensureAnnouncementsTable() {
  if (announcementsReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id BIGSERIAL PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      body TEXT NOT NULL,
      priority VARCHAR(24) NOT NULL DEFAULT 'normal',
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
      created_by UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_announcements_pinned_created
      ON announcements (is_pinned DESC, created_at DESC);
  `);
  announcementsReady = true;
}

adminRouter.get('/announcements', async (_req, res, next) => {
  try {
    await ensureAnnouncementsTable();
    const { rows } = await pool.query(
      `SELECT a.id, a.title, a.body, a.priority, a.is_pinned AS "isPinned",
              a.created_at AS "createdAt", a.updated_at AS "updatedAt",
              u.display_name AS "authorName", u.username AS "authorUsername"
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       ORDER BY a.is_pinned DESC, a.created_at DESC
       LIMIT 50`
    );
    return res.status(200).json({ announcements: rows });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/announcements', async (req, res, next) => {
  try {
    await ensureAnnouncementsTable();
    const title = String(req.body?.title || '').trim().slice(0, 160);
    const body = String(req.body?.body || '').trim().slice(0, 4000);
    const rawPriority = String(req.body?.priority || 'normal').trim().toLowerCase();
    const priority = ['normal', 'important', 'urgent'].includes(rawPriority) ? rawPriority : 'normal';
    const isPinned = Boolean(req.body?.isPinned);
    if (!title || !body) {
      return res.status(400).json({ error: 'Announcement title and message are required.' });
    }
    const { rows } = await pool.query(
      `INSERT INTO announcements (title, body, priority, is_pinned, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, title, body, priority, is_pinned AS "isPinned",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [title, body, priority, isPinned, req.user?.id || null]
    );
    const announcement = {
      ...rows[0],
      authorName: req.user?.displayName || req.user?.username || 'Admin',
      authorUsername: req.user?.username || 'admin'
    };
    try {
      req.app.get('io')?.emit('system:announcement_created', { announcement });
    } catch {
      // Ignore socket emit error
    }
    return res.status(201).json({ announcement });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/announcements/:id', async (req, res, next) => {
  try {
    await ensureAnnouncementsTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid announcement id.' });
    }
    const existingRes = await pool.query(
      `SELECT id, title, body, priority, is_pinned FROM announcements WHERE id = $1`,
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }
    const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 160) : existing.title;
    const body = req.body?.body !== undefined ? String(req.body.body).trim().slice(0, 4000) : existing.body;
    const rawPriority = req.body?.priority !== undefined ? String(req.body.priority).trim().toLowerCase() : existing.priority;
    const priority = ['normal', 'important', 'urgent'].includes(rawPriority) ? rawPriority : existing.priority;
    const isPinned = req.body?.isPinned !== undefined ? Boolean(req.body.isPinned) : existing.is_pinned;
    if (!title || !body) {
      return res.status(400).json({ error: 'Announcement title and message cannot be empty.' });
    }
    const { rows } = await pool.query(
      `UPDATE announcements
       SET title = $1, body = $2, priority = $3, is_pinned = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, title, body, priority, is_pinned AS "isPinned",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [title, body, priority, isPinned, id]
    );
    const announcement = {
      ...rows[0],
      authorName: req.user?.displayName || req.user?.username || 'Admin',
      authorUsername: req.user?.username || 'admin'
    };
    try {
      req.app.get('io')?.emit('system:announcement_updated', { announcement });
    } catch {
      // Ignore socket emit error
    }
    return res.status(200).json({ announcement });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/announcements/:id', async (req, res, next) => {
  try {
    await ensureAnnouncementsTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid announcement id.' });
    }
    const { rowCount } = await pool.query(`DELETE FROM announcements WHERE id = $1`, [id]);
    if (!rowCount) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }
    try {
      req.app.get('io')?.emit('system:announcement_deleted', { id });
    } catch {
      // Ignore socket emit error
    }
    return res.status(200).json({ ok: true, id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/nextcloud/config', async (_req, res, next) => {
  try {
    await ensureNextcloudSchema();
    const { rows } = await pool.query(
      `SELECT server_url AS "serverUrl", username, base_folder AS "baseFolder"
       FROM nextcloud_config WHERE id = 1`
    );
    const cfg = rows[0] || null;
    return res.status(200).json({
      configured: Boolean(cfg?.serverUrl && cfg?.username),
      serverUrl: cfg?.serverUrl || '',
      username: cfg?.username || '',
      baseFolder: cfg?.baseFolder || '/'
    });
  } catch (err) {
    return next(err);
  }
});

function normalizeNcServerUrl(raw = '') {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

async function verifyNextcloudConnection(serverUrl, username, appPassword, baseFolder = '/') {
  const token = Buffer.from(`${username}:${appPassword}`).toString('base64');
  const cleanFolder = String(baseFolder || '/').replace(/^\/+|\/+$/g, '');
  const encodedFolder = cleanFolder
    ? cleanFolder.split('/').filter(Boolean).map((s) => encodeURIComponent(s)).join('/') + '/'
    : '';
  const testUrl = `${serverUrl}/remote.php/dav/files/${encodeURIComponent(username)}/${encodedFolder}`;

  let testResp;
  try {
    testResp = await fetch(testUrl, {
      method: 'PROPFIND',
      headers: { Authorization: `Basic ${token}`, Depth: '0' },
      signal: AbortSignal.timeout(9000)
    });
  } catch (err) {
    const code = err?.cause?.code || err?.code || '';
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return { ok: false, error: `Nextcloud timed out at ${serverUrl}. Verify the server is running and reachable from the Nexus backend container.` };
    }
    if (code === 'ECONNREFUSED') {
      return { ok: false, error: `Connection refused at ${serverUrl}. If Nextcloud only listens on 127.0.0.1:8080, bind it to 0.0.0.0:8080 or use your Tailscale/LAN URL.` };
    }
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      return { ok: false, error: `Host not found for ${serverUrl}. Check the Server URL.` };
    }
    return { ok: false, error: `Cannot reach Nextcloud (${err?.message || code || 'network error'}).` };
  }

  if (testResp.status === 401 || testResp.status === 403) {
    return { ok: false, error: `Nextcloud authentication failed (${testResp.status}). Check your Nextcloud username and App Password.` };
  }
  if (testResp.status === 400) {
    return { ok: false, error: `Nextcloud rejected the request (400). If using host.containers.internal or a custom host, add it to Nextcloud's trusted_domains in config.php.` };
  }
  if (testResp.status === 404) {
    return { ok: false, error: `Nextcloud path not found (404) at ${testUrl}. Check the Server URL, username, or base folder.` };
  }
  if (!testResp.ok && testResp.status !== 207) {
    return { ok: false, error: `Nextcloud returned HTTP ${testResp.status}. Check URL, username, and App Password.` };
  }
  return { ok: true, testedUrl: testUrl };
}

adminRouter.post('/nextcloud/test', async (req, res, next) => {
  try {
    await ensureNextcloudSchema();
    const serverUrl = normalizeNcServerUrl(req.body?.serverUrl || '');
    const username = String(req.body?.username || '').trim();
    const rawPassword = String(req.body?.appPassword || '').trim();
    const baseFolder = String(req.body?.baseFolder || '/').trim() || '/';
    if (!serverUrl || !username) {
      return res.status(400).json({ error: 'Nextcloud Server URL and username are required.' });
    }
    const existing = await pool.query(`SELECT app_password FROM nextcloud_config WHERE id = 1`);
    const appPassword = rawPassword || existing.rows[0]?.app_password || '';
    if (!appPassword) {
      return res.status(400).json({ error: 'Nextcloud App Password is required.' });
    }
    const check = await verifyNextcloudConnection(serverUrl, username, appPassword, baseFolder);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }
    return res.status(200).json({ ok: true, message: 'Nextcloud WebDAV connection succeeded!' });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/nextcloud/config', async (req, res, next) => {
  try {
    await ensureNextcloudSchema();
    const serverUrl = normalizeNcServerUrl(req.body?.serverUrl || '');
    const username = String(req.body?.username || '').trim();
    const rawPassword = String(req.body?.appPassword || '').trim();
    const baseFolder = String(req.body?.baseFolder || '/').trim() || '/';
    if (!serverUrl || !username) {
      return res.status(400).json({ error: 'Nextcloud Server URL and username are required.' });
    }
    const existing = await pool.query(`SELECT app_password FROM nextcloud_config WHERE id = 1`);
    const appPassword = rawPassword || existing.rows[0]?.app_password || '';
    if (!appPassword) {
      return res.status(400).json({ error: 'Nextcloud App Password is required.' });
    }

    const check = await verifyNextcloudConnection(serverUrl, username, appPassword, baseFolder);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    await pool.query(
      `INSERT INTO nextcloud_config (id, server_url, username, app_password, base_folder, updated_by, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, NOW())
       ON CONFLICT (id) DO UPDATE SET
         server_url = EXCLUDED.server_url,
         username = EXCLUDED.username,
         app_password = EXCLUDED.app_password,
         base_folder = EXCLUDED.base_folder,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [serverUrl, username, appPassword, baseFolder, req.user?.id || null]
    );
    return res.status(200).json({ ok: true, serverUrl, username, baseFolder });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/users/:id/nextcloud-access', async (req, res, next) => {
  try {
    await ensureNextcloudSchema();
    const userId = String(req.params.id || '').trim();
    const allowed = Boolean(req.body?.allowed);
    const applyToPartner = req.body?.applyToPartner !== false;

    const { rows } = await pool.query(
      `SELECT id, partner_id FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    const target = rows[0];
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const idsToUpdate = [target.id];
    if (applyToPartner && target.partner_id) {
      idsToUpdate.push(target.partner_id);
    }

    await pool.query(
      `UPDATE users SET nextcloud_allowed = $1 WHERE id = ANY($2::uuid[])`,
      [allowed, idsToUpdate]
    );

    return res.status(200).json({ ok: true, allowed, updatedUserIds: idsToUpdate });
  } catch (err) {
    return next(err);
  }
});

// Phase 2: Admin Diagnosis Mode, Weekly Health Check Reports & OpenMetrics/Prometheus Endpoint
adminRouter.get('/diagnostics', async (req, res, next) => {
  try {
    const diagnostics = await runServerDiagnostics(req.app.get('io'));
    return res.status(200).json({ diagnostics });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/diagnostics/weekly-reports', async (req, res, next) => {
  try {
    await ensureDiagnosticsSchema();
    const { rows } = await pool.query(
      `SELECT id, period_days, health_score, status, summary_json, report_markdown, created_at
       FROM server_health_reports
       ORDER BY created_at DESC
       LIMIT 12`
    );
    const live = await runServerDiagnostics(req.app.get('io'));
    const liveMarkdown = buildWeeklyReportMarkdown(live);
    return res.status(200).json({ reports: rows, liveMarkdown, live });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/diagnostics/weekly-reports/generate', async (req, res, next) => {
  try {
    const result = await generateAndSaveWeeklyReport(req.app.get('io'));
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/diagnostics/run-script', async (req, res, next) => {
  try {
    const scriptId = String(req.body?.scriptId || 'full_audit').trim();
    const secondaryUrl = String(req.body?.secondaryUrl || '').trim();
    const result = await runDiagnosticScript(scriptId, { io: req.app.get('io'), secondaryUrl });
    return res.status(200).json({ result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/security/status', (_req, res) => {
  return res.status(200).json({ security: getSecuritySummary() });
});

adminRouter.get('/cleaner/scan', async (_req, res, next) => {
  try {
    const scan = await scanServerCache();
    return res.status(200).json({ scan, security: getSecuritySummary() });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/cleaner/run', async (_req, res, next) => {
  try {
    const summary = await runServerCleanup({ source: 'manual' });
    const scan = await scanServerCache();
    return res.status(200).json({ summary, scan, security: getSecuritySummary() });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/diagnostics/errors', async (_req, res, next) => {
  try {
    await ensureDiagnosticsSchema();
    await pool.query('DELETE FROM server_error_logs');
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/metrics', async (req, res, next) => {
  try {
    const d = await runServerDiagnostics(req.app.get('io'));
    const lines = [
      '# HELP nexus_health_score Overall Nexus server health score (0-100)',
      '# TYPE nexus_health_score gauge',
      `nexus_health_score ${d.score}`,
      '# HELP nexus_memory_used_percent System RAM usage percentage',
      '# TYPE nexus_memory_used_percent gauge',
      `nexus_memory_used_percent ${d.host.memory.usedPct}`,
      '# HELP nexus_process_rss_bytes Node.js backend RSS memory in bytes',
      '# TYPE nexus_process_rss_bytes gauge',
      `nexus_process_rss_bytes ${d.host.memory.processRssMb * 1024 * 1024}`,
      '# HELP nexus_db_latency_ms PostgreSQL health query latency in ms',
      '# TYPE nexus_db_latency_ms gauge',
      `nexus_db_latency_ms ${d.database.latencyMs}`,
      '# HELP nexus_db_size_bytes PostgreSQL database size in bytes',
      '# TYPE nexus_db_size_bytes gauge',
      `nexus_db_size_bytes ${Math.round(d.database.sizeMb * 1024 * 1024)}`,
      '# HELP nexus_errors_24h Backend errors recorded in the last 24 hours',
      '# TYPE nexus_errors_24h gauge',
      `nexus_errors_24h ${d.errors.last24h.error_count}`,
      '# HELP nexus_socket_clients Connected Socket.IO clients',
      '# TYPE nexus_socket_clients gauge',
      `nexus_socket_clients ${d.realtime.socketClients}`
    ];
    for (const m of d.storage) {
      const safeMount = m.mount.replace(/"/g, '\"');
      lines.push(`nexus_disk_used_percent{mount="${safeMount}"} ${m.usedPct}`);
    }
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    return res.status(200).send(lines.join('\n') + '\n');
  } catch (err) {
    return next(err);
  }
});


// Per-user NexEco access toggle (stored in users.preferences JSONB — defaults OFF for users while developing)
adminRouter.patch('/users/:id/nexeco-access', async (req, res, next) => {
  try {
    const userId = String(req.params.id || '').trim();
    const allowed = Boolean(req.body?.allowed);
    const { rows } = await pool.query(
      `UPDATE users
       SET preferences = jsonb_set(COALESCE(preferences, '{}'::jsonb), '{nexecoAllowed}', to_jsonb($1::boolean), TRUE)
       WHERE id = $2 AND role = 'user'
       RETURNING id, username, display_name, COALESCE((preferences->>'nexecoAllowed')::boolean, FALSE) AS "nexecoAllowed"`,
      [allowed, userId]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${userId}`).emit('nexeco:access_updated', { nexecoAllowed: Boolean(rows[0].nexecoAllowed) });
    }
    return res.status(200).json({ ok: true, user: rows[0] });
  } catch (err) {
    return next(err);
  }
});

// Per-user Activity Tab access toggle + Admin Live Activity Monitor
adminRouter.patch('/users/:id/activity-access', async (req, res, next) => {
  try {
    await ensureActivitySchema();
    const userId = String(req.params.id || '').trim();
    const allowed = Boolean(req.body?.allowed);
    const { rows } = await pool.query(
      `UPDATE users SET activity_allowed = $1 WHERE id = $2 AND role = 'user'
       RETURNING id, username, display_name, activity_allowed AS "activityAllowed"`,
      [allowed, userId]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${userId}`).emit('activity:access_updated', { activityAllowed: Boolean(rows[0].activityAllowed) });
    }
    return res.status(200).json({ ok: true, user: rows[0] });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/activity', async (_req, res, next) => {
  try {
    await ensureActivitySchema();
    const [{ rows: users }, { rows: logs }] = await Promise.all([
      pool.query(
        `SELECT id, username, display_name, avatar_url, last_seen_at, COALESCE(activity_allowed, FALSE) AS "activityAllowed"
         FROM users WHERE role = 'user' ORDER BY created_at ASC`
      ),
      pool.query(
        `SELECT l.id, l.user_id, u.username, u.display_name, l.tab, l.detail, l.disguised, l.created_at
         FROM user_activity_logs l
         JOIN users u ON u.id = l.user_id
         ORDER BY l.created_at DESC
         LIMIT 50`
      )
    ]);

    const liveUsers = users.map((u) => ({
      ...u,
      isOnline: isUserConnected(u.id),
      live: getLiveActivityForUser(u.id)
    }));

    return res.status(200).json({ users: liveUsers, logs });
  } catch (err) {
    return next(err);
  }
});
