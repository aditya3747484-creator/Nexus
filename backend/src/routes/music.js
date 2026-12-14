import { Router } from 'express';
import { Readable } from 'node:stream';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId, getPairUserIds } from '../utils/partner.js';

export const musicRouter = Router();

musicRouter.use(requireMessagingUser);

const ALLOWED_AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/flac'
]);
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

function extractYouTubeVideoId(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
      return null;
    }
    let id = null;
    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/') || parsed.pathname.startsWith('/live/')) {
      id = parsed.pathname.split('/')[2] || null;
    } else {
      id = parsed.searchParams.get('v') || null;
    }
    return id ? id.replace(/[^a-zA-Z0-9_-]/g, '') : null;
  } catch {
    return null;
  }
}

async function fetchYouTubeMeta(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function formatTrackRow(row) {
  const isYoutube = row.source_type === 'youtube';
  const streamUrl =
    row.source_type === 'upload'
      ? `/api/music/tracks/${row.id}/stream`
      : isYoutube
      ? `https://www.youtube.com/watch?v=${row.audio_url}`
      : row.audio_url || '';
  return {
    id: row.id,
    uploadedBy: row.uploaded_by,
    uploaderName: row.uploader_name || '',
    title: row.title,
    artist: row.artist || 'Unknown Artist',
    album: row.album || '',
    coverUrl: row.cover_url || (isYoutube && row.audio_url ? `https://i.ytimg.com/vi/${row.audio_url}/hqdefault.jpg` : ''),
    sourceType: row.source_type,
    youtubeVideoId: isYoutube ? row.audio_url : null,
    streamUrl,
    isFavorite: Boolean(row.is_favorite),
    createdAt: row.created_at
  };
}

async function emitToUsers(req, event, payload = {}) {
  const io = req.app.get('io');
  if (!io) return;
  const partnerId = await getPartnerId(req.user.id).catch(() => null);
  let target = io.to(`user:${req.user.id}`);
  if (partnerId) target = target.to(`user:${partnerId}`);
  target.emit(event, payload);
}

// ------------------------------------------------------------------------------
// Shared Library Tracks
// ------------------------------------------------------------------------------

musicRouter.get('/tracks', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT t.id, t.uploaded_by, u.display_name AS uploader_name,
              t.title, t.artist, t.album, t.cover_url, t.source_type, t.audio_url,
              t.created_at,
              EXISTS (
                SELECT 1 FROM music_favorites mf
                WHERE mf.track_id = t.id AND mf.user_id = $1
              ) AS is_favorite
       FROM music_tracks t
       JOIN users u ON u.id = t.uploaded_by
       WHERE t.uploaded_by = ANY($2::uuid[])
       ORDER BY t.created_at DESC
       LIMIT 200`,
      [req.user.id, pairIds]
    );
    return res.status(200).json({ tracks: rows.map(formatTrackRow) });
  } catch (err) {
    return next(err);
  }
});

musicRouter.post('/tracks', async (req, res, next) => {
  let title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : '';
  let artist = typeof req.body?.artist === 'string' ? req.body.artist.trim().slice(0, 140) : '';
  const album = typeof req.body?.album === 'string' ? req.body.album.trim().slice(0, 140) : '';
  let coverUrl = typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim().slice(0, 1000) : '';
  const rawAudioUrl = typeof req.body?.audioUrl === 'string' ? req.body.audioUrl.trim() : '';
  const ytId = req.body?.sourceType !== 'upload' ? extractYouTubeVideoId(rawAudioUrl) : null;
  const sourceType = req.body?.sourceType === 'upload' ? 'upload' : ytId ? 'youtube' : 'url';

  if (sourceType === 'youtube' && ytId && !title) {
    const meta = await fetchYouTubeMeta(ytId);
    if (meta?.title) title = String(meta.title).slice(0, 180);
    if (!artist && meta?.author_name) artist = String(meta.author_name).replace(/ - Topic$/i, '').slice(0, 140);
    if (!coverUrl) coverUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  } else if (sourceType === 'youtube' && ytId && !coverUrl) {
    coverUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }

  if (!title) {
    title = sourceType === 'youtube' ? 'YouTube Music Track' : '';
  }

  if (!title) {
    return res.status(400).json({ error: 'Track title is required.' });
  }

  try {
    let inserted;
    if (sourceType === 'upload') {
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      if (!ALLOWED_AUDIO_TYPES.has(mimeType) || !audioBase64) {
        return res.status(400).json({ error: 'Please select a valid audio file (MP3, M4A, WAV, OGG, FLAC).' });
      }
      const audioBuffer = Buffer.from(audioBase64, 'base64');
      if (audioBuffer.length === 0 || audioBuffer.length > MAX_AUDIO_BYTES) {
        return res.status(400).json({ error: 'Audio file is too large (max 15 MB).' });
      }
      const { rows } = await pool.query(
        `INSERT INTO music_tracks (uploaded_by, title, artist, album, cover_url, source_type, mime_type, audio_data)
         VALUES ($1, $2, $3, $4, $5, 'upload', $6, $7)
         RETURNING id, uploaded_by, title, artist, album, cover_url, source_type, audio_url, created_at`,
        [req.user.id, title, artist || null, album || null, coverUrl || null, mimeType, audioBuffer]
      );
      inserted = rows[0];
    } else if (sourceType === 'youtube') {
      const { rows } = await pool.query(
        `INSERT INTO music_tracks (uploaded_by, title, artist, album, cover_url, source_type, audio_url)
         VALUES ($1, $2, $3, $4, $5, 'youtube', $6)
         RETURNING id, uploaded_by, title, artist, album, cover_url, source_type, audio_url, created_at`,
        [req.user.id, title, artist || null, album || null, coverUrl || null, ytId]
      );
      inserted = rows[0];
    } else {
      if (!/^https?:\/\/\S+/i.test(rawAudioUrl)) {
        return res.status(400).json({ error: 'Please enter a valid YouTube Music, YouTube, or direct audio URL.' });
      }
      const { rows } = await pool.query(
        `INSERT INTO music_tracks (uploaded_by, title, artist, album, cover_url, source_type, audio_url)
         VALUES ($1, $2, $3, $4, $5, 'url', $6)
         RETURNING id, uploaded_by, title, artist, album, cover_url, source_type, audio_url, created_at`,
        [req.user.id, title, artist || null, album || null, coverUrl || null, rawAudioUrl]
      );
      inserted = rows[0];
    }

    const track = formatTrackRow({
      ...inserted,
      uploader_name: req.user.displayName || req.user.username,
      is_favorite: false
    });
    emitToUsers(req, 'music:tracks_updated', { track });
    return res.status(201).json({ track });
  } catch (err) {
    return next(err);
  }
});

musicRouter.get('/tracks/:id/stream', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT mime_type, audio_data FROM music_tracks WHERE id = $1 AND source_type = 'upload' AND uploaded_by = ANY($2::uuid[])`,
      [req.params.id, pairIds]
    );
    const row = rows[0];
    if (!row || !row.audio_data) {
      return res.status(404).json({ error: 'Audio track not found.' });
    }

    const buffer = row.audio_data;
    const total = buffer.length;
    const mime = row.mime_type || 'audio/mpeg';
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = Number.parseInt(match[1], 10);
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.setHeader('Content-Range', `bytes */${total}`);
          return res.status(416).end();
        }
        const chunk = buffer.subarray(start, end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', chunk.length);
        res.setHeader('Content-Type', mime);
        return res.send(chunk);
      }
    }

    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', total);
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/tracks/:id', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rowCount } = await pool.query(`DELETE FROM music_tracks WHERE id = $1 AND uploaded_by = ANY($2::uuid[])`, [req.params.id, pairIds]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Track not found.' });
    }
    emitToUsers(req, 'music:tracks_updated', { deletedId: req.params.id });
    emitToUsers(req, 'music:queue_updated', {});
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

