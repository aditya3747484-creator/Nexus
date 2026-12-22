import crypto from 'node:crypto';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { pool } from '../db/pool.js';
import { ensureActivitySchema } from '../routes/activity.js';
import { env } from '../config/env.js';

const PgSession = connectPgSimple(session);

export const sessionMiddleware = session({
  store: new PgSession({
    pool,
    tableName: 'sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 60 * 15 // Prune expired sessions every 15 minutes
  }),
  name: env.sessionCookieName,
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: env.sessionTtlDays * 24 * 60 * 60 * 1000
  }
});

/**
 * Verifies that the session is authenticated, not revoked, and belongs to an active user.
 */

export function createSessionToken(sid, userId = null) {
  if (!sid) return null;
  if (userId) {
    const exp = Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000;
    const payload = Buffer.from(JSON.stringify({ sid: String(sid), uid: String(userId), exp }), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', env.sessionSecret).update(`v2.${payload}`).digest('base64url');
    return `v2.${payload}.${sig}`;
  }
  const sig = crypto.createHmac('sha256', env.sessionSecret).update(String(sid)).digest('base64url');
  return `${sid}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  if (token.startsWith('v2.')) {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, payload, sig] = parts;
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', env.sessionSecret).update(`v2.${payload}`).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!parsed?.sid || !parsed?.uid || !parsed?.exp || Date.now() > Number(parsed.exp)) return null;
      return { sid: String(parsed.sid), userId: String(parsed.uid), exp: Number(parsed.exp), isV2: true };
    } catch {
      return null;
    }
  }
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const sid = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sid || !sig) return null;
  const expected = crypto.createHmac('sha256', env.sessionSecret).update(sid).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { sid, userId: null, isV2: false };
}

export async function hydrateSessionUser(req, res, next) {
  let sid = req.session?.userId ? req.sessionID : null;
  let userId = req.session?.userId || null;
  let viaBearer = false;

  let tokenInfo = null;
  if (!sid) {
    const authHeader = req.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    tokenInfo = verifySessionToken(bearer || (typeof req.query?.st === 'string' ? req.query.st : ''));
    if (tokenInfo?.sid) {
      sid = tokenInfo.sid;
      viaBearer = true;
    }
  }

  if (!sid) {
    return next();
  }

  try {
    await ensureActivitySchema();
    const { rows } = await pool.query(
      userId
        ? `SELECT
             u.id, u.username, u.email, u.display_name, u.avatar_url, u.role, u.is_active, COALESCE(u.activity_allowed, FALSE) AS activity_allowed, COALESCE(u.preferences, '{}'::jsonb) AS preferences,
             s.is_revoked
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.sid = $1 AND s.user_id = $2 AND s.expire > NOW()`
        : `SELECT
             u.id, u.username, u.email, u.display_name, u.avatar_url, u.role, u.is_active, COALESCE(u.activity_allowed, FALSE) AS activity_allowed, COALESCE(u.preferences, '{}'::jsonb) AS preferences,
             s.is_revoked
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.sid = $1 AND s.expire > NOW()`,
      userId ? [sid, userId] : [sid]
    );

    let record = rows[0];

    // Cross-server failover: if session row isn't in Secondary DB yet, verify signed v2 token against users table
    // SECURITY: NEVER resurrect a revoked session OR a token issued before a password change / mass revoke!
    if (!record && tokenInfo?.isV2 && tokenInfo?.userId) {
      const revokedRow = await pool.query(
        'SELECT is_revoked, expire FROM sessions WHERE sid = $1 LIMIT 1',
        [sid]
      ).catch(() => ({ rows: [] }));
      if (revokedRow.rows[0]?.is_revoked || (revokedRow.rows[0]?.expire && new Date(revokedRow.rows[0].expire).getTime() <= Date.now())) {
        if (req.session) req.session.destroy(() => {});
        res.clearCookie(env.sessionCookieName);
        return next();
      }
      const ttlMs = (env.sessionTtlDays || 30) * 24 * 60 * 60 * 1000;
      const approxIssuedAtMs = Number(tokenInfo.exp || 0) - ttlMs;
      const lastRevokeRes = await pool.query(
        `SELECT MAX(created_at) AS cutoff
         FROM audit_logs
         WHERE (actor_id = $1::uuid OR target_id = $2::text)
           AND action IN ('password_changed', 'other_sessions_revoked', 'admin_user_sessions_revoked')`,
        [tokenInfo.userId, String(tokenInfo.userId)]
      ).catch(() => ({ rows: [] }));
      const cutoffMs = lastRevokeRes.rows[0]?.cutoff ? new Date(lastRevokeRes.rows[0].cutoff).getTime() : 0;
      if (cutoffMs && approxIssuedAtMs < cutoffMs) {
        if (req.session) req.session.destroy(() => {});
        res.clearCookie(env.sessionCookieName);
        return next();
      }
      const userRes = await pool.query(
        `SELECT id, username, email, display_name, avatar_url, role, is_active,
                COALESCE(activity_allowed, FALSE) AS activity_allowed,
                COALESCE(preferences, '{}'::jsonb) AS preferences
         FROM users WHERE id = $1 LIMIT 1`,
        [tokenInfo.userId]
      );
      if (userRes.rows[0]?.is_active) {
        record = { ...userRes.rows[0], is_revoked: false };
        const expDate = new Date(tokenInfo.exp).toISOString();
        const sessJson = JSON.stringify({
          cookie: { originalMaxAge: env.sessionTtlDays * 24 * 60 * 60 * 1000, expires: expDate, httpOnly: true, path: '/' },
          userId: record.id,
          role: record.role
        });
        pool.query(
          `INSERT INTO sessions (sid, sess, expire, user_id, is_revoked, last_active_at)
           VALUES ($1, $2::jsonb, $3, $4, FALSE, NOW())
           ON CONFLICT (sid) DO NOTHING`,
          [sid, sessJson, expDate, record.id]
        ).catch(() => {});
      }
    }

    if (!record || record.is_revoked || !record.is_active) {
      if (req.session) req.session.destroy(() => {});
      res.clearCookie(env.sessionCookieName);
      return next();
    }

    req.authSid = sid;
    req.isBearerAuth = viaBearer;
    req.user = {
      id: record.id,
      username: record.username,
      email: record.email,
      displayName: record.display_name,
      avatarUrl: record.avatar_url,
      role: record.role,
      activityAllowed: Boolean(record.activity_allowed),
      nexecoAllowed: Boolean(record.role === 'admin' || record.preferences?.nexecoAllowed === true),
      preferences: record.preferences || {}
    };

    // Update last_active_at asynchronously without blocking request
    pool
      .query('UPDATE sessions SET last_active_at = NOW() WHERE sid = $1', [sid])
      .catch(() => {});

    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  return next();
}

export function requireMessagingUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'user') {
    return res.status(403).json({ error: 'Messaging account required' });
  }
  return next();
}
