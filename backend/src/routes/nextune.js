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

function isValidListId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{10,60}$/.test(id.trim());
}

const YT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9'
};

function extractSearchBundle(data, limit = 20) {
  const songs = [];
  const artists = [];
  const albums = [];
  const seenSongs = new Set();
  const seenArtists = new Set();
  const seenAlbums = new Set();

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const vr = node.videoRenderer;
    if (vr && vr.videoId && !seenSongs.has(vr.videoId) && songs.length < limit) {
      seenSongs.add(vr.videoId);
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
        songs.push({
          videoId: vr.videoId,
          title: cleanStr(title, 180),
          artist: cleanStr(artist.replace(/\s*-\s*Topic$/i, ''), 120),
          thumbnailUrl: cleanStr(thumbnailUrl, 400),
          durationText: cleanStr(durationText, 24)
        });
      }
      return;
    }

    const cr = node.channelRenderer;
    if (cr && cr.channelId && !seenArtists.has(cr.channelId) && artists.length < 10) {
      seenArtists.add(cr.channelId);
      const name =
        cr.title?.simpleText ||
        cr.title?.runs?.map((r) => r.text).join('') ||
        'Artist';
      const thumbs = cr.thumbnail?.thumbnails || [];
      let avatarUrl = thumbs[thumbs.length - 1]?.url || '';
      if (avatarUrl.startsWith('//')) avatarUrl = `https:${avatarUrl}`;
      const subText =
        cr.subscriberCountText?.simpleText ||
        cr.videoCountText?.runs?.map((r) => r.text).join('') ||
        'Artist Channel';
      artists.push({
        channelId: cr.channelId,
        name: cleanStr(name.replace(/\s*-\s*Topic$/i, ''), 120),
        avatarUrl: cleanStr(avatarUrl, 400),
        subtitle: cleanStr(subText, 80)
      });
      return;
    }

    const pr = node.playlistRenderer || node.lockupViewModel;
    if (node.playlistRenderer && node.playlistRenderer.playlistId && !seenAlbums.has(node.playlistRenderer.playlistId) && albums.length < 12) {
      const p = node.playlistRenderer;
      seenAlbums.add(p.playlistId);
      const title =
        p.title?.simpleText ||
        p.title?.runs?.map((r) => r.text).join('') ||
        'Album / Playlist';
      const thumbs = p.thumbnails?.[0]?.thumbnails || p.thumbnail?.thumbnails || [];
      const coverUrl = thumbs[thumbs.length - 1]?.url || '';
      const countText = p.videoCount ? `${p.videoCount} tracks` : 'Album / Mix';
      const byline =
        p.shortBylineText?.runs?.map((r) => r.text).join('') ||
        p.longBylineText?.runs?.map((r) => r.text).join('') ||
        'YouTube Music';
      albums.push({
        listId: p.playlistId,
        title: cleanStr(title, 180),
        artist: cleanStr(byline.replace(/\s*-\s*Topic$/i, ''), 120),
        coverUrl: cleanStr(coverUrl, 400),
        trackCountText: cleanStr(countText, 40)
      });
      return;
    }

    if (pr && node.lockupViewModel?.contentId && node.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' && !seenAlbums.has(node.lockupViewModel.contentId) && albums.length < 12) {
      const lm = node.lockupViewModel;
      seenAlbums.add(lm.contentId);
      const title = lm.metadata?.lockupMetadataViewModel?.title?.content || 'Album / Playlist';
      const imgSources = lm.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources || [];
      const coverUrl = imgSources[imgSources.length - 1]?.url || '';
      albums.push({
        listId: lm.contentId,
        title: cleanStr(title, 180),
        artist: 'YouTube Music',
        coverUrl: cleanStr(coverUrl, 400),
        trackCountText: 'Album / Playlist'
      });
      return;
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return { songs, artists, albums };
}

