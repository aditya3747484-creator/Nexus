import { Router } from 'express';
import { Readable } from 'node:stream';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';

export const nextcloudRouter = Router();

let nextcloudSchemaReady = false;
export async function ensureNextcloudSchema() {
  if (nextcloudSchemaReady) return;
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS nextcloud_allowed BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS nextcloud_config (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      server_url TEXT NOT NULL,
      username TEXT NOT NULL,
      app_password TEXT NOT NULL,
      base_folder TEXT NOT NULL DEFAULT '/',
      updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  nextcloudSchemaReady = true;
}

export async function getNextcloudConfig() {
  await ensureNextcloudSchema();
  const { rows } = await pool.query(
    `SELECT server_url, username, app_password, base_folder FROM nextcloud_config WHERE id = 1`
  );
  return rows[0] || null;
}

function normalizeSubPath(raw = '/') {
  const cleaned = String(raw || '/')
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  return cleaned ? `/${cleaned}` : '/';
}

function buildDavUrl(cfg, subPath = '/') {
  const base = String(cfg.server_url || '').replace(/\/+$/, '');
  const user = encodeURIComponent(cfg.username);
  const baseFolder = normalizeSubPath(cfg.base_folder || '/');
  const target = normalizeSubPath(subPath);
  const combined = baseFolder === '/' ? target : target === '/' ? baseFolder : `${baseFolder}${target}`;
  const encodedPath = combined
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
  return `${base}/remote.php/dav/files/${user}/${encodedPath}`;
}

function davHeaders(cfg, extra = {}) {
  const token = Buffer.from(`${cfg.username}:${cfg.app_password}`).toString('base64');
  return {
    Authorization: `Basic ${token}`,
    ...extra
  };
}

function decodeXmlEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parsePropfindXml(xml, requestUrlPath, currentSubPath) {
  const responses = xml.match(/<(?:d|D):response\b[^>]*>[\s\S]*?<\/(?:d|D):response>/gi) || [];
  const items = [];
  const normReq = requestUrlPath.replace(/\/+$/, '');

  for (const block of responses) {
    const hrefMatch = block.match(/<(?:d|D):href\b[^>]*>([\s\S]*?)<\/(?:d|D):href>/i);
    if (!hrefMatch) continue;
    const rawHref = decodeURIComponent(decodeXmlEntities(hrefMatch[1].trim())).replace(/\/+$/, '');
    if (rawHref === normReq || rawHref.endsWith('/dav/files/' + normReq.split('/dav/files/')[1])) {
      // Skip the directory itself if exact match
      const reqTail = normReq.split('/remote.php/dav/files/')[1] || '';
      const hrefTail = rawHref.split('/remote.php/dav/files/')[1] || '';
      if (reqTail.replace(/\/+$/, '') === hrefTail.replace(/\/+$/, '')) continue;
    }

    const isDir = /<(?:d|D):collection\b/i.test(block);
    const sizeMatch = block.match(/<(?:d|D):getcontentlength\b[^>]*>(\d+)<\/(?:d|D):getcontentlength>/i);
    const typeMatch = block.match(/<(?:d|D):getcontenttype\b[^>]*>([\s\S]*?)<\/(?:d|D):getcontenttype>/i);
    const modMatch = block.match(/<(?:d|D):getlastmodified\b[^>]*>([\s\S]*?)<\/(?:d|D):getlastmodified>/i);

    const parts = rawHref.split('/').filter(Boolean);
    const name = parts[parts.length - 1] || 'Item';
    const itemPath = currentSubPath === '/' ? `/${name}` : `${currentSubPath}/${name}`;

    items.push({
      name,
      path: itemPath,
      isDir,
      size: sizeMatch ? Number(sizeMatch[1]) : 0,
      contentType: typeMatch ? decodeXmlEntities(typeMatch[1].trim()) : isDir ? 'inode/directory' : 'application/octet-stream',
      lastModified: modMatch ? modMatch[1].trim() : null
    });
  }

  items.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return items;
}

nextcloudRouter.use(requireMessagingUser);

async function requireNextcloudAllowed(req, res, next) {
  try {
    await ensureNextcloudSchema();
    const { rows } = await pool.query(
      `SELECT nextcloud_allowed FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    if (!rows[0]?.nextcloud_allowed) {
      return res.status(403).json({
        allowed: false,
        error: "Your admin don't allow you to access Nextcloud."
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

nextcloudRouter.get('/status', async (req, res, next) => {
  try {
    await ensureNextcloudSchema();
    const { rows } = await pool.query(
      `SELECT nextcloud_allowed FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const allowed = Boolean(rows[0]?.nextcloud_allowed);
    if (!allowed) {
      return res.status(200).json({
        allowed: false,
        configured: false,
        message: "Your admin don't allow you to access Nextcloud."
      });
    }
    const cfg = await getNextcloudConfig();
    return res.status(200).json({
      allowed: true,
      configured: Boolean(cfg?.server_url && cfg?.username && cfg?.app_password)
    });
  } catch (err) {
    return next(err);
  }
});

nextcloudRouter.use(requireNextcloudAllowed);

nextcloudRouter.get('/files', async (req, res, next) => {
  try {
    const cfg = await getNextcloudConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Nextcloud is not configured by Admin yet.' });
    }
    const subPath = normalizeSubPath(req.query.path || '/');
    const davUrl = buildDavUrl(cfg, subPath);
    const resp = await fetch(davUrl, {
      method: 'PROPFIND',
      headers: davHeaders(cfg, { Depth: '1' }),
      signal: AbortSignal.timeout(10000)
    });
    if (!resp.ok && resp.status !== 207) {
      return res.status(resp.status).json({ error: `Nextcloud returned ${resp.status}` });
    }
    const xml = await resp.text();
    const parsedUrl = new URL(davUrl);
    const items = parsePropfindXml(xml, parsedUrl.pathname, subPath);
    return res.status(200).json({ path: subPath, items });
  } catch (err) {
    return next(err);
  }
});

