import http from 'node:http';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { sessionMiddleware, hydrateSessionUser, verifySessionToken } from './middleware/session.js';
import { csrfProtection } from './middleware/csrf.js';
import { healthRouter, isServerShutDown } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { messagesRouter, processDueScheduledMessages, purgeExpiredMessages } from './routes/messages.js';
import { statusRouter } from './routes/status.js';
import { spaceRouter } from './routes/space.js';
import { reelsRouter } from './routes/reels.js';
import { musicRouter } from './routes/music.js';
import { nextuneRouter } from './routes/nextune.js';
import { nextubeRouter } from './routes/nextube.js';
import { gamesRouter } from './routes/games.js';
import { jellyfinRouter } from './routes/jellyfin.js';
import { nextcloudRouter } from './routes/nextcloud.js';
import { adminChatRouter } from './routes/adminChat.js';
import { soundboardRouter } from './routes/soundboard.js';
import { nexecoRouter } from './routes/nexeco.js';
import { nexprojectsRouter } from './routes/nexprojects.js';
import { nexprojectsPlanningRouter } from './routes/nexprojectsPlanning.js';
import { nexprojectsIntegrationsRouter } from './routes/nexprojectsIntegrations.js';
import { cloudFilesRouter, b2AdminRouter } from './routes/cloudFiles.js';
import { securityRouter } from './routes/security.js';
import { accountRouter } from './routes/account.js';
import { syncRouter } from './routes/sync.js';
import { callsRouter } from './routes/calls.js';
import { buzzerRouter } from './routes/buzzer.js';
import { activityRouter } from './routes/activity.js';
import { secondaryAdminRouter, secondaryPeerRouter, startSecondaryKeepAliveWorker } from './routes/secondarySync.js';
import { registerPresenceHandlers } from './realtime/presence.js';
import { startRelaySyncWorker } from './services/relaySync.js';
import { recordServerError, ensureWeeklyReportSchedule } from './services/diagnostics.js';
import { extraSecurityHeaders, suspiciousPathBlocker, createRateLimiter } from './middleware/securityHardening.js';
import { startAutoCleanerSchedule } from './services/cleaner.js';
import { guardianRouter } from './routes/guardian.js';
import { startGuardianWorkers } from './services/guardian.js';

const app = express();
const server = http.createServer(app);

app.set('trust proxy', env.trustProxy);
app.disable('x-powered-by');
app.use(extraSecurityHeaders);
app.use(suspiciousPathBlocker);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'", 'ws:', 'wss:', 'https://*.workers.dev', 'https://*.onrender.com', 'https://*.ts.net', 'https://*.ts.net:*'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
        frameSrc: ["'self'", 'https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://www.instagram.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'", 'https://www.youtube.com', 'https://s.ytimg.com', 'https://www.instagram.com']
      }
    }
  })
);

const ALLOWED_ORIGINS = new Set([
  env.appOrigin,
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'https://nexus-aditya.pages.dev',
  'https://fedora.tailb01a30.ts.net:8443',
  'https://fedora.tailb01a30.ts.net'
].filter(Boolean));

function corsOriginCheck(origin, callback) {
  if (
    !origin ||
    ALLOWED_ORIGINS.has(origin) ||
    origin.endsWith('.nexus-aditya.pages.dev') ||
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|100\.\d+\.\d+\.\d+)(:\d+)?$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.tail[a-z0-9]+\.ts\.net(:\d+)?$/i.test(origin)
  ) {
    return callback(null, true);
  }
  return callback(new Error('Not allowed by CORS'));
}

app.use(
  cors({
    origin: corsOriginCheck,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
  })
);

app.use('/api/auth', createRateLimiter({ name: 'auth', windowMs: 15 * 60_000, max: 150, skip: (r) => r.path === '/me' }));
app.use('/api/admin', createRateLimiter({ name: 'admin', windowMs: 60_000, max: 140 }));
app.use('/api', createRateLimiter({ name: 'api', windowMs: 60_000, max: 450, skip: (r) => r.path === '/health' }));

app.use('/api/messages', express.json({ limit: '25mb' }));
app.use('/api/status', express.json({ limit: '5mb' }));
app.use('/api/space', express.json({ limit: '5mb' }));
app.use('/api/music', express.json({ limit: '25mb' }));
app.use('/api/nextcloud', express.json({ limit: '25mb' }));
app.use('/api/soundboard', express.json({ limit: '8mb' }));
app.use('/api/secondary', express.json({ limit: '25mb' }));
app.use('/api/nexeco', express.json({ limit: '15mb' }));
app.use('/api/nexprojects', express.json({ limit: '5mb' }));
app.use('/api/cloud-files', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '512kb' }));
app.use(sessionMiddleware);
app.use(hydrateSessionUser);
app.use(csrfProtection);

const io = new SocketIOServer(server, {
  pingInterval: 25000,
  pingTimeout: 45000,
  cors: {
    origin: corsOriginCheck,
    credentials: true
  }
});

app.set('io', io);

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    if (res.statusCode >= 500 && !res.locals.intentionalShutdown && !req.originalUrl?.includes('/admin/diagnostics')) {
      recordServerError({
        level: 'error',
        source: 'http_5xx',
        method: req.method,
        route: req.originalUrl,
        statusCode: res.statusCode,
        message: `HTTP ${res.statusCode} on ${req.method} ${req.originalUrl}`,
        durationMs
      });
    } else if (durationMs > 2500 && !req.originalUrl?.includes('/admin/diagnostics')) {
      recordServerError({
        level: 'warn',
        source: 'slow_request',
        method: req.method,
        route: req.originalUrl,
        statusCode: res.statusCode,
        message: `Slow request (${durationMs} ms) on ${req.method} ${req.originalUrl}`,
        durationMs
      });
    }
  });
  next();
});

