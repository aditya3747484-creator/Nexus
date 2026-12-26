import { Router } from 'express';
import { requireAdmin } from '../middleware/session.js';
import {
  getGuardianOverview,
  getGuardianSettings,
  updateGuardianSettings,
  scanGuardianClean,
  executeGuardianClean,
  getMaintenanceHistory,
  getGuardianSecurityStatus,
  listActiveSessionsSafe,
  revokeSessionById,
  revokeOtherSessionsSafe,
  collectWatchSnapshot,
  getWatchHistory,
  ensureGuardianSchema
} from '../services/guardian.js';
import { pool } from '../db/pool.js';

export const guardianRouter = Router();

// Default-deny: Owner/Admin only
guardianRouter.use(requireAdmin);

guardianRouter.get('/overview', async (_req, res, next) => {
  try {
    const overview = await getGuardianOverview();
    return res.status(200).json(overview);
  } catch (err) {
    return next(err);
  }
});

// ---- NEXUS CLEAN (3-stage: Scan -> Preview -> Execute) ----
guardianRouter.post('/clean/scan', async (_req, res, next) => {
  try {
    const scan = await scanGuardianClean();
    return res.status(200).json({ scan });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/clean/preview', async (req, res, next) => {
  try {
    const approvedIds = Array.isArray(req.body?.approvedIds) ? req.body.approvedIds : null;
    const preview = await executeGuardianClean({ approvedIds, dryRun: true, actorUserId: req.user?.id });
    return res.status(200).json({ preview });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/clean/execute', async (req, res, next) => {
  try {
    if (req.body?.confirm !== true) {
      return res.status(400).json({
        error: 'Explicit confirmation required (confirm: true). Dry-run preview is the default.'
      });
    }
    const approvedIds = Array.isArray(req.body?.approvedIds) ? req.body.approvedIds : null;
    const result = await executeGuardianClean({
      approvedIds,
      dryRun: false,
      source: 'manual',
      actorUserId: req.user?.id
    });
    if (result.status === 'busy') return res.status(409).json(result);
    const scan = await scanGuardianClean();
    const history = await getMaintenanceHistory(20);
    return res.status(200).json({ result, scan, history });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.get('/clean/history', async (req, res, next) => {
  try {
    const history = await getMaintenanceHistory(req.query?.limit || 25);
    return res.status(200).json({ history });
  } catch (err) {
    return next(err);
  }
});

// ---- NEXUS SHIELD ----
guardianRouter.get('/security/status', async (_req, res, next) => {
  try {
    const security = await getGuardianSecurityStatus();
    return res.status(200).json({ security });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.get('/security/sessions', async (req, res, next) => {
  try {
    const sessions = await listActiveSessionsSafe();
    const currentId = req.session?.id || req.sessionId || null;
    return res.status(200).json({ sessions, currentSessionId: currentId });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/security/sessions/:id/revoke', async (req, res, next) => {
  try {
    const sessionId = String(req.params.id || '').trim();
    if (!sessionId) return res.status(400).json({ error: 'Session ID required.' });
    const out = await revokeSessionById(sessionId, req.user?.id);
    const sessions = await listActiveSessionsSafe();
    return res.status(200).json({ ...out, sessions });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/security/sessions/revoke-others', async (req, res, next) => {
  try {
    const currentId = req.session?.id || req.sessionId || null;
    const out = await revokeOtherSessionsSafe(currentId, req.user?.id);
    const sessions = await listActiveSessionsSafe();
    return res.status(200).json({ ...out, sessions });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.get('/security/events', async (req, res, next) => {
  try {
    await ensureGuardianSchema();
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 30));
    const offset = Math.max(0, Number(req.query?.offset) || 0);
    const { rows } = await pool.query(
      `SELECT id, event_type AS "eventType", severity, summary, ip_hint AS "ipHint",
              meta_json AS "meta", created_at AS "createdAt"
       FROM guardian_security_events
       ORDER BY created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return res.status(200).json({ events: rows, limit, offset });
  } catch (err) {
    return next(err);
  }
});

// ---- NEXUS WATCH ----
guardianRouter.get('/watch/status', async (_req, res, next) => {
  try {
    const [watch, history] = await Promise.all([
      collectWatchSnapshot({ save: false }),
      getWatchHistory(24)
    ]);
    return res.status(200).json({ watch, history });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/watch/snapshot', async (_req, res, next) => {
  try {
    const watch = await collectWatchSnapshot({ save: true });
    const history = await getWatchHistory(24);
    return res.status(200).json({ watch, history });
  } catch (err) {
    return next(err);
  }
});

// ---- SETTINGS & RETENTION POLICY ----
guardianRouter.get('/settings', async (_req, res, next) => {
  try {
    const settings = await getGuardianSettings();
    return res.status(200).json({ settings });
  } catch (err) {
    return next(err);
  }
});

guardianRouter.post('/settings', async (req, res, next) => {
  try {
    const settings = await updateGuardianSettings(req.body || {});
    return res.status(200).json({ settings });
  } catch (err) {
    return next(err);
  }
});