musicRouter.post('/tracks/:id/favorite', async (req, res, next) => {
  try {
    const existing = await pool.query(
      `SELECT 1 FROM music_favorites WHERE user_id = $1 AND track_id = $2`,
      [req.user.id, req.params.id]
    );
    let isFavorite = false;
    if (existing.rowCount > 0) {
      await pool.query(`DELETE FROM music_favorites WHERE user_id = $1 AND track_id = $2`, [
        req.user.id,
        req.params.id
      ]);
      isFavorite = false;
    } else {
      await pool.query(
        `INSERT INTO music_favorites (user_id, track_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [req.user.id, req.params.id]
      );
      isFavorite = true;
    }
    return res.status(200).json({ isFavorite });
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------------------
// Shared Listening Queue
// ------------------------------------------------------------------------------

async function fetchQueue(userId) {
  const pairIds = await getPairUserIds(userId);
  const { rows } = await pool.query(
    `SELECT q.id AS queue_id, q.added_by, au.display_name AS added_by_name, q.created_at AS queued_at,
            t.id, t.uploaded_by, uu.display_name AS uploader_name,
            t.title, t.artist, t.album, t.cover_url, t.source_type, t.audio_url, t.created_at,
            EXISTS (
              SELECT 1 FROM music_favorites mf
              WHERE mf.track_id = t.id AND mf.user_id = $1
            ) AS is_favorite
     FROM music_queue q
     JOIN music_tracks t ON t.id = q.track_id
     JOIN users uu ON uu.id = t.uploaded_by
     JOIN users au ON au.id = q.added_by
     WHERE q.added_by = ANY($2::uuid[])
     ORDER BY q.created_at ASC
     LIMIT 100`,
    [userId, pairIds]
  );
  return rows.map((row) => ({
    queueId: row.queue_id,
    addedBy: row.added_by,
    addedByName: row.added_by_name || '',
    queuedAt: row.queued_at,
    track: formatTrackRow(row)
  }));
}

musicRouter.get('/queue', async (req, res, next) => {
  try {
    const queue = await fetchQueue(req.user.id);
    return res.status(200).json({ queue });
  } catch (err) {
    return next(err);
  }
});

musicRouter.post('/queue', async (req, res, next) => {
  const trackId = typeof req.body?.trackId === 'string' ? req.body.trackId.trim() : '';
  if (!trackId) {
    return res.status(400).json({ error: 'trackId is required.' });
  }
  try {
    await pool.query(`INSERT INTO music_queue (track_id, added_by) VALUES ($1, $2)`, [
      trackId,
      req.user.id
    ]);
    const queue = await fetchQueue(req.user.id);
    emitToUsers(req, 'music:queue_updated', {});
    return res.status(201).json({ queue });
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/queue/:queueId', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query(`DELETE FROM music_queue WHERE id = $1 AND added_by = ANY($2::uuid[])`, [req.params.queueId, pairIds]);
    const queue = await fetchQueue(req.user.id);
    emitToUsers(req, 'music:queue_updated', {});
    return res.status(200).json({ queue });
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/queue', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query(`DELETE FROM music_queue WHERE added_by = ANY($1::uuid[])`, [pairIds]);
    emitToUsers(req, 'music:queue_updated', {});
    return res.status(200).json({ queue: [] });
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------------------
// Optional Jellyfin Server Integration (Proxied cleanly via backend)
// ------------------------------------------------------------------------------

async function ensureJellyfinTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS jellyfin_config (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      server_url TEXT NOT NULL,
      api_key TEXT NOT NULL,
      jellyfin_user_id TEXT,
      updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function getJellyfinConfig() {
  await ensureJellyfinTable();
  const { rows } = await pool.query(
    `SELECT server_url, api_key, jellyfin_user_id FROM jellyfin_config WHERE id = 1`
  );
  return rows[0] || null;
}

musicRouter.get('/jellyfin/config', async (_req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) {
      return res.status(200).json({ configured: false, serverUrl: '', jellyfinUserId: '' });
    }
    return res.status(200).json({
      configured: true,
      serverUrl: cfg.server_url,
      jellyfinUserId: cfg.jellyfin_user_id || ''
    });
  } catch (err) {
    return next(err);
  }
});

function jfAuthHeaders(token = '') {
  const base = 'MediaBrowser Client="Nexus", Device="NexusServer", DeviceId="nexus-server-1", Version="1.0.0"';
  if (!token) return { Authorization: base };
  return {
    'X-Emby-Token': token,
    Authorization: `${base}, Token="${token}"`
  };
}

musicRouter.put('/jellyfin/config', async (req, res, next) => {
  let rawUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : '';
  let apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  let jellyfinUserId = typeof req.body?.jellyfinUserId === 'string' ? req.body.jellyfinUserId.trim() : '';

  try {
    const parsed = new URL(rawUrl);
    rawUrl = `${parsed.protocol}//${parsed.host}`;
  } catch {
    rawUrl = rawUrl.replace(/\/+$/, '');
  }

  if (!/^https?:\/\/\S+/i.test(rawUrl) || (!apiKey && !username)) {
    return res.status(400).json({ error: 'Enter Jellyfin server URL and either Username/Password or an API key.' });
  }

  const candidates = [rawUrl];
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawUrl)) {
    candidates.push(rawUrl.replace(/(localhost|127\.0\.0\.1)/i, 'host.containers.internal'));
  }

  let workingUrl = null;
  let lastError = '';
  for (const candidate of candidates) {
    try {
      if (username && !apiKey) {
        const authRes = await fetch(`${candidate}/Users/AuthenticateByName`, {
          method: 'POST',
          headers: { ...jfAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ Username: username, Pw: password }),
          signal: AbortSignal.timeout(6000)
        });
        if (authRes.ok) {
          const authData = await authRes.json();
          if (authData?.AccessToken) {
            apiKey = authData.AccessToken;
            if (!jellyfinUserId && authData.User?.Id) jellyfinUserId = authData.User.Id;
            workingUrl = candidate;
            break;
          }
        }
        lastError = `Jellyfin login failed at ${candidate} (HTTP ${authRes.status}). Check username/password.`;
      } else {
        const testRes = await fetch(`${candidate}/System/Info`, {
          headers: jfAuthHeaders(apiKey),
          signal: AbortSignal.timeout(5000)
        });
        if (testRes.ok) {
          workingUrl = candidate;
          break;
        }
        lastError = `Jellyfin at ${candidate} returned HTTP ${testRes.status}. Check your API key.`;
      }
    } catch (err) {
      const code = err?.cause?.code || err?.code || err?.name || 'Error';
      lastError = `Cannot reach ${candidate} from Nexus container (${code}).`;
    }
  }

  if (!workingUrl || !apiKey) {
    return res.status(400).json({ error: lastError || 'Could not reach Jellyfin server.' });
  }

  try {
    await ensureJellyfinTable();
    let resolvedUserId = jellyfinUserId;
    if (!resolvedUserId) {
      try {
        const usersRes = await fetch(`${workingUrl}/Users`, {
          headers: jfAuthHeaders(apiKey),
          signal: AbortSignal.timeout(4000)
        });
        if (usersRes.ok) {
          const users = await usersRes.json();
          if (Array.isArray(users) && users[0]?.Id) {
            resolvedUserId = users[0].Id;
          }
        }
      } catch {
        // Optional
      }
    }

    await pool.query(
      `INSERT INTO jellyfin_config (id, server_url, api_key, jellyfin_user_id, updated_by, updated_at)
       VALUES (1, $1, $2, $3, $4, NOW())
       ON CONFLICT (id) DO UPDATE SET
         server_url = EXCLUDED.server_url,
         api_key = EXCLUDED.api_key,
         jellyfin_user_id = EXCLUDED.jellyfin_user_id,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [workingUrl, apiKey, resolvedUserId || null, req.user.id]
    );
    return res.status(200).json({ configured: true, serverUrl: workingUrl, jellyfinUserId: resolvedUserId || '' });
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/jellyfin/config', async (_req, res, next) => {
  try {
    await pool.query(`DELETE FROM jellyfin_config WHERE id = 1`);
    return res.status(200).json({ configured: false });
  } catch (err) {
    return next(err);
  }
});

musicRouter.get('/jellyfin/tracks', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) {
      return res.status(400).json({ error: 'Jellyfin is not connected.' });
    }
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const params = new URLSearchParams({
      IncludeItemTypes: 'Audio',
      Recursive: 'true',
      SortBy: 'DateCreated,SortName',
      SortOrder: 'Descending',
      Limit: '60',
      Fields: 'AlbumArtist,Artists,Album'
    });
    if (search) params.set('SearchTerm', search);

    const endpoint = cfg.jellyfin_user_id
      ? `${cfg.server_url}/Users/${encodeURIComponent(cfg.jellyfin_user_id)}/Items?${params.toString()}`
      : `${cfg.server_url}/Items?${params.toString()}`;

    const jfRes = await fetch(endpoint, {
      headers: jfAuthHeaders(cfg.api_key),
      signal: AbortSignal.timeout(8000)
    });
    if (!jfRes.ok) {
      return res.status(502).json({ error: `Jellyfin error (${jfRes.status}).` });
    }
    const data = await jfRes.json();
    const tracks = (data.Items || []).map((item) => ({
      id: `jf-${item.Id}`,
      jellyfinId: item.Id,
      title: item.Name || 'Untitled Track',
      artist: item.Artists?.[0] || item.AlbumArtist || 'Unknown Artist',
      album: item.Album || '',
      coverUrl: item.ImageTags?.Primary ? `/api/music/jellyfin/art/${encodeURIComponent(item.Id)}` : '',
      sourceType: 'jellyfin',
      streamUrl: `/api/music/jellyfin/stream/${encodeURIComponent(item.Id)}`
    }));
    return res.status(200).json({ tracks });
  } catch (err) {
    return next(err);
  }
});

musicRouter.get('/jellyfin/art/:itemId', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(404).end();
    const jfRes = await fetch(
      `${cfg.server_url}/Items/${encodeURIComponent(req.params.itemId)}/Images/Primary?maxWidth=400`,
      { headers: jfAuthHeaders(cfg.api_key), signal: AbortSignal.timeout(6000) }
    );
    if (!jfRes.ok) return res.status(404).end();
    const contentType = jfRes.headers.get('content-type') || 'image/jpeg';
    const arr = Buffer.from(await jfRes.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.status(200).send(arr);
  } catch (err) {
    return next(err);
  }
});

musicRouter.get('/jellyfin/stream/:itemId', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(404).end();
    const headers = jfAuthHeaders(cfg.api_key);
    if (req.headers.range) headers.Range = req.headers.range;

    const jfRes = await fetch(
      `${cfg.server_url}/Audio/${encodeURIComponent(req.params.itemId)}/stream?static=true`,
      { headers }
    );
    if (!jfRes.ok && jfRes.status !== 206) {
      return res.status(jfRes.status).end();
    }
    res.status(jfRes.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = jfRes.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    if (jfRes.body) {
      return Readable.fromWeb(jfRes.body).pipe(res);
    }
    const buf = Buffer.from(await jfRes.arrayBuffer());
    return res.send(buf);
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------------------
// Named Playlists (shared between both messaging users)
// ------------------------------------------------------------------------------

async function loadPlaylistsWithItems(userId) {
  const pairIds = await getPairUserIds(userId);
  const { rows: playlists } = await pool.query(
    `SELECT id, created_by AS "createdBy", name, created_at AS "createdAt"
     FROM music_playlists
     WHERE created_by = ANY($1::uuid[])
     ORDER BY created_at DESC`,
    [pairIds]
  );
  if (playlists.length === 0) return [];

  const { rows: items } = await pool.query(
    `SELECT pi.id AS "itemId", pi.playlist_id AS "playlistId", pi.track_id AS "trackId",
            pi.external_key AS "externalKey",
            COALESCE(t.title, pi.title) AS title,
            COALESCE(t.artist, pi.artist, 'Unknown Artist') AS artist,
            COALESCE(t.album, pi.album, '') AS album,
            COALESCE(t.cover_url, pi.cover_url, '') AS "coverUrl",
            COALESCE(t.source_type, pi.source_type) AS "sourceType",
            t.audio_url AS "rawAudioUrl",
            pi.stream_url AS "storedStreamUrl",
            pi.youtube_video_id AS "storedYoutubeId",
            EXISTS (
              SELECT 1 FROM music_favorites mf
              WHERE mf.track_id = t.id AND mf.user_id = $1
            ) AS "isFavorite"
     FROM music_playlist_items pi
     LEFT JOIN music_tracks t ON t.id = pi.track_id
     ORDER BY pi.created_at ASC`,
    [userId]
  );

  const byPlaylist = new Map();
  for (const row of items) {
    const isYt = row.sourceType === 'youtube';
    const ytId = isYt ? (row.rawAudioUrl || row.storedYoutubeId || null) : null;
    const streamUrl =
      row.sourceType === 'upload' && row.trackId
        ? `/api/music/tracks/${row.trackId}/stream`
        : isYt && ytId
        ? `https://www.youtube.com/watch?v=${ytId}`
        : row.rawAudioUrl || row.storedStreamUrl || '';

    const coverUrl =
      row.coverUrl || (isYt && ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : '');

    const formatted = {
      itemId: row.itemId,
      id: row.trackId || row.externalKey || row.itemId,
      title: row.title || 'Untitled Track',
      artist: row.artist || 'Unknown Artist',
      album: row.album || '',
      coverUrl,
      sourceType: row.sourceType,
      youtubeVideoId: ytId,
      streamUrl,
      isFavorite: Boolean(row.isFavorite)
    };
    if (!byPlaylist.has(row.playlistId)) byPlaylist.set(row.playlistId, []);
    byPlaylist.get(row.playlistId).push(formatted);
  }

  return playlists.map((pl) => ({
    ...pl,
    items: byPlaylist.get(pl.id) || []
  }));
}

musicRouter.get('/playlists', async (req, res, next) => {
  try {
    const playlists = await loadPlaylistsWithItems(req.user.id);
    return res.status(200).json({ playlists });
  } catch (err) {
    return next(err);
  }
});

musicRouter.post('/playlists', async (req, res, next) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
  if (!name) {
    return res.status(400).json({ error: 'Playlist name is required.' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO music_playlists (created_by, name)
       VALUES ($1, $2)
       RETURNING id, created_by AS "createdBy", name, created_at AS "createdAt"`,
      [req.user.id, name]
    );
    emitToUsers(req, 'music:playlists_updated');
    return res.status(201).json({ playlist: { ...rows[0], items: [] } });
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/playlists/:playlistId', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query('DELETE FROM music_playlists WHERE id = $1 AND created_by = ANY($2::uuid[])', [req.params.playlistId, pairIds]);
    emitToUsers(req, 'music:playlists_updated');
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

musicRouter.post('/playlists/:playlistId/items', async (req, res, next) => {
  const { playlistId } = req.params;
  const trackId = typeof req.body?.trackId === 'string' && req.body.trackId.trim() ? req.body.trackId.trim() : null;
  const externalKey = typeof req.body?.externalKey === 'string' && req.body.externalKey.trim() ? req.body.externalKey.trim() : null;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : '';
  const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim().slice(0, 140) : '';
  const album = typeof req.body?.album === 'string' ? req.body.album.trim().slice(0, 140) : '';
  const coverUrl = typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim().slice(0, 1000) : '';
  const sourceType = typeof req.body?.sourceType === 'string' ? req.body.sourceType.trim().slice(0, 32) : 'track';
  const streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim().slice(0, 1000) : '';
  const youtubeVideoId = typeof req.body?.youtubeVideoId === 'string' ? req.body.youtubeVideoId.trim().slice(0, 64) : null;

  if (!trackId && !externalKey && !streamUrl) {
    return res.status(400).json({ error: 'Track information is required.' });
  }

  try {
    if (trackId) {
      const { rows: dup } = await pool.query(
        'SELECT id FROM music_playlist_items WHERE playlist_id = $1 AND track_id = $2 LIMIT 1',
        [playlistId, trackId]
      );
      if (dup[0]) {
        const playlists = await loadPlaylistsWithItems(req.user.id);
        return res.status(200).json({ ok: true, duplicate: true, playlists });
      }
    } else if (externalKey) {
      const { rows: dup } = await pool.query(
        'SELECT id FROM music_playlist_items WHERE playlist_id = $1 AND external_key = $2 LIMIT 1',
        [playlistId, externalKey]
      );
      if (dup[0]) {
        const playlists = await loadPlaylistsWithItems(req.user.id);
        return res.status(200).json({ ok: true, duplicate: true, playlists });
      }
    }

    await pool.query(
      `INSERT INTO music_playlist_items (
         playlist_id, track_id, external_key, title, artist, album, cover_url,
         source_type, stream_url, youtube_video_id, added_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        playlistId,
        trackId,
        externalKey,
        title || null,
        artist || null,
        album || null,
        coverUrl || null,
        sourceType,
        streamUrl || null,
        youtubeVideoId,
        req.user.id
      ]
    );

    emitToUsers(req, 'music:playlists_updated');
    const playlists = await loadPlaylistsWithItems(req.user.id);
    return res.status(201).json({ ok: true, playlists });
  } catch (err) {
    return next(err);
  }
});

musicRouter.delete('/playlists/:playlistId/items/:itemId', async (req, res, next) => {
  try {
    await pool.query(
      'DELETE FROM music_playlist_items WHERE playlist_id = $1 AND id = $2',
      [req.params.playlistId, req.params.itemId]
    );
    emitToUsers(req, 'music:playlists_updated');
    const playlists = await loadPlaylistsWithItems(req.user.id);
    return res.status(200).json({ ok: true, playlists });
  } catch (err) {
    return next(err);
  }
});


musicRouter.post('/playlists/import-from-nextune', async (req, res, next) => {
  const nextunePlaylistId = String(req.body?.nextunePlaylistId || '').trim();
  if (!nextunePlaylistId) {
    return res.status(400).json({ error: 'nextunePlaylistId is required.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: srcRows } = await client.query(
      `SELECT id, name FROM nextune_playlists WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [nextunePlaylistId, req.user.id]
    );
    const srcPl = srcRows[0];
    if (!srcPl) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'NexTune playlist not found.' });
    }

    const { rows: items } = await client.query(
      `SELECT video_id, title, artist, thumbnail_url
       FROM nextune_playlist_items
       WHERE playlist_id = $1
       ORDER BY added_at ASC`,
      [nextunePlaylistId]
    );

    const { rows: existingPl } = await client.query(
      `SELECT id, name FROM music_playlists WHERE created_by = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
      [req.user.id, srcPl.name]
    );
    let targetPl = existingPl[0];
    if (!targetPl) {
      const { rows: created } = await client.query(
        `INSERT INTO music_playlists (created_by, name) VALUES ($1, $2) RETURNING id, name`,
        [req.user.id, srcPl.name]
      );
      targetPl = created[0];
    }

    let importedCount = 0;
    for (const it of items) {
      const extKey = `yt:${it.video_id}`;
      const { rows: dup } = await client.query(
        `SELECT id FROM music_playlist_items WHERE playlist_id = $1 AND external_key = $2 LIMIT 1`,
        [targetPl.id, extKey]
      );
      if (dup.length > 0) continue;
      await client.query(
        `INSERT INTO music_playlist_items (
           playlist_id, external_key, title, artist, album, cover_url, source_type, youtube_video_id, added_by
         )
         VALUES ($1, $2, $3, $4, 'NexTune', $5, 'youtube', $6, $7)`,
        [
          targetPl.id,
          extKey,
          (it.title || 'Untitled Track').slice(0, 220),
          (it.artist || 'YouTube Music').slice(0, 180),
          it.thumbnail_url || '',
          it.video_id,
          req.user.id
        ]
      );
      importedCount += 1;
    }

    await client.query('COMMIT');
    emitToUsers(req, 'music:playlists_updated');
    const playlists = await loadPlaylistsWithItems(req.user.id);
    return res.status(200).json({ ok: true, playlist: targetPl, importedCount, playlists });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});
