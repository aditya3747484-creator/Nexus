import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { applyEventsToProfile, rankItemsWithProfile, RECOMMENDER_ALGO_VERSION } from '../services/recommender.js';

export const syncRouter = Router();

// Lightweight ping (allows checking Fedora reachability even before full sync)
syncRouter.get('/ping', (_req, res) => {
  return res.status(200).json({ ok: true, serverTime: new Date().toISOString() });
});

syncRouter.get('/app-update', (req, res) => {
  return res.status(200).json({ update: req.app.get('latestAppUpdate') || null });
});

syncRouter.use(requireMessagingUser);

async function getLatestModel(client, userId) {
  const { rows } = await client.query(
    `SELECT model_version, profile_json, nextube_recs, nextune_recs, created_at
     FROM recommendation_models
     WHERE user_id = $1
     ORDER BY model_version DESC
     LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

async function buildCandidateRecs(client, userId, profile) {
  const [vidRes, trackRes] = await Promise.all([
    client.query(
      `SELECT video_id AS "videoId", title, channel_title AS "channelTitle", topic, thumbnail_url AS "thumbnailUrl", is_short AS "isShort"
       FROM nextube_videos
       WHERE is_unavailable = FALSE
       ORDER BY cached_at DESC
       LIMIT 80`
    ),
    client.query(
      `SELECT video_id AS "videoId", title, artist, thumbnail_url AS "thumbnailUrl", duration_text AS "durationText"
       FROM nextune_history
       WHERE user_id = $1
       ORDER BY played_at DESC
       LIMIT 60`,
      [userId]
    )
  ]);

  return {
    nextubeRecs: rankItemsWithProfile(vidRes.rows, profile).slice(0, 30),
    nextuneRecs: rankItemsWithProfile(trackRes.rows, profile).slice(0, 30)
  };
}

// Stage 2-4: Idempotent event upload + authoritative model recalculation
syncRouter.post('/events', async (req, res, next) => {
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 128) : '';
  const events = Array.isArray(req.body?.events) ? req.body.events.slice(0, 200) : [];

  if (!deviceId) {
    return res.status(400).json({ error: 'deviceId is required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const acceptedEventIds = [];
    const newlyInsertedEvents = [];

    for (const evt of events) {
      const eventId = typeof evt?.eventId === 'string' ? evt.eventId.trim() : '';
      if (!eventId) continue;

      const { rowCount } = await client.query(
        `INSERT INTO activity_events (
           event_id, user_id, device_id, provider, module, content_id, activity_type,
           duration_sec, completion_pct, topic, artist, title, metadata, event_timestamp
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
         ON CONFLICT (event_id) DO NOTHING`,
        [
          eventId,
          req.user.id,
          deviceId,
          String(evt.provider || 'youtube').slice(0, 32),
          String(evt.module || 'nextube').slice(0, 32),
          String(evt.contentId || '').slice(0, 128),
          String(evt.activityType || 'watch').slice(0, 32),
          Math.max(0, Math.round(Number(evt.durationSec) || 0)),
          Math.min(100, Math.max(0, Number(evt.completionPct) || 0)),
          evt.topic ? String(evt.topic).slice(0, 100) : null,
          evt.artist ? String(evt.artist).slice(0, 180) : null,
          evt.title ? String(evt.title).slice(0, 240) : null,
          JSON.stringify(evt.metadata || {}),
          evt.timestamp ? new Date(evt.timestamp).toISOString() : new Date().toISOString()
        ]
      );

      // Even if duplicate (rowCount === 0), mark accepted so client can safely clear it
      acceptedEventIds.push(eventId);
      if (rowCount > 0) {
        newlyInsertedEvents.push(evt);
      }
    }

    let latest = await getLatestModel(client, req.user.id);
    if (!latest || newlyInsertedEvents.length > 0) {
      const prevVersion = latest?.model_version || 0;
      const nextVersion = prevVersion + 1;
      const nextProfile = applyEventsToProfile(latest?.profile_json || { algoVersion: RECOMMENDER_ALGO_VERSION }, newlyInsertedEvents);
      const { nextubeRecs, nextuneRecs } = await buildCandidateRecs(client, req.user.id, nextProfile);

      const { rows: insertedModel } = await client.query(
        `INSERT INTO recommendation_models (user_id, model_version, profile_json, nextube_recs, nextune_recs, is_authoritative)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, TRUE)
         RETURNING model_version, profile_json, nextube_recs, nextune_recs, created_at`,
        [req.user.id, nextVersion, JSON.stringify(nextProfile), JSON.stringify(nextubeRecs), JSON.stringify(nextuneRecs)]
      );
      latest = insertedModel[0];
    }

    await client.query(
      `INSERT INTO device_sync_checkpoints (device_id, user_id, last_event_sync_at, updated_at)
       VALUES ($1, $2, NOW(), NOW())
       ON CONFLICT (device_id, user_id) DO UPDATE SET
         last_event_sync_at = NOW(),
         updated_at = NOW()`,
      [deviceId, req.user.id]
    );

    await client.query('COMMIT');
    if (newlyInsertedEvents.length > 0) {
      try {
        req.app.get('io')?.to(`user:${req.user.id}`).emit('sync:model_updated', {
          modelVersion: latest.model_version,
          sourceDeviceId: deviceId
        });
      } catch {
        // Ignore socket emit error
      }
    }
    return res.status(200).json({
      ok: true,
      acceptedEventIds,
      modelVersion: latest.model_version,
      model: {
        modelVersion: latest.model_version,
        profile: latest.profile_json,
        nextubeRecs: latest.nextube_recs,
        nextuneRecs: latest.nextune_recs,
        createdAt: latest.created_at
      }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

// Stage 5: Check / download latest authoritative recommendation state
syncRouter.get('/state', async (req, res, next) => {
  const knownVersion = Number.parseInt(String(req.query.knownVersion || '0'), 10) || 0;
  try {
    let latest = await getLatestModel(pool, req.user.id);
    if (!latest) {
      const profile = { algoVersion: RECOMMENDER_ALGO_VERSION, topics: {}, artists: {}, channels: {}, updatedAt: new Date().toISOString() };
      const { nextubeRecs, nextuneRecs } = await buildCandidateRecs(pool, req.user.id, profile);
      const { rows } = await pool.query(
        `INSERT INTO recommendation_models (user_id, model_version, profile_json, nextube_recs, nextune_recs, is_authoritative)
         VALUES ($1, 1, $2::jsonb, $3::jsonb, $4::jsonb, TRUE)
         RETURNING model_version, profile_json, nextube_recs, nextune_recs, created_at`,
        [req.user.id, JSON.stringify(profile), JSON.stringify(nextubeRecs), JSON.stringify(nextuneRecs)]
      );
      latest = rows[0];
    }

    if (knownVersion >= latest.model_version) {
      return res.status(200).json({ upToDate: true, modelVersion: latest.model_version });
    }

    return res.status(200).json({
      upToDate: false,
      modelVersion: latest.model_version,
      model: {
        modelVersion: latest.model_version,
        profile: latest.profile_json,
        nextubeRecs: latest.nextube_recs,
        nextuneRecs: latest.nextune_recs,
        createdAt: latest.created_at
      }
    });
  } catch (err) {
    return next(err);
  }
});

// Stage 6 & 7: Explicit client acknowledgement + safe multi-device temporary cleanup
syncRouter.post('/ack', async (req, res, next) => {
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 128) : '';
  const modelVersion = Number.parseInt(String(req.body?.modelVersion || '0'), 10);

  if (!deviceId || !Number.isFinite(modelVersion) || modelVersion <= 0) {
    return res.status(400).json({ error: 'Valid deviceId and modelVersion are required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO device_sync_checkpoints (device_id, user_id, last_acked_model_version, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (device_id, user_id) DO UPDATE SET
         last_acked_model_version = GREATEST(device_sync_checkpoints.last_acked_model_version, EXCLUDED.last_acked_model_version),
         updated_at = NOW()`,
      [deviceId, req.user.id, modelVersion]
    );

    // Multi-device safeguard: only clean up obsolete model snapshots older than EVERY registered device's acked version
    const { rows: minRows } = await client.query(
      `SELECT MIN(last_acked_model_version)::int AS min_acked
       FROM device_sync_checkpoints
       WHERE user_id = $1`,
      [req.user.id]
    );
    const minAcked = minRows[0]?.min_acked || 0;

    let cleanedSnapshots = 0;
    if (minAcked > 1) {
      const delRes = await client.query(
        `DELETE FROM recommendation_models
         WHERE user_id = $1
           AND model_version < $2
           AND model_version < (SELECT COALESCE(MAX(model_version), 0) FROM recommendation_models WHERE user_id = $1)`,
        [req.user.id, minAcked]
      );
      cleanedSnapshots = delRes.rowCount || 0;
    }

    await client.query('COMMIT');
    return res.status(200).json({ ok: true, ackedVersion: modelVersion, cleanedSnapshots });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});