function extractPlaylistTracks(data, limit = 40) {
  const tracks = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== 'object' || tracks.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const pvr = node.playlistVideoRenderer;
    if (pvr && pvr.videoId && !seen.has(pvr.videoId)) {
      seen.add(pvr.videoId);
      const title =
        pvr.title?.runs?.map((r) => r.text).join('') ||
        pvr.title?.simpleText ||
        'Untitled Track';
      const artist =
        pvr.shortBylineText?.runs?.map((r) => r.text).join('') ||
        'YouTube Music';
      const thumbs = pvr.thumbnail?.thumbnails || [];
      const thumbnailUrl =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${pvr.videoId}/hqdefault.jpg`;
      const durationText = pvr.lengthText?.simpleText || '';
      tracks.push({
        videoId: pvr.videoId,
        title: cleanStr(title, 180),
        artist: cleanStr(artist.replace(/\s*-\s*Topic$/i, ''), 120),
        thumbnailUrl: cleanStr(thumbnailUrl, 400),
        durationText: cleanStr(durationText, 24)
      });
      return;
    }
    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return tracks;
}

async function searchYouTubeMusic(query, type = 'all') {
  const apiKey = process.env.YOUTUBE_API_KEY || '';
  const lower = query.toLowerCase();
  const suffix =
    type === 'albums'
      ? ' full album playlist'
      : type === 'artists'
        ? ' official artist'
        : lower.includes('music') || lower.includes('song') || lower.includes('album')
          ? ''
          : ' song';
  const searchQuery = `${query}${suffix}`.trim();

  if (apiKey && (type === 'songs' || type === 'all')) {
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
      if (items.length > 0 && type === 'songs') {
        return { items, artists: [], albums: [] };
      }
    }
  }

  const spParam = type === 'albums' ? '&sp=EgIQAw%253D%253D' : '';
  const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}${spParam}`;
  const resp = await fetch(ytUrl, {
    headers: YT_HEADERS,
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
  const bundle = extractSearchBundle(initialData, 20);
  return { items: bundle.songs, artists: bundle.artists, albums: bundle.albums };
}

nextuneRouter.get('/preferences', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT active_player FROM nextune_preferences WHERE user_id = $1`,
      [req.user.id]
    );
    return res.json({ activePlayer: rows[0]?.active_player || 'nextune' });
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
  const type = ['all', 'songs', 'artists', 'albums'].includes(req.query?.type)
    ? req.query.type
    : 'all';
  if (!q) {
    return res.status(400).json({ error: 'Search query is required.' });
  }
  try {
    const bundle = await searchYouTubeMusic(q, type);
    return res.json({ ...bundle, query: q, type });
  } catch (err) {
    console.error('NexTune search error:', err.message);
    return res.status(502).json({ error: 'Could not search YouTube Music right now.' });
  }
});

nextuneRouter.get('/album-tracks', async (req, res) => {
  const listId = cleanStr(req.query?.listId, 60);
  if (!isValidListId(listId)) {
    return res.status(400).json({ error: 'Valid listId is required.' });
  }
  try {
    const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`;
    const resp = await fetch(ytUrl, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(9000)
    });
    if (!resp.ok) {
      throw new Error(`Playlist fetch failed (${resp.status})`);
    }
    const html = await resp.text();
    const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (!match) {
      throw new Error('Could not parse album tracks');
    }
    const initialData = JSON.parse(match[1]);
    const items = extractPlaylistTracks(initialData, 40);
    return res.json({ listId, items });
  } catch (err) {
    console.error('NexTune album-tracks error:', err.message);
    return res.status(502).json({ error: 'Could not load album tracks right now.' });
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


nextuneRouter.post('/playlists/import-from-music', async (req, res, next) => {
  const musicPlaylistId = String(req.body?.musicPlaylistId || '').trim();
  if (!musicPlaylistId) {
    return res.status(400).json({ error: 'musicPlaylistId is required.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: plRows } = await client.query(
      `SELECT id, name FROM music_playlists WHERE id = $1 LIMIT 1`,
      [musicPlaylistId]
    );
    const srcPl = plRows[0];
    if (!srcPl) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Manual playlist not found.' });
    }

    const { rows: items } = await client.query(
      `SELECT pi.title, pi.artist, pi.cover_url, pi.youtube_video_id,
              t.youtube_video_id AS track_yt_id, t.title AS track_title, t.artist AS track_artist
       FROM music_playlist_items pi
       LEFT JOIN music_tracks t ON t.id = pi.track_id
       WHERE pi.playlist_id = $1
       ORDER BY pi.position ASC, pi.created_at ASC`,
      [musicPlaylistId]
    );

    const { rows: existingNt } = await client.query(
      `SELECT id, name, description, created_at FROM nextune_playlists WHERE user_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
      [req.user.id, srcPl.name]
    );
    let targetPl = existingNt[0];
    if (!targetPl) {
      const { rows: created } = await client.query(
        `INSERT INTO nextune_playlists (user_id, name, description)
         VALUES ($1, $2, 'Imported from Original Player')
         RETURNING id, name, description, created_at`,
        [req.user.id, srcPl.name]
      );
      targetPl = created[0];
    }

    let importedCount = 0;
    let skippedCount = 0;
    for (const it of items) {
      const vid = it.youtube_video_id || it.track_yt_id;
      if (!vid) {
        skippedCount += 1;
        continue;
      }
      const title = (it.title || it.track_title || 'Untitled Track').slice(0, 220);
      const artist = (it.artist || it.track_artist || 'YouTube Music').slice(0, 180);
      const thumb = it.cover_url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
      await client.query(
        `INSERT INTO nextune_playlist_items (playlist_id, video_id, title, artist, thumbnail_url, duration_text)
         VALUES ($1, $2, $3, $4, $5, '')
         ON CONFLICT (playlist_id, video_id) DO NOTHING`,
        [targetPl.id, vid, title, artist, thumb]
      );
      importedCount += 1;
    }

    await client.query('COMMIT');
    return res.status(200).json({ ok: true, playlist: targetPl, importedCount, skippedCount });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});
