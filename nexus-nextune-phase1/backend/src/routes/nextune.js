import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';

export const nextuneRouter = Router();

nextuneRouter.use(requireAuth);

function cleanStr(val, max = 200) {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(id.trim());
}

function extractVideosFromYtInitialData(data, limit = 20) {
  const results = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== 'object' || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const vr = node.videoRenderer;
    if (vr && vr.videoId && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const title =
        vr.title?.runs?.map((r) => r.text).join('') ||
        vr.title?.simpleText ||
        'Untitled Track';
      const artist =
        vr.ownerText?.runs?.map((r) => r.text).join('') ||
        vr.longBylineText?.runs?.map((r) => r.text).join('') ||
        'YouTube Music';
      const thumbs = vr.thumbnail?.thumbnails || [];
      const thumbnailUrl =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
      const durationText = vr.lengthText?.simpleText || '';
      if (durationText && durationText !== 'LIVE') {
        results.push({
          videoId: vr.videoId,
          title: cleanStr(title, 180),
          artist: cleanStr(artist.replace(/\s*-\s*Topic$/i, ''), 120),
          thumbnailUrl: cleanStr(thumbnailUrl, 400),
          durationText: cleanStr(durationText, 24)
        });
      }
      return;
    }
    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

async function searchYouTubeMusic(query) {
  const apiKey = process.env.YOUTUBE_API_KEY || '';
  const searchQuery = query.toLowerCase().includes('music') || query.toLowerCase().includes('song')
    ? query
    : `${query} song`;

  if (apiKey) {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('type', 'video');
    url.searchParams.set('videoCategoryId', '10');
    url.searchParams.set('maxResults', '20');
    url.searchParams.set('q', query);
    url.searchParams.set('key', apiKey);
    const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (resp.ok) {
      const json = await resp.json();
      const items = (json.items || [])
        .filter((it) => it?.id?.videoId)
        .map((it) => ({
          videoId: it.id.videoId,
          title: cleanStr(it.snippet?.title || 'Untitled Track', 180),
          artist: cleanStr((it.snippet?.channelTitle || 'YouTube Music').replace(/\s*-\s*Topic$/i, ''), 120),
          thumbnailUrl:
            it.snippet?.thumbnails?.high?.url ||
            it.snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${it.id.videoId}/hqdefault.jpg`,
          durationText: ''
        }));
      if (items.length > 0) return items;
    }
  }

  // Zero-config fallback: parse ytInitialData from YouTube search
  const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
  const resp = await fetch(ytUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!resp.ok) {
    throw new Error(`YouTube search returned ${resp.status}`);
  }
  const html = await resp.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!match) {
    throw new Error('Could not parse YouTube search results');
  }
  const initialData = JSON.parse(match[1]);
  return extractVideosFromYtInitialData(initialData, 20);
}

nextuneRouter.get('/preferences', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT active_player FROM nextune_preferences WHERE user_id = $1`,
      [req.user.id]
    );
    return res.json({ activePlayer: rows[0]?.active_player || 'original' });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.put('/preferences', async (req, res, next) => {
  const activePlayer = req.body?.activePlayer === 'nextune' ? 'nextune' : 'original';
  try {
    await pool.query(
      `INSERT INTO nextune_preferences (user_id, active_player, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET active_player = EXCLUDED.active_player, updated_at = NOW()`,
      [req.user.id, activePlayer]
    );
    return res.json({ activePlayer });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.get('/search', async (req, res) => {
  const q = cleanStr(req.query?.q, 120);
  if (!q) {
    return res.status(400).json({ error: 'Search query is required.' });
  }
  try {
    const items = await searchYouTubeMusic(q);
    return res.json({ items, query: q });
  } catch (err) {
    console.error('NexTune search error:', err.message);
    return res.status(502).json({ error: 'Could not search YouTube Music right now.' });
  }
});

nextuneRouter.get('/library', async (req, res, next) => {
  try {
    const [likedRes, plRes, histRes] = await Promise.all([
      pool.query(
        `SELECT video_id AS "videoId", title, artist, thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", liked_at AS "likedAt"
         FROM nextune_liked_tracks
         WHERE user_id = $1
         ORDER BY liked_at DESC`,
        [req.user.id]
      ),
      pool.query(
        `SELECT p.id, p.name, p.description, p.cover_url AS "coverUrl", p.created_at AS "createdAt",
                COALESCE(
                  json_agg(
                    json_build_object(
                      'id', pi.id,
                      'videoId', pi.video_id,
                      'title', pi.title,
                      'artist', pi.artist,
                      'thumbnailUrl', pi.thumbnail_url,
                      'durationText', pi.duration_text
                    ) ORDER BY pi.added_at DESC
                  ) FILTER (WHERE pi.id IS NOT NULL),
                  '[]'::json
                ) AS items
         FROM nextune_playlists p
         LEFT JOIN nextune_playlist_items pi ON pi.playlist_id = p.id
         WHERE p.user_id = $1
         GROUP BY p.id
         ORDER BY p.created_at DESC`,
        [req.user.id]
      ),
      pool.query(
        `SELECT id, video_id AS "videoId", title, artist, thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", played_at AS "playedAt"
         FROM nextune_history
         WHERE user_id = $1
         ORDER BY played_at DESC
         LIMIT 40`,
        [req.user.id]
      )
    ]);

    return res.json({
      liked: likedRes.rows,
      playlists: plRes.rows,
      history: histRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.post('/liked', async (req, res, next) => {
  const videoId = cleanStr(req.body?.videoId, 20);
  const title = cleanStr(req.body?.title, 180) || 'Untitled Track';
  const artist = cleanStr(req.body?.artist, 120) || 'YouTube Music';
  const thumbnailUrl = cleanStr(req.body?.thumbnailUrl, 400);
  const durationText = cleanStr(req.body?.durationText, 24);

  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Valid videoId is required.' });
  }
  try {
    await pool.query(
      `INSERT INTO nextune_liked_tracks (user_id, video_id, title, artist, thumbnail_url, duration_text, liked_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id, video_id) DO UPDATE
       SET title = EXCLUDED.title, artist = EXCLUDED.artist, thumbnail_url = EXCLUDED.thumbnail_url, duration_text = EXCLUDED.duration_text`,
      [req.user.id, videoId, title, artist, thumbnailUrl, durationText]
    );
    return res.status(201).json({ ok: true, videoId });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.delete('/liked/:videoId', async (req, res, next) => {
  const videoId = cleanStr(req.params.videoId, 20);
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Invalid videoId.' });
  }
  try {
    await pool.query(
      `DELETE FROM nextune_liked_tracks WHERE user_id = $1 AND video_id = $2`,
      [req.user.id, videoId]
    );
    return res.json({ ok: true, videoId });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.post('/history', async (req, res, next) => {
  const videoId = cleanStr(req.body?.videoId, 20);
  const title = cleanStr(req.body?.title, 180) || 'Untitled Track';
  const artist = cleanStr(req.body?.artist, 120) || 'YouTube Music';
  const thumbnailUrl = cleanStr(req.body?.thumbnailUrl, 400);
  const durationText = cleanStr(req.body?.durationText, 24);

  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Valid videoId is required.' });
  }
  try {
    await pool.query(
      `INSERT INTO nextune_history (user_id, video_id, title, artist, thumbnail_url, duration_text, played_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
      [req.user.id, videoId, title, artist, thumbnailUrl, durationText]
    );
    await pool.query(
      `DELETE FROM nextune_history
       WHERE user_id = $1
         AND id NOT IN (
           SELECT id FROM nextune_history WHERE user_id = $1 ORDER BY played_at DESC LIMIT 50
         )`,
      [req.user.id]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.post('/playlists', async (req, res, next) => {
  const name = cleanStr(req.body?.name, 80);
  const description = cleanStr(req.body?.description, 200);
  if (!name) {
    return res.status(400).json({ error: 'Playlist name is required.' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO nextune_playlists (user_id, name, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, cover_url AS "coverUrl", created_at AS "createdAt"`,
      [req.user.id, name, description]
    );
    return res.status(201).json({ playlist: { ...rows[0], items: [] } });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.post('/playlists/:id/items', async (req, res, next) => {
  const playlistId = req.params.id;
  const videoId = cleanStr(req.body?.videoId, 20);
  const title = cleanStr(req.body?.title, 180) || 'Untitled Track';
  const artist = cleanStr(req.body?.artist, 120) || 'YouTube Music';
  const thumbnailUrl = cleanStr(req.body?.thumbnailUrl, 400);
  const durationText = cleanStr(req.body?.durationText, 24);

  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Valid videoId is required.' });
  }
  try {
    const { rows: owned } = await pool.query(
      `SELECT id FROM nextune_playlists WHERE id = $1 AND user_id = $2`,
      [playlistId, req.user.id]
    );
    if (!owned.length) {
      return res.status(404).json({ error: 'Playlist not found.' });
    }
    await pool.query(
      `INSERT INTO nextune_playlist_items (playlist_id, video_id, title, artist, thumbnail_url, duration_text)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (playlist_id, video_id) DO NOTHING`,
      [playlistId, videoId, title, artist, thumbnailUrl, durationText]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nextuneRouter.delete('/playlists/:id', async (req, res, next) => {
  try {
    await pool.query(
      `DELETE FROM nextune_playlists WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