// Stage 3: Device registration & multi-device sync visibility
syncRouter.post('/register-device', async (req, res, next) => {
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 128) : '';
  const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim().slice(0, 120) : null;
  const platform = typeof req.body?.platform === 'string' ? req.body.platform.trim().slice(0, 32) : 'web';
  const appVersion = typeof req.body?.appVersion === 'string' ? req.body.appVersion.trim().slice(0, 32) : null;

  if (!deviceId) {
    return res.status(400).json({ error: 'deviceId is required.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO device_sync_checkpoints (device_id, user_id, device_name, platform, app_version, last_seen_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       ON CONFLICT (device_id, user_id) DO UPDATE SET
         device_name = COALESCE(EXCLUDED.device_name, device_sync_checkpoints.device_name),
         platform = COALESCE(EXCLUDED.platform, device_sync_checkpoints.platform),
         app_version = COALESCE(EXCLUDED.app_version, device_sync_checkpoints.app_version),
         last_seen_at = NOW(),
         updated_at = NOW()
       RETURNING device_id AS "deviceId", device_name AS "deviceName", platform, app_version AS "appVersion",
                 last_acked_model_version AS "lastAckedModelVersion", last_event_sync_at AS "lastEventSyncAt", last_seen_at AS "lastSeenAt"`,
      [deviceId, req.user.id, deviceName, platform, appVersion]
    );
    return res.status(200).json({ ok: true, device: rows[0] });
  } catch (err) {
    return next(err);
  }
});

syncRouter.get('/devices', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT device_id AS "deviceId",
              COALESCE(device_name, 'Nexus Device') AS "deviceName",
              COALESCE(platform, 'web') AS platform,
              app_version AS "appVersion",
              last_acked_model_version AS "lastAckedModelVersion",
              last_event_sync_at AS "lastEventSyncAt",
              COALESCE(last_seen_at, updated_at) AS "lastSeenAt"
       FROM device_sync_checkpoints
       WHERE user_id = $1
       ORDER BY COALESCE(last_seen_at, updated_at) DESC`,
      [req.user.id]
    );
    return res.status(200).json({ devices: rows });
  } catch (err) {
    return next(err);
  }
});

