import { Router } from 'express';
import { checkDatabaseHealth } from '../db/pool.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  try {
    const db = await checkDatabaseHealth();
    res.status(200).json({
      status: 'ok',
      service: 'nexus-chat-backend',
      uptimeSeconds: Math.floor(process.uptime()),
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
