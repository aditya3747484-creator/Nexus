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
export async function hydrateSessionUser(req, res, next) {
  if (!req.session?.userId) {
    return next();
  }

  try {
    await ensureActivitySchema();
    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.email, u.display_name, u.avatar_url, u.role, u.is_active, COALESCE(u.activity_allowed, FALSE) AS activity_allowed, COALESCE(u.preferences, '{}'::jsonb) AS preferences,
         s.is_revoked
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.sid = $1 AND s.user_id = $2 AND s.expire > NOW()`,
      [req.sessionID, req.session.userId]
    );

    const record = rows[0];
    if (!record || record.is_revoked || !record.is_active) {
      req.session.destroy(() => {});
      res.clearCookie(env.sessionCookieName);
      return next();
    }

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
      .query('UPDATE sessions SET last_active_at = NOW() WHERE sid = $1', [req.sessionID])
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
