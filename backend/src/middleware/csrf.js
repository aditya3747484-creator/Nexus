import crypto from 'node:crypto';
import { generateCsrfToken } from '../utils/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function ensureCsrfToken(req) {
  if (!req.session) return null;
  if (!req.session.csrfToken) {
    req.session.csrfToken = generateCsrfToken();
  }
  return req.session.csrfToken;
}

export function csrfProtection(req, res, next) {
  const hasBearer = String(req.get('authorization') || '').startsWith('Bearer ');
  if (SAFE_METHODS.has(req.method) || req.isBearerAuth || hasBearer) {
    return next();
  }

  // Public unauthenticated endpoints (login & recovery) do not yet have a session CSRF token
  if (
    req.path === '/api/auth/login' ||
    req.path === '/api/auth/recovery/reset' ||
    req.path.startsWith('/api/secondary/')
  ) {
    return next();
  }

  const expected = req.session?.csrfToken;
  const provided = req.get('x-csrf-token');

  if (!expected || !provided || expected.length !== provided.length) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }

  const valid = crypto.timingSafeEqual(
    Buffer.from(expected, 'utf8'),
    Buffer.from(provided, 'utf8')
  );

  if (!valid) {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }

  return next();
}
