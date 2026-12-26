import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId, getPairUserIds } from '../utils/partner.js';

export const reelsRouter = Router();
reelsRouter.use(requireMessagingUser);

const VALID_CATEGORIES = new Set([
  'funny', 'music', 'travel', 'study', 'coding', 'food', 'love', 'edits', 'other'
]);

let schemaReady = false;
async function ensureReelsSchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS nexus_reels (
      id BIGSERIAL PRIMARY KEY,
      url TEXT NOT NULL,
      shortcode TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'other',
      tags TEXT[] NOT NULL DEFAULT '{}',
      added_by UUID NOT NULL,
      added_by_name TEXT NOT NULL DEFAULT '',
      likes_count INT NOT NULL DEFAULT 0,
      watched_count INT NOT NULL DEFAULT 0,
      is_favorite BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_nexus_reels_created_at ON nexus_reels (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_nexus_reels_shortcode ON nexus_reels (shortcode);
  `);
  schemaReady = true;
}

function parseInstagramUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let u;
  try {
    u = new URL(s.startsWith('http') ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./i, '').toLowerCase();
  if (host !== 'instagram.com' && host !== 'm.instagram.com' && host !== 'instagr.am') return null;
  const match = u.pathname.match(/\/(reel|reels|p)\/([A-Za-z0-9_-]+)/i);
  if (!match) return null;
  const kind = match[1].toLowerCase() === 'p' ? 'p' : 'reel';
  const shortcode = match[2];
  return {
    shortcode,
    cleanUrl: `https://www.instagram.com/${kind}/${shortcode}/`
  };
}

function emitPair(req, event, payload) {
  const io = req.app.get('io');
  if (!io) return;
  const uid = req.user.id;
  io.to(`user:${uid}`).emit(event, payload);
  getPartnerId(uid).then((pid) => {
    if (pid) io.to(`user:${pid}`).emit(event, payload);
  }).catch(() => {});
}

// Compute Smart Suggestion Score from shared vault signals (honest local recommender!)
function scoreReels(rows, myUserId) {
  const catAffinity = new Map();
  for (const r of rows) {
    const w = (r.is_favorite ? 3 : 0) + Math.min(5, r.likes_count || 0) + Math.min(3, r.watched_count || 0) * 0.5;
    if (w > 0) {
      catAffinity.set(r.category, (catAffinity.get(r.category) || 0) + w);
    }
  }
  const now = Date.now();
  return rows.map((r) => {
    const ageHours = Math.max(0, (now - new Date(r.created_at).getTime()) / 3600000);
    const freshness = Math.max(0, 12 - ageHours * 0.15);
    const unwatchedBoost = (r.watched_count || 0) === 0 ? 14 : 0;
    const partnerBoost = r.added_by !== myUserId ? 9 : 0;
    const loveBoost = (r.likes_count || 0) * 4 + (r.is_favorite ? 8 : 0);
    const affinityBoost = Math.min(18, (catAffinity.get(r.category) || 0) * 2.2);
    const smartScore = Math.round((freshness + unwatchedBoost + partnerBoost + loveBoost + affinityBoost) * 10) / 10;
    return {
      id: r.id,
      url: r.url,
      shortcode: r.shortcode,
      title: r.title,
      category: r.category,
      tags: r.tags || [],
      addedBy: r.added_by,
      addedByName: r.added_by_name,
      likesCount: r.likes_count || 0,
      watchedCount: r.watched_count || 0,
      isFavorite: Boolean(r.is_favorite),
      createdAt: r.created_at,
      smartScore
    };
  });
}

