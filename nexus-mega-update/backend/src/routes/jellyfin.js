import { Router } from 'express';
import { Readable } from 'node:stream';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';

export const jellyfinRouter = Router();

function jfAuthHeaders(token = '') {
  const base = 'MediaBrowser Client="Nexus", Device="NexusServer", DeviceId="nexus-server-1", Version="1.0.0"';
  if (!token) return { Authorization: base };
  return {
    'X-Emby-Token': token,
    Authorization: `${base}, Token="${token}"`
  };
}

jellyfinRouter.use(requireMessagingUser);

async function getJellyfinConfig() {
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
  const { rows } = await pool.query(
    `SELECT server_url, api_key, jellyfin_user_id FROM jellyfin_config WHERE id = 1`
  );
  return rows[0] || null;
}

const BROWSER_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le']);

function itemNeedsTranscode(item) {
  const streams = Array.isArray(item.MediaStreams) ? item.MediaStreams : [];
  const audio = streams.find((s) => s.Type === 'Audio');
  const video = streams.find((s) => s.Type === 'Video');
  const container = (item.Container || '').toLowerCase();
  if (audio?.Codec && !BROWSER_AUDIO_CODECS.has(audio.Codec.toLowerCase())) return true;
  if (video?.Codec && !['h264', 'vp8', 'vp9', 'av1'].includes(video.Codec.toLowerCase())) return true;
  if (container && !['mp4', 'm4v', 'webm', 'mov'].includes(container)) return true;
  return false;
}

function formatJellyfinItem(item) {
  const runtimeSec = item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10_000_000) : 0;
  return {
    id: item.Id,
    name: item.Name || 'Untitled',
    type: item.Type || 'Unknown',
    overview: item.Overview || '',
    year: item.ProductionYear || null,
    rating: item.CommunityRating ? Number(item.CommunityRating.toFixed(1)) : null,
    runtimeMin: runtimeSec > 0 ? Math.round(runtimeSec / 60) : null,
    seriesName: item.SeriesName || '',
    seasonName: item.SeasonName || '',
    indexNumber: item.IndexNumber ?? null,
    parentIndexNumber: item.ParentIndexNumber ?? null,
    needsTranscode: itemNeedsTranscode(item),
    hasImage: Boolean(item.ImageTags?.Primary),
    hasBackdrop: Boolean(item.BackdropImageTags?.length),
    artUrl: item.ImageTags?.Primary ? `/api/jellyfin/art/${encodeURIComponent(item.Id)}` : '',
    backdropUrl: item.BackdropImageTags?.length
      ? `/api/jellyfin/art/${encodeURIComponent(item.Id)}?kind=Backdrop`
      : ''
  };
}

jellyfinRouter.get('/config', async (_req, res, next) => {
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

jellyfinRouter.get('/libraries', async (_req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(400).json({ error: 'Jellyfin is not connected.' });

    const endpoint = cfg.jellyfin_user_id
      ? `${cfg.server_url}/Users/${encodeURIComponent(cfg.jellyfin_user_id)}/Views`
      : `${cfg.server_url}/Library/MediaFolders`;

    const jfRes = await fetch(endpoint, {
      headers: jfAuthHeaders(cfg.api_key),
      signal: AbortSignal.timeout(8000)
    });
    if (!jfRes.ok) {
      return res.status(502).json({ error: `Jellyfin error (${jfRes.status}).` });
    }
    const data = await jfRes.json();
    const libraries = (data.Items || []).map((lib) => ({
      id: lib.Id,
      name: lib.Name,
      collectionType: lib.CollectionType || 'mixed'
    }));
    return res.status(200).json({ libraries });
  } catch (err) {
    return next(err);
  }
});

jellyfinRouter.get('/items', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(400).json({ error: 'Jellyfin is not connected.' });

    const parentId = typeof req.query.parentId === 'string' ? req.query.parentId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const types = typeof req.query.types === 'string' ? req.query.types.trim() : 'Movie,Series,Video';

    const params = new URLSearchParams({
      Recursive: 'true',
      SortBy: search ? 'SortName' : 'DateCreated,SortName',
      SortOrder: search ? 'Ascending' : 'Descending',
      Limit: '80',
      Fields: 'Overview,RunTimeTicks,ProductionYear,CommunityRating,SeriesName,MediaStreams,Container'
    });
    if (parentId) params.set('ParentId', parentId);
    if (types) params.set('IncludeItemTypes', types);
    if (search) params.set('SearchTerm', search);

    const endpoint = cfg.jellyfin_user_id
      ? `${cfg.server_url}/Users/${encodeURIComponent(cfg.jellyfin_user_id)}/Items?${params.toString()}`
      : `${cfg.server_url}/Items?${params.toString()}`;

    const jfRes = await fetch(endpoint, {
      headers: jfAuthHeaders(cfg.api_key),
      signal: AbortSignal.timeout(10000)
    });
    if (!jfRes.ok) {
      return res.status(502).json({ error: `Jellyfin error (${jfRes.status}).` });
    }
    const data = await jfRes.json();
    return res.status(200).json({
      items: (data.Items || []).map(formatJellyfinItem)
    });
  } catch (err) {
    return next(err);
  }
});

