import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
import { Router } from 'express';
import { pool, checkDatabaseHealth } from '../db/pool.js';
import { requireAdmin } from '../middleware/session.js';
import { generateRecoveryCode, hashPassword, hashToken } from '../utils/crypto.js';
import { getApproxIp } from '../utils/ua.js';

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/users', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.email, u.display_name, u.role, u.is_active, u.last_seen_at, u.created_at,
         COUNT(s.sid) FILTER (WHERE s.expire > NOW() AND s.is_revoked = FALSE)::int AS active_device_count
       FROM users u
       LEFT JOIN sessions s ON s.user_id = u.id
       GROUP BY u.id
       ORDER BY u.role ASC, u.created_at ASC`
    );
    return res.status(200).json({ users: rows });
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
      isCurrent: s.sid === req.sessionID,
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
  if (targetSid === req.sessionID) {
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

  if (!username || !displayName || password.length < 10) {
    return res.status(400).json({
      error: 'Username, displayName, and a password of at least 10 characters are required.'
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: countRows } = await client.query(
      "SELECT COUNT(*)::int AS count FROM users WHERE role = 'user'"
    );
    if (countRows[0].count >= 2) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Nexus Chat is strictly limited to two messaging user accounts.'
      });
    }

    const passwordHash = await hashPassword(password);
    const { rows } = await client.query(
      `INSERT INTO users (username, email, display_name, password_hash, role)
       VALUES ($1, $2, $3, $4, 'user')
       RETURNING id, username, email, display_name, role, is_active, created_at`,
      [username, email, displayName, passwordHash]
    );
    const createdUser = rows[0];

    await client.query('INSERT INTO user_settings (user_id) VALUES ($1)', [createdUser.id]);
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details, ip_approx)
       VALUES ($1, 'admin', 'user_created', 'user', $2, $3, $4)`,
      [req.user.id, createdUser.id, JSON.stringify({ username: createdUser.username }), getApproxIp(req)]
    );

    await client.query('COMMIT');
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
