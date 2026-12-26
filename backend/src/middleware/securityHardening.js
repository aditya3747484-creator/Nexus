// Zero-dependency security hardening middleware for Nexus

const stats = {
  startedAt: new Date().toISOString(),
  blockedProbes: 0,
  rateLimited: 0,
  lastBlockedAt: null,
  lastBlockedReason: null
};

const SUSPICIOUS_RE =
  /(\.\.[/\\]|%2e%2e|\/\.env\b|\/\.git\b|\/wp-admin\b|\/wp-login\.php|\/xmlrpc\.php|\/phpmyadmin\b|\/etc\/passwd|\/proc\/self)/i;

export function extraSecurityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()'
  );
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
}

export function suspiciousPathBlocker(req, res, next) {
  const target = String(req.originalUrl || req.url || '');
  if (SUSPICIOUS_RE.test(target)) {
    stats.blockedProbes += 1;
    stats.lastBlockedAt = new Date().toISOString();
    stats.lastBlockedReason = target.slice(0, 80);
    return res.status(403).json({ error: 'Forbidden.' });
  }
  return next();
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

const activeMaps = [];

export function createRateLimiter({ name = 'api', windowMs = 60_000, max = 300, skip = null } = {}) {
  const hits = new Map();
  activeMaps.push(hits);

  return function rateLimitMiddleware(req, res, next) {
    if (typeof skip === 'function' && skip(req)) return next();
    const now = Date.now();
    const key = `${name}:${getClientIp(req)}`;
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      stats.rateLimited += 1;
      stats.lastBlockedAt = new Date().toISOString();
      stats.lastBlockedReason = `rate_limit:${name}`;
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        retryAfterSec: retryAfter
      });
    }
    return next();
  };
}

// Periodically evict expired rate-limit entries so memory stays tiny
const sweepTimer = setInterval(() => {
  const now = Date.now();
  for (const m of activeMaps) {
    for (const [k, v] of m.entries()) {
      if (now >= v.resetAt) m.delete(k);
    }
  }
}, 5 * 60_000);
if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

export function getSecuritySummary() {
  let trackedKeys = 0;
  for (const m of activeMaps) trackedKeys += m.size;
  return {
    ...stats,
    trackedIps: trackedKeys,
    rateLimitingActive: true,
    probeBlockerActive: true
  };
}