jellyfinRouter.get('/shows/:seriesId/episodes', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(400).json({ error: 'Jellyfin is not connected.' });

    const params = new URLSearchParams({
      Fields: 'Overview,RunTimeTicks,SeasonName,MediaStreams,Container'
    });
    if (cfg.jellyfin_user_id) params.set('UserId', cfg.jellyfin_user_id);

    const jfRes = await fetch(
      `${cfg.server_url}/Shows/${encodeURIComponent(req.params.seriesId)}/Episodes?${params.toString()}`,
      {
        headers: jfAuthHeaders(cfg.api_key),
        signal: AbortSignal.timeout(10000)
      }
    );
    if (!jfRes.ok) {
      return res.status(502).json({ error: `Jellyfin error (${jfRes.status}).` });
    }
    const data = await jfRes.json();
    return res.status(200).json({
      episodes: (data.Items || []).map(formatJellyfinItem)
    });
  } catch (err) {
    return next(err);
  }
});

jellyfinRouter.get('/art/:itemId', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(404).end();
    const kind = req.query.kind === 'Backdrop' ? 'Backdrop' : 'Primary';
    const maxWidth = kind === 'Backdrop' ? 1280 : 480;
    const jfRes = await fetch(
      `${cfg.server_url}/Items/${encodeURIComponent(req.params.itemId)}/Images/${kind}?maxWidth=${maxWidth}`,
      { headers: jfAuthHeaders(cfg.api_key), signal: AbortSignal.timeout(6000) }
    );
    if (!jfRes.ok) return res.status(404).end();
    res.setHeader('Content-Type', jfRes.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    if (jfRes.body) return Readable.fromWeb(jfRes.body).pipe(res);
    return res.status(200).send(Buffer.from(await jfRes.arrayBuffer()));
  } catch (err) {
    return next(err);
  }
});

jellyfinRouter.get('/video/:itemId', async (req, res, next) => {
  try {
    const cfg = await getJellyfinConfig();
    if (!cfg) return res.status(404).end();
    const transcode = req.query.transcode === '1';

    const headers = jfAuthHeaders(cfg.api_key);
    if (req.headers.range && !transcode) {
      headers.Range = req.headers.range;
    }

    const url = transcode
      ? `${cfg.server_url}/Videos/${encodeURIComponent(req.params.itemId)}/stream.mp4?VideoCodec=h264&AudioCodec=aac&TranscodingMaxAudioChannels=2&AudioSampleRate=48000&VideoBitrate=4500000&AudioBitrate=192000&MaxWidth=1280&CopyTimestamps=true`
      : `${cfg.server_url}/Videos/${encodeURIComponent(req.params.itemId)}/stream?static=true`;

    const jfRes = await fetch(url, { headers });
    if (!jfRes.ok && jfRes.status !== 206) {
      return res.status(jfRes.status).end();
    }

    res.status(jfRes.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = jfRes.headers.get(h);
      if (val) res.setHeader(h, val);
    }

    if (jfRes.body) {
      const nodeStream = Readable.fromWeb(jfRes.body);
      req.on('close', () => nodeStream.destroy());
      return nodeStream.pipe(res);
    }
    return res.send(Buffer.from(await jfRes.arrayBuffer()));
  } catch (err) {
    return next(err);
  }
});