app.use('/api', healthRouter);
app.use('/api', (req, res, next) => {
  if (!isServerShutDown()) return next();
  const p = req.path || '';
  if (
    p === '/health' ||
    p === '/restart-server' ||
    p === '/shutdown-server' ||
    p.startsWith('/auth/') ||
    p.startsWith('/admin') ||
    p.startsWith('/secondary')
  ) {
    return next();
  }
  res.locals.intentionalShutdown = true;
  return res.status(503).json({ error: 'Nexus server is currently shut down.' });
});
app.use('/api/auth', authRouter);
app.use('/api/admin/guardian', guardianRouter);
app.use('/api/admin', adminRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/security', securityRouter);
app.use('/api/account', accountRouter);
app.use('/api/status', statusRouter);
app.use('/api/space', spaceRouter);
app.use('/api/reels', reelsRouter);
app.use('/api/music', musicRouter);
app.use('/api/nextune', nextuneRouter);
app.use('/api/nextube', nextubeRouter);
app.use('/api/sync', syncRouter);
app.use('/api/calls', callsRouter);
app.use('/api/buzzer', buzzerRouter);
app.use('/api/activity', activityRouter);
app.use('/api/games', gamesRouter);
app.use('/api/jellyfin', jellyfinRouter);
app.use('/api/nextcloud', nextcloudRouter);
app.use('/api/admin-chat', adminChatRouter);
app.use('/api/soundboard', soundboardRouter);
app.use('/api/admin/secondary', secondaryAdminRouter);
app.use('/api/secondary', secondaryPeerRouter);
app.use('/api/nexeco', nexecoRouter);
app.use('/api/nexprojects', nexprojectsRouter);
app.use('/api/nexprojects', nexprojectsPlanningRouter);
app.use('/api/nexprojects', nexprojectsIntegrationsRouter);
app.use('/api/cloud-files', cloudFilesRouter);
app.use('/api/admin/b2', b2AdminRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, _next) => {
  console.error('Unhandled error:', err.message);
  recordServerError({
    level: 'error',
    source: 'express',
    method: req?.method || null,
    route: req?.originalUrl || null,
    statusCode: 500,
    message: err?.message || 'Internal server error',
    stack: err?.stack || null
  });
  res.status(500).json({ error: 'Internal server error' });
});

// Share Express session with Socket.IO handshake
io.engine.use(sessionMiddleware);

io.use(async (socket, next) => {
  if (isServerShutDown()) {
    return next(new Error('Server is shut down'));
  }
  let userId = socket.request.session?.userId || null;
  let sid = userId ? socket.request.sessionID : null;
  let tokenInfo = null;
  if (!sid) {
    const token = socket.handshake.auth?.token || '';
    tokenInfo = verifySessionToken(token);
    if (tokenInfo?.sid) sid = tokenInfo.sid;
  }
  if (!sid) {
    return next(new Error('Unauthorized'));
  }
  try {
    const { rows } = await pool.query(
      userId
        ? `SELECT u.id, u.username, u.role, u.is_active, s.is_revoked
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.sid = $1 AND s.user_id = $2 AND s.expire > NOW()`
        : `SELECT u.id, u.username, u.role, u.is_active, s.is_revoked
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.sid = $1 AND s.expire > NOW()`,
      userId ? [sid, userId] : [sid]
    );
    let record = rows[0];
    if (!record && tokenInfo?.isV2 && tokenInfo?.userId) {
      const uRes = await pool.query(
        `SELECT id, username, role, is_active FROM users WHERE id = $1 LIMIT 1`,
        [tokenInfo.userId]
      );
      if (uRes.rows[0]?.is_active) {
        record = { ...uRes.rows[0], is_revoked: false };
      }
    }
    if (!record || record.is_revoked || !record.is_active) {
      return next(new Error('Unauthorized'));
    }
    socket.user = { id: record.id, username: record.username, role: record.role };
    return next();
  } catch (err) {
    return next(err);
  }
});

io.on('connection', (socket) => {
  socket.join(`user:${socket.user.id}`);
  if (socket.user.role === 'admin') socket.join('admins');
  registerPresenceHandlers(io, socket);
  socket.emit('system:status', { phase: 7, authenticated: true, userId: socket.user.id });
});

const stopRelaySync = startRelaySyncWorker(io);

const scheduledTimer = setInterval(() => {
  processDueScheduledMessages(io);
}, 10000);

const disappearingTimer = setInterval(() => {
  purgeExpiredMessages(io);
}, 15000);

setTimeout(() => ensureWeeklyReportSchedule(io), 15000);
const weeklyReportTimer = setInterval(() => {
  ensureWeeklyReportSchedule(io);
}, 24 * 60 * 60 * 1000);

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : null;
  recordServerError({ level: 'error', source: 'unhandledRejection', message: msg, stack });
});
process.on('uncaughtExceptionMonitor', (err) => {
  recordServerError({ level: 'error', source: 'uncaughtException', message: err?.message || String(err), stack: err?.stack || null });
});

startSecondaryKeepAliveWorker();

server.listen(env.port, '0.0.0.0', () => {
  console.log(`Nexus Chat backend listening on port ${env.port} (${env.nodeEnv})`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  clearInterval(scheduledTimer);
  clearInterval(disappearingTimer);
  clearInterval(weeklyReportTimer);
  io.close();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
