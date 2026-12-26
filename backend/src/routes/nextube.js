import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';

export const nextubeRouter = Router();

nextubeRouter.use(requireAuth);

export const NEXTUBE_TOPICS = [
  { id: 'trending', label: 'Trending', query: 'popular trending videos today' },
  { id: 'tech', label: 'Tech & AI', query: 'technology ai gadget review' },
  { id: 'science', label: 'Science', query: 'science space documentary explained' },
  { id: 'coding', label: 'Coding', query: 'software engineering web dev tutorial' },
  { id: 'gaming', label: 'Gaming', query: 'gaming highlights walkthrough' },
  { id: 'cinema', label: 'Movies & Trailers', query: 'movie trailer breakdown cinema' },
  { id: 'comedy', label: 'Comedy', query: 'standup comedy funny clips' },
  { id: 'travel', label: 'Travel & Vlogs', query: 'travel vlog cinematic exploration' },
  { id: 'fitness', label: 'Fitness', query: 'fitness workout nutrition guide' },
  { id: 'podcast', label: 'Podcasts', query: 'interesting podcast interview clips' }
];

const YT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9'
};

function cleanStr(val, max = 220) {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(id.trim());
}

function parseDurationToSec(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseIsoDurationToSec(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

function formatSecToText(sec) {
  if (!sec || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function extractVideosFromYtInitialData(data, topic = 'general', forceShort = false, limit = 20) {
  const results = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== 'object' || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    // Modern YouTube Shorts card (shortsLockupViewModel)
    const sl = node.shortsLockupViewModel;
    if (sl) {
      const vid =
        sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
        (typeof sl.entityId === 'string' && sl.entityId.startsWith('shorts-shelf-item-')
          ? sl.entityId.replace('shorts-shelf-item-', '').trim()
          : '');
      if (isValidVideoId(vid) && !seen.has(vid)) {
        seen.add(vid);
        const title =
          sl.overlayMetadata?.primaryText?.content ||
          sl.accessibilityText ||
          'YouTube Short';
        const sources = sl.thumbnail?.sources || sl.thumbnailViewModel?.thumbnailViewModel?.image?.sources || [];
        const thumbUrl =
          sources[sources.length - 1]?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        results.push({
          videoId: vid,
          title: cleanStr(title, 180),
          channelId: '',
          channelTitle: 'YouTube Shorts',
          thumbnailUrl: cleanStr(thumbUrl, 400),
          durationText: '0:45',
          durationSec: 45,
          isShort: true,
          topic
        });
        return;
      }
    }

    // Legacy Shorts reel item
    const reel = node.reelItemRenderer;
    if (reel && reel.videoId && !seen.has(reel.videoId)) {
      seen.add(reel.videoId);
      const title = reel.headline?.simpleText || 'YouTube Short';
      const thumbs = reel.thumbnail?.thumbnails || [];
      results.push({
        videoId: reel.videoId,
        title: cleanStr(title, 180),
        channelId: '',
        channelTitle: 'YouTube Shorts',
        thumbnailUrl: cleanStr(thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${reel.videoId}/hqdefault.jpg`, 400),
        durationText: '0:45',
        durationSec: 45,
        isShort: true,
        topic
      });
      return;
    }

    const vr = node.videoRenderer;
    if (vr && vr.videoId && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const title =
        vr.title?.runs?.map((r) => r.text).join('') ||
        vr.title?.simpleText ||
        'Untitled Video';
      const channelTitle =
        vr.ownerText?.runs?.map((r) => r.text).join('') ||
        vr.longBylineText?.runs?.map((r) => r.text).join('') ||
        'YouTube';
      const channelId =
        vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const thumbs = vr.thumbnail?.thumbnails || [];
      const thumbnailUrl =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
      const durationText = vr.lengthText?.simpleText || '';
      if (durationText === 'LIVE') return;
      const durationSec = parseDurationToSec(durationText);
      const isShort =
        forceShort ||
        (durationSec > 0 && durationSec <= 65) ||
        /#shorts\b/i.test(title);
      results.push({
        videoId: vr.videoId,
        title: cleanStr(title, 180),
        channelId: cleanStr(channelId, 80),
        channelTitle: cleanStr(channelTitle, 120),
        thumbnailUrl: cleanStr(thumbnailUrl, 400),
        durationText: cleanStr(durationText, 24),
        durationSec,
        isShort,
        topic
      });
      return;
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

async function fetchYouTubeVideos(query, { topic = 'general', mode = 'all' } = {}) {
  const apiKey = process.env.YOUTUBE_API_KEY || '';
  const searchQuery = mode === 'shorts' && !/#?shorts\b/i.test(query) ? `${query} #shorts` : query;

  if (apiKey) {
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('videoEmbeddable', 'true');
      url.searchParams.set('maxResults', '18');
      url.searchParams.set('q', searchQuery);
      if (mode === 'shorts') url.searchParams.set('videoDuration', 'short');
      url.searchParams.set('key', apiKey);

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
      if (resp.ok) {
        const json = await resp.json();
        const ids = (json.items || []).map((i) => i?.id?.videoId).filter(Boolean);
        if (ids.length > 0) {
          // Batch fetch contentDetails & statistics (costs only 1 quota unit!)
          const detUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
          detUrl.searchParams.set('part', 'snippet,contentDetails,statistics');
          detUrl.searchParams.set('id', ids.join(','));
          detUrl.searchParams.set('key', apiKey);
          const detResp = await fetch(detUrl.toString(), { signal: AbortSignal.timeout(8000) });
          if (detResp.ok) {
            const detJson = await detResp.json();
            return (detJson.items || []).map((v) => {
              const sec = parseIsoDurationToSec(v.contentDetails?.duration || '');
              const title = cleanStr(v.snippet?.title || 'Untitled Video', 180);
              const isShort = mode === 'shorts' || (sec > 0 && sec <= 65) || /#shorts\b/i.test(title);
              return {
                videoId: v.id,
                title,
                channelId: cleanStr(v.snippet?.channelId || '', 80),
                channelTitle: cleanStr(v.snippet?.channelTitle || 'YouTube', 120),
                thumbnailUrl:
                  v.snippet?.thumbnails?.high?.url ||
                  v.snippet?.thumbnails?.medium?.url ||
                  `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
                durationText: formatSecToText(sec),
                durationSec: sec,
                isShort,
                topic,
                viewCount: Number(v.statistics?.viewCount || 0),
                publishedAt: v.snippet?.publishedAt || null
              };
            });
          }
        }
      }
    } catch (err) {
      console.warn('YouTube Data API fallback triggered:', err.message);
    }
  }

  // Zero-config fallback: YouTube search HTML ytInitialData
  const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
  const resp = await fetch(ytUrl, {
    headers: YT_HEADERS,
    signal: AbortSignal.timeout(9000)
  });
  if (!resp.ok) {
    throw new Error(`YouTube discovery failed (${resp.status})`);
  }
  const html = await resp.text();
  const match =
    html.match(/var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{.*?\});\s*<\/script>/s);
  if (!match) {
    throw new Error('Could not parse YouTube video results');
  }
  const initialData = JSON.parse(match[1]);
  return extractVideosFromYtInitialData(initialData, topic, mode === 'shorts', 20);
}

async function cacheVideosAndQuery(cacheKey, videos) {
  if (!videos || videos.length === 0) return;
  for (const v of videos) {
    await pool.query(
      `INSERT INTO nextube_videos
         (video_id, title, channel_id, channel_title, thumbnail_url, duration_text, duration_sec, is_short, topic, view_count, published_at, cached_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (video_id) DO UPDATE
       SET title = EXCLUDED.title,
           channel_id = COALESCE(NULLIF(EXCLUDED.channel_id, ''), nextube_videos.channel_id),
           channel_title = EXCLUDED.channel_title,
           thumbnail_url = EXCLUDED.thumbnail_url,
           duration_text = COALESCE(NULLIF(EXCLUDED.duration_text, ''), nextube_videos.duration_text),
           duration_sec = GREATEST(EXCLUDED.duration_sec, nextube_videos.duration_sec),
           is_short = EXCLUDED.is_short,
           topic = EXCLUDED.topic,
           view_count = GREATEST(EXCLUDED.view_count, nextube_videos.view_count),
           cached_at = NOW()`,
      [
        v.videoId,
        v.title,
        v.channelId || '',
        v.channelTitle || 'YouTube',
        v.thumbnailUrl || '',
        v.durationText || '',
        v.durationSec || 0,
        Boolean(v.isShort),
        v.topic || 'general',
        v.viewCount || 0,
        v.publishedAt || null
      ]
    );
  }
  await pool.query(
    `INSERT INTO nextube_query_cache (cache_key, video_ids, fetched_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (cache_key) DO UPDATE
     SET video_ids = EXCLUDED.video_ids, fetched_at = NOW()`,
    [cacheKey, JSON.stringify(videos.map((v) => v.videoId))]
  );
}

async function getCachedVideos(cacheKey, maxAgeHours = 3) {
  const { rows } = await pool.query(
    `SELECT video_ids FROM nextube_query_cache
     WHERE cache_key = $1 AND fetched_at > NOW() - ($2 || ' hours')::interval`,
    [cacheKey, String(maxAgeHours)]
  );
  if (!rows.length || !Array.isArray(rows[0].video_ids) || rows[0].video_ids.length === 0) {
    return null;
  }
  const ids = rows[0].video_ids;
  const { rows: vids } = await pool.query(
    `SELECT video_id AS "videoId", title, channel_id AS "channelId", channel_title AS "channelTitle",
            thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", duration_sec AS "durationSec",
            is_short AS "isShort", topic, view_count AS "viewCount", published_at AS "publishedAt"
     FROM nextube_videos
     WHERE video_id = ANY($1::text[]) AND is_unavailable = FALSE`,
    [ids]
  );
  const byId = new Map(vids.map((v) => [v.videoId, v]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

nextubeRouter.get('/topics', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT topic, score, explicit_selected AS "explicitSelected"
       FROM nextube_user_interests
       WHERE user_id = $1
       ORDER BY score DESC`,
      [req.user.id]
    );
    return res.json({ topics: NEXTUBE_TOPICS, interests: rows });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.put('/interests', async (req, res, next) => {
  const topics = Array.isArray(req.body?.topics)
    ? req.body.topics.map((t) => cleanStr(t, 40)).filter(Boolean)
    : [];
  try {
    await pool.query(
      `UPDATE nextube_user_interests SET explicit_selected = FALSE WHERE user_id = $1`,
      [req.user.id]
    );
    for (const topic of topics) {
      await pool.query(
        `INSERT INTO nextube_user_interests (user_id, topic, score, explicit_selected, updated_at)
         VALUES ($1, $2, 5, TRUE, NOW())
         ON CONFLICT (user_id, topic) DO UPDATE
         SET explicit_selected = TRUE,
             score = GREATEST(nextube_user_interests.score, 5),
             updated_at = NOW()`,
        [req.user.id, topic]
      );
    }
    return res.json({ ok: true, topics });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.get('/discover', async (req, res) => {
  const topicId = cleanStr(req.query?.topic, 40) || 'trending';
  const mode = ['all', 'videos', 'shorts'].includes(req.query?.mode) ? req.query.mode : 'all';
  const topicObj = NEXTUBE_TOPICS.find((t) => t.id === topicId) || NEXTUBE_TOPICS[0];
  const cacheKey = `discover:${topicObj.id}:${mode}`;

  try {
    const cached = await getCachedVideos(cacheKey, 3);
    if (cached && cached.length > 0) {
      return res.json({ items: cached, topic: topicObj.id, mode, fromCache: true });
    }
    const fresh = await fetchYouTubeVideos(topicObj.query, { topic: topicObj.id, mode });
    await cacheVideosAndQuery(cacheKey, fresh);
    return res.json({ items: fresh, topic: topicObj.id, mode, fromCache: false });
  } catch (err) {
    console.error('Nextube discover error:', err.message);
    // Fallback to any previously cached videos for this topic
    const { rows: fallback } = await pool.query(
      `SELECT video_id AS "videoId", title, channel_id AS "channelId", channel_title AS "channelTitle",
              thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", duration_sec AS "durationSec",
              is_short AS "isShort", topic, view_count AS "viewCount"
       FROM nextube_videos
       WHERE is_unavailable = FALSE AND ($1 = 'trending' OR topic = $1)
       ORDER BY cached_at DESC
       LIMIT 20`,
      [topicObj.id]
    );
    if (fallback.length > 0) {
      return res.json({ items: fallback, topic: topicObj.id, mode, fromCache: true });
    }
    return res.status(502).json({ error: 'Could not load Nextube discovery feed right now.' });
  }
});

nextubeRouter.get('/search', async (req, res) => {
  const q = cleanStr(req.query?.q, 120);
  const mode = ['all', 'videos', 'shorts'].includes(req.query?.mode) ? req.query.mode : 'all';
  if (!q) {
    return res.status(400).json({ error: 'Search query is required.' });
  }
  const cacheKey = `search:${mode}:${q.toLowerCase()}`;
  try {
    let cached = null;
    try {
      cached = await getCachedVideos(cacheKey, 6);
    } catch (cacheErr) {
      console.warn('Nextube cache read skipped:', cacheErr.message);
    }
    if (cached && cached.length > 0) {
      return res.json({ items: cached, query: q, mode, fromCache: true });
    }
    let fresh = await fetchYouTubeVideos(q, { topic: 'search', mode });
    if ((!fresh || fresh.length === 0) && mode === 'shorts') {
      // Retry without #shorts restriction so we never return an empty Shorts feed
      fresh = await fetchYouTubeVideos(q.replace(/#?shorts\b/gi, '').trim() || 'trending shorts', { topic: 'search', mode: 'all' });
    }
    if (fresh && fresh.length > 0) {
      cacheVideosAndQuery(cacheKey, fresh).catch((e) =>
        console.warn('Nextube cache write skipped:', e.message)
      );
    }
    return res.json({ items: fresh || [], query: q, mode, fromCache: false });
  } catch (err) {
    console.error('Nextube search error:', err.message);
    // Final fallback: serve any cached videos from Postgres so Shorts tab never goes blank
    try {
      const { rows: fallback } = await pool.query(
        `SELECT video_id AS "videoId", title, channel_id AS "channelId", channel_title AS "channelTitle",
                thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", duration_sec AS "durationSec",
                is_short AS "isShort", topic, view_count AS "viewCount"
         FROM nextube_videos
         WHERE is_unavailable = FALSE
         ORDER BY (CASE WHEN is_short THEN 0 ELSE 1 END), cached_at DESC
         LIMIT 20`
      );
      if (fallback.length > 0) {
        return res.json({ items: fallback, query: q, mode, fromCache: true, fallback: true });
      }
    } catch {}
    return res.status(502).json({ error: 'Could not search YouTube right now: ' + err.message });
  }
});

nextubeRouter.post('/unavailable', async (req, res, next) => {
  const videoId = cleanStr(req.body?.videoId, 20);
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Valid videoId is required.' });
  }
  try {
    await pool.query(
      `UPDATE nextube_videos SET is_unavailable = TRUE WHERE video_id = $1`,
      [videoId]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.get('/preferences', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT video_player_mode FROM nextube_preferences WHERE user_id = $1`,
      [req.user.id]
    );
    return res.json({ videoPlayerMode: rows[0]?.video_player_mode || 'nextube' });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.put('/preferences', async (req, res, next) => {
  const videoPlayerMode = req.body?.videoPlayerMode === 'inline' ? 'inline' : 'nextube';
  try {
    await pool.query(
      `INSERT INTO nextube_preferences (user_id, video_player_mode, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET video_player_mode = EXCLUDED.video_player_mode, updated_at = NOW()`,
      [req.user.id, videoPlayerMode]
    );
    return res.json({ videoPlayerMode });
  } catch (err) {
    return next(err);
  }
});


nextubeRouter.post('/interact', async (req, res, next) => {
  const videoId = cleanStr(req.body?.videoId, 20);
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: 'Valid videoId is required.' });
  }
  const watchSec = Math.max(0, Math.min(86400, Number(req.body?.watchSec) || 0));
  const completed = Boolean(req.body?.completed);
  const skipped = Boolean(req.body?.skipped);
  const liked = req.body?.liked;
  const notInterested = req.body?.notInterested;

  try {
    const { rows: vidRows } = await pool.query(
      `SELECT topic FROM nextube_videos WHERE video_id = $1`,
      [videoId]
    );
    const topic = vidRows[0]?.topic || 'general';

    if (watchSec > 0 || completed || skipped) {
      await pool.query(
        `INSERT INTO nextube_history (user_id, video_id, watch_sec, completed, skipped, watched_at)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [req.user.id, videoId, Math.round(watchSec), completed, skipped]
      );
    }

    if (typeof liked === 'boolean' || typeof notInterested === 'boolean') {
      await pool.query(
        `INSERT INTO nextube_saved_videos (user_id, video_id, liked, not_interested, saved_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id, video_id) DO UPDATE
         SET liked = COALESCE($5, nextube_saved_videos.liked),
             not_interested = COALESCE($6, nextube_saved_videos.not_interested),
             saved_at = NOW()`,
        [
          req.user.id,
          videoId,
          typeof liked === 'boolean' ? liked : false,
          typeof notInterested === 'boolean' ? notInterested : false,
          typeof liked === 'boolean' ? liked : null,
          typeof notInterested === 'boolean' ? notInterested : null
        ]
      );
    }

    let delta = 0;
    if (completed) delta += 2.5;
    if (skipped) delta -= 1.5;
    if (liked === true) delta += 3.0;
    if (notInterested === true) delta -= 5.0;

    if (delta !== 0 && topic && topic !== 'search') {
      await pool.query(
        `INSERT INTO nextube_user_interests (user_id, topic, score, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (user_id, topic) DO UPDATE
         SET score = GREATEST(-20, LEAST(100, nextube_user_interests.score + $3)),
             updated_at = NOW()`,
        [req.user.id, topic, delta]
      );
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.post('/follow', async (req, res, next) => {
  const channelId = cleanStr(req.body?.channelId, 80) || cleanStr(req.body?.channelTitle, 80);
  const channelTitle = cleanStr(req.body?.channelTitle, 120) || 'Channel';
  if (!channelId) {
    return res.status(400).json({ error: 'channelId is required.' });
  }
  try {
    await pool.query(
      `INSERT INTO nextube_followed_channels (user_id, channel_id, channel_title, followed_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, channel_id) DO UPDATE SET channel_title = EXCLUDED.channel_title`,
      [req.user.id, channelId, channelTitle]
    );
    return res.status(201).json({ ok: true, channelId });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.delete('/follow/:channelId', async (req, res, next) => {
  const channelId = cleanStr(req.params.channelId, 80);
  try {
    await pool.query(
      `DELETE FROM nextube_followed_channels WHERE user_id = $1 AND channel_id = $2`,
      [req.user.id, channelId]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nextubeRouter.get('/library', async (req, res, next) => {
  try {
    const [savedRes, histRes, folRes] = await Promise.all([
      pool.query(
        `SELECT v.video_id AS "videoId", v.title, v.channel_id AS "channelId", v.channel_title AS "channelTitle",
                v.thumbnail_url AS "thumbnailUrl", v.duration_text AS "durationText", v.duration_sec AS "durationSec",
                v.is_short AS "isShort", v.topic, s.liked, s.saved_at AS "savedAt"
         FROM nextube_saved_videos s
         JOIN nextube_videos v ON v.video_id = s.video_id
         WHERE s.user_id = $1 AND s.liked = TRUE AND s.not_interested = FALSE AND v.is_unavailable = FALSE
         ORDER BY s.saved_at DESC
         LIMIT 50`,
        [req.user.id]
      ),
      pool.query(
        `SELECT v.video_id AS "videoId", v.title, v.channel_id AS "channelId", v.channel_title AS "channelTitle",
                v.thumbnail_url AS "thumbnailUrl", v.duration_text AS "durationText", v.duration_sec AS "durationSec",
                v.is_short AS "isShort", v.topic, h.watch_sec AS "watchSec", h.completed, h.watched_at AS "watchedAt"
         FROM nextube_history h
         JOIN nextube_videos v ON v.video_id = h.video_id
         WHERE h.user_id = $1 AND v.is_unavailable = FALSE
         ORDER BY h.watched_at DESC
         LIMIT 50`,
        [req.user.id]
      ),
      pool.query(
        `SELECT channel_id AS "channelId", channel_title AS "channelTitle", followed_at AS "followedAt"
         FROM nextube_followed_channels
         WHERE user_id = $1
         ORDER BY followed_at DESC`,
        [req.user.id]
      )
    ]);

    return res.json({
      saved: savedRes.rows,
      history: histRes.rows,
      followed: folRes.rows
    });
  } catch (err) {
    return next(err);
  }
});


nextubeRouter.get('/home', async (req, res, next) => {
  try {
    const [intRes, folRes, histRes, savedRes] = await Promise.all([
      pool.query(
        `SELECT topic, score, explicit_selected AS "explicitSelected"
         FROM nextube_user_interests
         WHERE user_id = $1
         ORDER BY score DESC`,
        [req.user.id]
      ),
      pool.query(
        `SELECT channel_id AS "channelId", channel_title AS "channelTitle"
         FROM nextube_followed_channels
         WHERE user_id = $1`,
        [req.user.id]
      ),
      pool.query(
        `SELECT video_id AS "videoId", MAX(watched_at) AS "lastWatched"
         FROM nextube_history
         WHERE user_id = $1 AND watched_at > NOW() - INTERVAL '7 days'
         GROUP BY video_id`,
        [req.user.id]
      ),
      pool.query(
        `SELECT video_id AS "videoId", liked, not_interested AS "notInterested"
         FROM nextube_saved_videos
         WHERE user_id = $1`,
        [req.user.id]
      )
    ]);

    const interests = intRes.rows;
    const followedSet = new Set(folRes.rows.map((c) => c.channelId));
    const followedNames = new Set(folRes.rows.map((c) => c.channelTitle));
    const watchedSet = new Set(histRes.rows.map((h) => h.videoId));
    const blockedSet = new Set(savedRes.rows.filter((s) => s.notInterested).map((s) => s.videoId));

    const interestMap = new Map(interests.map((i) => [i.topic, Number(i.score) || 0]));
    const topTopics = interests.filter((i) => i.score > 0).slice(0, 3).map((i) => i.topic);
    if (topTopics.length === 0) topTopics.push('trending', 'tech');

    // Pick 1 exploration topic outside user's top topics
    const exploreCandidates = NEXTUBE_TOPICS.map((t) => t.id).filter((id) => !topTopics.includes(id));
    const exploreTopic = exploreCandidates[Math.floor(Math.random() * exploreCandidates.length)] || 'science';
    const seedTopics = [...new Set([...topTopics, exploreTopic])];

    // Ensure each seed topic has cached candidates
    for (const tId of seedTopics) {
      const cacheKey = `discover:${tId}:all`;
      const existing = await getCachedVideos(cacheKey, 6);
      if (!existing || existing.length === 0) {
        const topicObj = NEXTUBE_TOPICS.find((t) => t.id === tId);
        if (topicObj) {
          try {
            const fresh = await fetchYouTubeVideos(topicObj.query, { topic: tId, mode: 'all' });
            await cacheVideosAndQuery(cacheKey, fresh);
          } catch {
            // Quota/network safe: continue with whatever is in DB
          }
        }
      }
    }

    const { rows: candidates } = await pool.query(
      `SELECT video_id AS "videoId", title, channel_id AS "channelId", channel_title AS "channelTitle",
              thumbnail_url AS "thumbnailUrl", duration_text AS "durationText", duration_sec AS "durationSec",
              is_short AS "isShort", topic, view_count AS "viewCount", published_at AS "publishedAt",
              cached_at AS "cachedAt"
       FROM nextube_videos
       WHERE is_unavailable = FALSE
       ORDER BY cached_at DESC
       LIMIT 160`
    );

    const maxScore = Math.max(5, ...Array.from(interestMap.values()));
    const nowMs = Date.now();

    const scored = candidates
      .filter((v) => !blockedSet.has(v.videoId))
      .map((v) => {
        const rawTopic = interestMap.get(v.topic) || 0;
        const topicMatch = Math.max(0, Math.min(1, rawTopic / maxScore));
        const isFollowed = followedSet.has(v.channelId) || followedNames.has(v.channelTitle);
        const channelAffinity = isFollowed ? 1 : 0;
        const ageHours = Math.max(1, (nowMs - new Date(v.publishedAt || v.cachedAt).getTime()) / 3600000);
        const freshness = Math.exp(-ageHours / (24 * 14));
        const engagement = Math.min(1, Math.log10(Number(v.viewCount || 0) + 10) / 7);
        const isExploration = !topTopics.includes(v.topic) ? 1 : 0;
        const watchedPenalty = watchedSet.has(v.videoId) ? -0.45 : 0;

        const totalScore =
          0.35 * topicMatch +
          0.25 * channelAffinity +
          0.15 * freshness +
          0.15 * engagement +
          0.10 * isExploration +
          watchedPenalty;

        let reason = 'Recommended';
        if (isFollowed) reason = 'Followed channel';
        else if (rawTopic >= 4) reason = `Because you like ${v.topic}`;
        else if (isExploration) reason = `Discover ${v.topic}`;

        return { ...v, _score: totalScore, reason };
      })
      .sort((a, b) => b._score - a._score);

    // Diversity reranker: max 2 consecutive from same channel or same topic
    const feed = [];
    const poolList = [...scored];
    while (poolList.length > 0 && feed.length < 24) {
      let pickedIdx = poolList.findIndex((cand) => {
        const n = feed.length;
        if (n >= 2) {
          const sameChan =
            feed[n - 1].channelTitle === cand.channelTitle &&
            feed[n - 2].channelTitle === cand.channelTitle;
          const sameTopic =
            feed[n - 1].topic === cand.topic &&
            feed[n - 2].topic === cand.topic;
          if (sameChan || sameTopic) return false;
        }
        return true;
      });
      if (pickedIdx === -1) pickedIdx = 0;
      const [picked] = poolList.splice(pickedIdx, 1);
      const { _score, ...clean } = picked;
      feed.push(clean);
    }

    return res.json({
      items: feed,
      hasExplicitInterests: interests.some((i) => i.explicitSelected),
      selectedTopics: interests.filter((i) => i.explicitSelected).map((i) => i.topic)
    });
  } catch (err) {
    return next(err);
  }
});