nextcloudRouter.get('/download', async (req, res, next) => {
  try {
    const cfg = await getNextcloudConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Nextcloud is not configured.' });
    }
    const subPath = normalizeSubPath(req.query.path || '/');
    if (subPath === '/') {
      return res.status(400).json({ error: 'File path is required.' });
    }
    const davUrl = buildDavUrl(cfg, subPath);
    const resp = await fetch(davUrl, {
      method: 'GET',
      headers: davHeaders(cfg),
      signal: AbortSignal.timeout(30000)
    });
    if (!resp.ok || !resp.body) {
      return res.status(resp.status || 502).json({ error: `Nextcloud download failed (${resp.status})` });
    }
    const fileName = subPath.split('/').pop() || 'file';
    res.setHeader('Content-Type', resp.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
    const len = resp.headers.get('content-length');
    if (len) res.setHeader('Content-Length', len);
    Readable.fromWeb(resp.body).pipe(res);
  } catch (err) {
    return next(err);
  }
});

nextcloudRouter.post('/upload', async (req, res, next) => {
  try {
    const cfg = await getNextcloudConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Nextcloud is not configured.' });
    }
    const dirPath = normalizeSubPath(req.body?.path || '/');
    const fileName = String(req.body?.fileName || '').replace(/[/\\]/g, '_').trim();
    const dataBase64 = String(req.body?.dataBase64 || '');
    if (!fileName || !dataBase64) {
      return res.status(400).json({ error: 'fileName and dataBase64 are required.' });
    }
    const targetPath = dirPath === '/' ? `/${fileName}` : `${dirPath}/${fileName}`;
    const davUrl = buildDavUrl(cfg, targetPath);
    const buffer = Buffer.from(dataBase64, 'base64');
    const resp = await fetch(davUrl, {
      method: 'PUT',
      headers: davHeaders(cfg, {
        'Content-Type': req.body?.mimeType || 'application/octet-stream'
      }),
      body: buffer,
      signal: AbortSignal.timeout(30000)
    });
    if (!resp.ok && resp.status !== 201 && resp.status !== 204) {
      return res.status(resp.status).json({ error: `Nextcloud upload failed (${resp.status})` });
    }
    return res.status(201).json({ ok: true, path: targetPath });
  } catch (err) {
    return next(err);
  }
});

nextcloudRouter.post('/folder', async (req, res, next) => {
  try {
    const cfg = await getNextcloudConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Nextcloud is not configured.' });
    }
    const dirPath = normalizeSubPath(req.body?.path || '/');
    const folderName = String(req.body?.folderName || '').replace(/[/\\]/g, '_').trim();
    if (!folderName) {
      return res.status(400).json({ error: 'folderName is required.' });
    }
    const targetPath = dirPath === '/' ? `/${folderName}` : `${dirPath}/${folderName}`;
    const davUrl = buildDavUrl(cfg, targetPath);
    const resp = await fetch(davUrl, {
      method: 'MKCOL',
      headers: davHeaders(cfg),
      signal: AbortSignal.timeout(10000)
    });
    if (!resp.ok && resp.status !== 201) {
      return res.status(resp.status).json({ error: `Create folder failed (${resp.status})` });
    }
    return res.status(201).json({ ok: true, path: targetPath });
  } catch (err) {
    return next(err);
  }
});

nextcloudRouter.delete('/files', async (req, res, next) => {
  try {
    const cfg = await getNextcloudConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Nextcloud is not configured.' });
    }
    const subPath = normalizeSubPath(req.query.path || '/');
    if (subPath === '/') {
      return res.status(400).json({ error: 'Cannot delete root folder.' });
    }
    const davUrl = buildDavUrl(cfg, subPath);
    const resp = await fetch(davUrl, {
      method: 'DELETE',
      headers: davHeaders(cfg),
      signal: AbortSignal.timeout(10000)
    });
    if (!resp.ok && resp.status !== 204) {
      return res.status(resp.status).json({ error: `Delete failed (${resp.status})` });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
