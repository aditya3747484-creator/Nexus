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

export function createSessionToken(sid) {
  if (!sid) return null;
  const sig = crypto.createHmac('sha256', env.sessionSecret).update(String(sid)).digest('base64url');
  return `${sid}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const sid = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sid || !sig) return null;
  const expected = crypto.createHmac('sha256', env.sessionSecret).update(sid).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return sid;
}

export async function hydrateSessionUser(req, res, next) {
  let sid = req.session?.userId ? req.sessionID : null;
  let userId = req.session?.userId || null;
  let viaBearer = false;

  if (!sid) {
    const authHeader = req.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedSid = verifySessionToken(bearer || (typeof req.query?.st === 'string' ? req.query.st : ''));
    if (verifiedSid) {
      sid = verifiedSid;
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

    const record = rows[0];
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