syncRouter.delete('/devices/:deviceId', async (req, res, next) => {
  const deviceId = String(req.params.deviceId || '').trim().slice(0, 128);
  if (!deviceId) return res.status(400).json({ error: 'deviceId is required.' });
  try {
    await pool.query(
      `DELETE FROM device_sync_checkpoints WHERE user_id = $1 AND device_id = $2`,
      [req.user.id, deviceId]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

let announcementsTableChecked = false;
async function ensureAnnouncementsTableSync() {
  if (announcementsTableChecked) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id BIGSERIAL PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      body TEXT NOT NULL,
      priority VARCHAR(24) NOT NULL DEFAULT 'normal',
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_announcements_pinned_created
      ON announcements (is_pinned DESC, created_at DESC);
  `);
  announcementsTableChecked = true;
}

syncRouter.get('/announcements', async (_req, res, next) => {
  try {
    await ensureAnnouncementsTableSync();
    const { rows } = await pool.query(
      `SELECT a.id, a.title, a.body, a.priority, a.is_pinned AS "isPinned",
              a.created_at AS "createdAt", a.updated_at AS "updatedAt",
              u.display_name AS "authorName", u.username AS "authorUsername"
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       ORDER BY a.is_pinned DESC, a.created_at DESC
       LIMIT 30`
    );
    return res.status(200).json({ announcements: rows });
  } catch (err) {
    return next(err);
  }
});
