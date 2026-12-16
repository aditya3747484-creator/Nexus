import { Router } from 'express';
import { checkDatabaseHealth, pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import { getApproxIp } from '../utils/ua.js';

let serverShutDown = false;
export function isServerShutDown() {
  return serverShutDown;
}
export function setServerShutDown(flag) {
  serverShutDown = Boolean(flag);
  return serverShutDown;
}

export const healthRouter = Router();

healthRouter.options('/health', (_req, res) => {
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.sendStatus(204);
});

healthRouter.get('/health', async (_req, res) => {
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (serverShutDown) {
    return res.status(503).json({
      status: 'shutdown',
      service: 'nexus-chat-backend',
      message: 'Server is shut down.'
    });
  }
  try {
    const db = await checkDatabaseHealth();
    let secondaryRouting = null;
    try {
      const { rows } = await pool.query(
        `SELECT secondary_url, routing_mode FROM secondary_server_config WHERE id = 1 LIMIT 1`
      );
      if (rows[0]?.secondary_url) {
        secondaryRouting = {
          secondaryUrl: rows[0].secondary_url,
          routingMode: rows[0].routing_mode || 'auto'
        };
      }
    } catch {
      // Ignore if secondary_server_config is not yet initialized
    }
    res.status(200).json({
      status: 'ok',
      service: 'nexus-chat-backend',
      uptimeSeconds: Math.floor(process.uptime()),
      isSecondaryInstance: Boolean(process.env.RENDER || process.env.IS_SECONDARY_SERVER),
      secondaryRouting,
      database: db
    });
  } catch (err) {
    res.status(503).json({
      status: 'degraded',
      service: 'nexus-chat-backend',
      database: {
        connected: false,
        error: 'Database unavailable'
      }
    });
  }
});

healthRouter.post('/restart-server', requireAuth, async (req, res, next) => {
  const isAdmin = req.user?.role === 'admin';
  const isAdi = String(req.user?.username || '').toLowerCase() === 'adi';
  if (!isAdmin && !isAdi) {
    return res.status(403).json({ error: 'Only Admin or Adi can restart the server.' });
  }

  try {
    serverShutDown = false;
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, ip_approx)
       VALUES ($1, $2, 'server_restart_requested', 'system', $3)`,
      [req.user.id, req.user.role, getApproxIp(req)]
    ).catch(() => {});

    res.status(200).json({
      ok: true,
      message: 'Nexus server is restarting... It will be back online in ~5 seconds.'
    });

    setTimeout(() => {
      process.exit(0);
    }, 400);
  } catch (err) {
    return next(err);
  }
});

healthRouter.post('/shutdown-server', requireAuth, async (req, res, next) => {
  const isAdmin = req.user?.role === 'admin';
  const isAdi = String(req.user?.username || '').toLowerCase() === 'adi';
  if (!isAdmin && !isAdi) {
    return res.status(403).json({ error: 'Only Admin or Adi can shut down the server.' });
  }

  try {
    serverShutDown = true;
    await pool.query(
      `INSERT INTO audit_logs (actor_id, actor_type, action, target_type, ip_approx)
       VALUES ($1, $2, 'server_shutdown_requested', 'system', $3)`,
      [req.user.id, req.user.role, getApproxIp(req)]
    ).catch(() => {});

    const io = req.app.get('io');
    if (io) {
      io.disconnectSockets(true);
    }

    return res.status(200).json({
      ok: true,
      shutdown: true,
      message: 'Nexus server is now shut down. Users will switch to Relay/Offline until you click Restart Server.'
    });
  } catch (err) {
    return next(err);
  }
});