// Official Meta tokenless oEmbed proxy (June 15, 2026 policy — 1,000 req/hr, zero token)
reelsRouter.get('/oembed', async (req, res) => {
  try {
    const parsed = parseInstagramUrl(req.query.url);
    if (!parsed) {
      return res.status(400).json({ error: 'Please provide a valid public Instagram Reel or Post URL.' });
    }
    const maxWidth = Math.min(540, Math.max(320, Number(req.query.maxwidth) || 400));
    const apiUrl = `https://graph.facebook.com/v27.0/instagram_oembed?url=${encodeURIComponent(parsed.cleanUrl)}&maxwidth=${maxWidth}&omitscript=true`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const resp = await fetch(apiUrl, { signal: ctrl.signal });
      if (!resp.ok) {
        return res.status(resp.status).json({
          error: resp.status === 404 || resp.status === 400
            ? 'This Reel is private, deleted, age-restricted, or has embeds disabled.'
            : `Instagram oEmbed returned HTTP ${resp.status}.`,
          fallbackUrl: parsed.cleanUrl
        });
      }
      const data = await resp.json();
      return res.status(200).json({
        url: parsed.cleanUrl,
        shortcode: parsed.shortcode,
        html: data.html || '',
        width: data.width || maxWidth,
        providerName: data.provider_name || 'Instagram'
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return res.status(502).json({
      error: err?.name === 'AbortError' ? 'Instagram took too long to respond.' : 'Could not fetch Instagram embed right now.'
    });
  }
});

reelsRouter.get('/', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT id, url, shortcode, title, category, tags, added_by, added_by_name, likes_count, watched_count, is_favorite, created_at
       FROM nexus_reels
       WHERE added_by = ANY($1::uuid[])
       ORDER BY created_at DESC
       LIMIT 200`,
      [pairIds]
    );
    const sort = String(req.query.sort || 'smart').toLowerCase();
    const category = String(req.query.category || 'all').toLowerCase();
    let list = scoreReels(rows, req.user.id);
    if (category !== 'all') {
      list = list.filter((r) => r.category === category);
    }
    if (sort === 'loved') {
      list.sort((a, b) => (b.isFavorite - a.isFavorite) || (b.likesCount - a.likesCount) || (new Date(b.createdAt) - new Date(a.createdAt)));
    } else if (sort === 'latest') {
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      list.sort((a, b) => (b.smartScore - a.smartScore) || (new Date(b.createdAt) - new Date(a.createdAt)));
    }
    return res.status(200).json({ reels: list });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.post('/', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const parsed = parseInstagramUrl(req.body?.url);
    if (!parsed) {
      return res.status(400).json({ error: 'Paste a valid public Instagram Reel link (instagram.com/reel/...).' });
    }
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const rawCat = String(req.body?.category || 'other').trim().toLowerCase();
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'other';
    const rawTags = Array.isArray(req.body?.tags)
      ? req.body.tags
      : String(req.body?.tags || '').split(',');
    const tags = rawTags.map((t) => String(t).trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 8);
    const addedByName = req.user.displayName || req.user.username || 'Nexus';

    const { rows } = await pool.query(
      `INSERT INTO nexus_reels (url, shortcode, title, category, tags, added_by, added_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, url, shortcode, title, category, tags, added_by, added_by_name, likes_count, watched_count, is_favorite, created_at`,
      [parsed.cleanUrl, parsed.shortcode, title, category, tags, req.user.id, addedByName]
    );
    const reel = scoreReels(rows, req.user.id)[0];
    emitPair(req, 'reels:updated', { action: 'added', reel });
    return res.status(201).json({ reel });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.post('/:id/like', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `UPDATE nexus_reels SET likes_count = likes_count + 1
       WHERE id = $1 AND added_by = ANY($2::uuid[])
       RETURNING id, likes_count`,
      [req.params.id, pairIds]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Reel not found' });
    emitPair(req, 'reels:updated', { action: 'liked', id: rows[0].id });
    return res.status(200).json({ ok: true, likesCount: rows[0].likes_count });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.post('/:id/favorite', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `UPDATE nexus_reels SET is_favorite = NOT is_favorite
       WHERE id = $1 AND added_by = ANY($2::uuid[])
       RETURNING id, is_favorite`,
      [req.params.id, pairIds]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Reel not found' });
    emitPair(req, 'reels:updated', { action: 'favorite', id: rows[0].id });
    return res.status(200).json({ ok: true, isFavorite: rows[0].is_favorite });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.post('/:id/watch', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query(
      `UPDATE nexus_reels SET watched_count = watched_count + 1
       WHERE id = $1 AND added_by = ANY($2::uuid[])`,
      [req.params.id, pairIds]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.post('/:id/sync', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT id, url, shortcode, title, category FROM nexus_reels WHERE id = $1 AND added_by = ANY($2::uuid[])`,
      [req.params.id, pairIds]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Reel not found' });
    emitPair(req, 'reels:sync', {
      reel: rows[0],
      syncedBy: req.user.id,
      syncedByName: req.user.displayName || req.user.username || 'Partner'
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

reelsRouter.delete('/:id', async (req, res, next) => {
  try {
    await ensureReelsSchema();
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query(`DELETE FROM nexus_reels WHERE id = $1 AND added_by = ANY($2::uuid[])`, [req.params.id, pairIds]);
    emitPair(req, 'reels:updated', { action: 'deleted', id: Number(req.params.id) });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
