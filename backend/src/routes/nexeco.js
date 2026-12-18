import crypto from 'crypto';
import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';

export const nexecoRouter = Router();

nexecoRouter.use(requireAuth);
nexecoRouter.use((req, res, next) => {
  if (req.user?.role === 'admin' || req.user?.nexecoAllowed === true) {
    return next();
  }
  return res.status(403).json({ error: 'NexEco is currently disabled for your account.' });
});

const VALID_NOTE_STATUSES = new Set(['idea', 'researching', 'planned', 'in_progress', 'shipped']);
const VALID_VAULT_CATEGORIES = new Set(['password', 'api_key', 'recovery', 'secret_note']);

function normalizeTags(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((t) => String(t || '').trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 12);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((t) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 12);
  }
  return [];
}

// ---------- NexSearch: Unified search across Nexus & NexEco ----------
nexecoRouter.get('/search', async (req, res, next) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q || q.length < 2) {
    return res.status(200).json({ results: {} });
  }
  const like = `%${q}%`;
  const uid = req.user.id;

  try {
    const [notesRes, vaultRes, msgRes, journalRes, memRes, playlistRes, projRes, taskRes] = await Promise.all([
      pool.query(
        `SELECT id, title, app_name AS "appName", folder, status, left(content, 160) AS snippet, updated_at AS "updatedAt"
         FROM eco_notes
         WHERE user_id = $1 AND (title ILIKE $2 OR content ILIKE $2 OR app_name ILIKE $2 OR folder ILIKE $2)
         ORDER BY pinned DESC, updated_at DESC
         LIMIT 20`,
        [uid, like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, label, category, username, url, updated_at AS "updatedAt"
         FROM eco_vault_items
         WHERE user_id = $1 AND (label ILIKE $2 OR COALESCE(username, '') ILIKE $2 OR COALESCE(url, '') ILIKE $2 OR category ILIKE $2)
         ORDER BY updated_at DESC
         LIMIT 15`,
        [uid, like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, sender_id AS "senderId", left(body, 160) AS snippet, created_at AS "createdAt"
         FROM messages
         WHERE is_deleted = FALSE
           AND (expires_at IS NULL OR expires_at > NOW())
           AND (sender_id = $1 OR recipient_id = $1)
           AND body ILIKE $2
         ORDER BY created_at DESC
         LIMIT 20`,
        [uid, like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, title, left(content, 160) AS snippet, entry_date AS "entryDate"
         FROM journal_entries
         WHERE title ILIKE $1 OR content ILIKE $1
         ORDER BY entry_date DESC
         LIMIT 12`,
        [like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, title, left(COALESCE(caption, ''), 160) AS snippet, memory_date AS "memoryDate"
         FROM memories
         WHERE title ILIKE $1 OR COALESCE(caption, '') ILIKE $1
         ORDER BY memory_date DESC
         LIMIT 12`,
        [like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, name, left(COALESCE(description, ''), 120) AS snippet
         FROM music_playlists
         WHERE name ILIKE $1 OR COALESCE(description, '') ILIKE $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT p.id, p.key_code AS "keyCode", p.name, p.status, left(COALESCE(p.description, ''), 140) AS snippet
         FROM np_projects p
         LEFT JOIN np_project_members pm ON pm.project_id = p.id AND pm.user_id = $1
         LEFT JOIN np_workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = $1
         WHERE p.deleted_at IS NULL
           AND (p.owner_id = $1 OR pm.user_id IS NOT NULL OR (p.visibility = 'workspace' AND wm.user_id IS NOT NULL) OR p.visibility = 'public')
           AND (p.name ILIKE $2 OR p.key_code ILIKE $2 OR COALESCE(p.description, '') ILIKE $2)
         ORDER BY p.updated_at DESC
         LIMIT 12`,
        [uid, like]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT t.id, t.task_key AS "taskKey", t.title, t.status, p.name AS "projectName"
         FROM np_tasks t
         JOIN np_projects p ON p.id = t.project_id
         LEFT JOIN np_project_members pm ON pm.project_id = p.id AND pm.user_id = $1
         LEFT JOIN np_workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = $1
         WHERE t.deleted_at IS NULL AND p.deleted_at IS NULL
           AND (p.owner_id = $1 OR pm.user_id IS NOT NULL OR (p.visibility = 'workspace' AND wm.user_id IS NOT NULL) OR p.visibility = 'public')
           AND (t.title ILIKE $2 OR t.task_key ILIKE $2 OR COALESCE(t.description, '') ILIKE $2)
         ORDER BY t.updated_at DESC
         LIMIT 12`,
        [uid, like]
      ).catch(() => ({ rows: [] }))
    ]);

    return res.status(200).json({
      query: q,
      results: {
        notes: notesRes.rows,
        vault: vaultRes.rows,
        messages: msgRes.rows,
        journal: journalRes.rows,
        memories: memRes.rows,
        playlists: playlistRes.rows,
        projects: projRes.rows,
        tasks: taskRes.rows
      }
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- NexNote: Private Markdown Notes & App Update Planning ----------
nexecoRouter.get('/notes', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' && VALID_NOTE_STATUSES.has(req.query.status) ? req.query.status : null;
    const appName = typeof req.query.app === 'string' && req.query.app.trim() ? req.query.app.trim() : null;
    const params = [req.user.id];
    let where = 'WHERE user_id = $1';
    if (status) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }
    if (appName) {
      params.push(appName);
      where += ` AND app_name = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT id, app_name AS "appName", folder, title, content, tags, status, pinned, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM eco_notes
       ${where}
       ORDER BY pinned DESC, updated_at DESC
       LIMIT 300`,
      params
    );
    return res.status(200).json({ notes: rows });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.post('/notes', async (req, res, next) => {
  const title = String(req.body?.title || '').trim().slice(0, 180);
  if (!title) return res.status(400).json({ error: 'Note title is required.' });
  const appName = String(req.body?.appName || 'Nexus').trim().slice(0, 60) || 'Nexus';
  const folder = String(req.body?.folder || 'Planning').trim().slice(0, 60) || 'Planning';
  const content = String(req.body?.content || '').slice(0, 200000);
  const tags = normalizeTags(req.body?.tags);
  const status = VALID_NOTE_STATUSES.has(req.body?.status) ? req.body.status : 'idea';
  const pinned = Boolean(req.body?.pinned);

  try {
    const { rows } = await pool.query(
      `INSERT INTO eco_notes (user_id, app_name, folder, title, content, tags, status, pinned)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, app_name AS "appName", folder, title, content, tags, status, pinned, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [req.user.id, appName, folder, title, content, tags, status, pinned]
    );
    return res.status(201).json({ note: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.put('/notes/:id', async (req, res, next) => {
  const title = String(req.body?.title || '').trim().slice(0, 180);
  if (!title) return res.status(400).json({ error: 'Note title is required.' });
  const appName = String(req.body?.appName || 'Nexus').trim().slice(0, 60) || 'Nexus';
  const folder = String(req.body?.folder || 'Planning').trim().slice(0, 60) || 'Planning';
  const content = String(req.body?.content || '').slice(0, 200000);
  const tags = normalizeTags(req.body?.tags);
  const status = VALID_NOTE_STATUSES.has(req.body?.status) ? req.body.status : 'idea';
  const pinned = Boolean(req.body?.pinned);

  try {
    const { rows } = await pool.query(
      `UPDATE eco_notes
       SET app_name = $3, folder = $4, title = $5, content = $6, tags = $7, status = $8, pinned = $9, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, app_name AS "appName", folder, title, content, tags, status, pinned, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [req.params.id, req.user.id, appName, folder, title, content, tags, status, pinned]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Note not found.' });
    return res.status(200).json({ note: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.delete('/notes/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM eco_notes WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- NexVault: Zero-Knowledge Encrypted Secrets ----------
nexecoRouter.get('/vault', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, category, label, username, url, ciphertext, iv, salt, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM eco_vault_items
       WHERE user_id = $1
       ORDER BY updated_at DESC
       LIMIT 300`,
      [req.user.id]
    );
    return res.status(200).json({ items: rows });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.post('/vault', async (req, res, next) => {
  const label = String(req.body?.label || '').trim().slice(0, 140);
  const category = VALID_VAULT_CATEGORIES.has(req.body?.category) ? req.body.category : 'password';
  const username = req.body?.username ? String(req.body.username).trim().slice(0, 180) : null;
  const url = req.body?.url ? String(req.body.url).trim().slice(0, 320) : null;
  const ciphertext = String(req.body?.ciphertext || '');
  const iv = String(req.body?.iv || '');
  const salt = String(req.body?.salt || '');

  if (!label || !ciphertext || !iv || !salt) {
    return res.status(400).json({ error: 'Label and encrypted payload are required.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO eco_vault_items (user_id, category, label, username, url, ciphertext, iv, salt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, category, label, username, url, ciphertext, iv, salt, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [req.user.id, category, label, username, url, ciphertext, iv, salt]
    );
    return res.status(201).json({ item: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.put('/vault/:id', async (req, res, next) => {
  const label = String(req.body?.label || '').trim().slice(0, 140);
  const category = VALID_VAULT_CATEGORIES.has(req.body?.category) ? req.body.category : 'password';
  const username = req.body?.username ? String(req.body.username).trim().slice(0, 180) : null;
  const url = req.body?.url ? String(req.body.url).trim().slice(0, 320) : null;
  const ciphertext = String(req.body?.ciphertext || '');
  const iv = String(req.body?.iv || '');
  const salt = String(req.body?.salt || '');

  if (!label || !ciphertext || !iv || !salt) {
    return res.status(400).json({ error: 'Label and encrypted payload are required.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE eco_vault_items
       SET category = $3, label = $4, username = $5, url = $6, ciphertext = $7, iv = $8, salt = $9, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, category, label, username, url, ciphertext, iv, salt, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [req.params.id, req.user.id, category, label, username, url, ciphertext, iv, salt]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Vault item not found.' });
    return res.status(200).json({ item: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.delete('/vault/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM eco_vault_items WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- NexBackups: Snapshot Backup & Restore ----------
nexecoRouter.get('/backups', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, label, note_count AS "noteCount", vault_count AS "vaultCount", size_bytes AS "sizeBytes",
              payload_json->>'checksumSha256' AS "checksumSha256", created_at AS "createdAt"
       FROM eco_backups
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id]
    );
    return res.status(200).json({ backups: rows });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.post('/backups', async (req, res, next) => {
  const uid = req.user.id;
  const label = String(req.body?.label || `Snapshot ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`).trim().slice(0, 120);

  try {
    const [notesRes, vaultRes, journalRes] = await Promise.all([
      pool.query(`SELECT id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at FROM eco_notes WHERE user_id = $1`, [uid]),
      pool.query(`SELECT id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at FROM eco_vault_items WHERE user_id = $1`, [uid]),
      pool.query(`SELECT id, title, content, mood_tag, entry_date, created_at, updated_at FROM journal_entries WHERE author_id = $1`, [uid]).catch(() => ({ rows: [] }))
    ]);

    const coreData = {
      notes: notesRes.rows,
      vaultItems: vaultRes.rows,
      journalEntries: journalRes.rows
    };
    const checksumSha256 = crypto.createHash('sha256').update(JSON.stringify(coreData)).digest('hex');
    const payload = {
      version: 2,
      checksumSha256,
      exportedAt: new Date().toISOString(),
      ...coreData
    };
    const jsonStr = JSON.stringify(payload);
    const sizeBytes = Buffer.byteLength(jsonStr, 'utf8');

    const { rows } = await pool.query(
      `INSERT INTO eco_backups (user_id, label, note_count, vault_count, size_bytes, payload_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, label, note_count AS "noteCount", vault_count AS "vaultCount", size_bytes AS "sizeBytes",
                 payload_json->>'checksumSha256' AS "checksumSha256", created_at AS "createdAt"`,
      [uid, label, notesRes.rows.length, vaultRes.rows.length, sizeBytes, jsonStr]
    );

    return res.status(201).json({ backup: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.get('/backups/:id/download', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT label, payload_json FROM eco_backups WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Backup not found.' });
    const safeName = rows[0].label.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 60) || 'nexeco_backup';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.json"`);
    return res.status(200).send(JSON.stringify(rows[0].payload_json, null, 2));
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.post('/backups/:id/restore', async (req, res, next) => {
  const uid = req.user.id;
  try {
    const { rows } = await pool.query(
      `SELECT payload_json FROM eco_backups WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [req.params.id, uid]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Backup not found.' });
    const payload = rows[0].payload_json || {};
    const notes = Array.isArray(payload.notes) ? payload.notes : [];
    const vaultItems = Array.isArray(payload.vaultItems) ? payload.vaultItems : [];

    for (const n of notes) {
      await pool.query(
        `INSERT INTO eco_notes (id, user_id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           app_name = EXCLUDED.app_name, folder = EXCLUDED.folder, title = EXCLUDED.title,
           content = EXCLUDED.content, tags = EXCLUDED.tags, status = EXCLUDED.status,
           pinned = EXCLUDED.pinned, updated_at = EXCLUDED.updated_at`,
        [n.id, uid, n.app_name || 'Nexus', n.folder || 'Planning', n.title, n.content || '', n.tags || [], n.status || 'idea', Boolean(n.pinned), n.created_at, n.updated_at]
      ).catch(() => {});
    }

    for (const v of vaultItems) {
      await pool.query(
        `INSERT INTO eco_vault_items (id, user_id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           category = EXCLUDED.category, label = EXCLUDED.label, username = EXCLUDED.username,
           url = EXCLUDED.url, ciphertext = EXCLUDED.ciphertext, iv = EXCLUDED.iv,
           salt = EXCLUDED.salt, updated_at = EXCLUDED.updated_at`,
        [v.id, uid, v.category || 'password', v.label, v.username || null, v.url || null, v.ciphertext, v.iv, v.salt, v.created_at, v.updated_at]
      ).catch(() => {});
    }

    return res.status(200).json({ ok: true, restoredNotes: notes.length, restoredVault: vaultItems.length });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.delete('/backups/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM eco_backups WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});


nexecoRouter.post('/backups/import', async (req, res, next) => {
  const uid = req.user.id;
  try {
    const payload = req.body?.payload || req.body || {};
    const notes = Array.isArray(payload.notes) ? payload.notes : [];
    const vaultItems = Array.isArray(payload.vaultItems)
      ? payload.vaultItems
      : Array.isArray(payload.vaultEncrypted)
        ? payload.vaultEncrypted
        : [];

    if (!notes.length && !vaultItems.length) {
      return res.status(400).json({ error: 'No notes or vault items found in backup JSON.' });
    }

    let restoredNotes = 0;
    let restoredVault = 0;

    for (const n of notes) {
      if (!n?.id || !n?.title) continue;
      await pool.query(
        `INSERT INTO eco_notes (id, user_id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           app_name = EXCLUDED.app_name, folder = EXCLUDED.folder, title = EXCLUDED.title,
           content = EXCLUDED.content, tags = EXCLUDED.tags, status = EXCLUDED.status,
           pinned = EXCLUDED.pinned, updated_at = EXCLUDED.updated_at`,
        [n.id, uid, n.app_name || 'Nexus', n.folder || 'Planning', n.title, n.content || '', n.tags || [], n.status || 'idea', Boolean(n.pinned), n.created_at || null, n.updated_at || null]
      ).catch(() => {});
      restoredNotes += 1;
    }

    for (const v of vaultItems) {
      if (!v?.id || !v?.label || !v?.ciphertext || !v?.iv || !v?.salt) continue;
      await pool.query(
        `INSERT INTO eco_vault_items (id, user_id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           category = EXCLUDED.category, label = EXCLUDED.label, username = EXCLUDED.username,
           url = EXCLUDED.url, ciphertext = EXCLUDED.ciphertext, iv = EXCLUDED.iv,
           salt = EXCLUDED.salt, updated_at = EXCLUDED.updated_at`,
        [v.id, uid, v.category || 'password', v.label, v.username || null, v.url || null, v.ciphertext, v.iv, v.salt, v.created_at || null, v.updated_at || null]
      ).catch(() => {});
      restoredVault += 1;
    }

    return res.status(200).json({ ok: true, restoredNotes, restoredVault });
  } catch (err) {
    return next(err);
  }
});

nexecoRouter.post('/backups/prune', async (req, res, next) => {
  const uid = req.user.id;
  const keep = Math.max(1, Math.min(50, Number.parseInt(String(req.body?.keep || '5'), 10) || 5));
  try {
    const result = await pool.query(
      `DELETE FROM eco_backups
       WHERE user_id = $1
         AND id NOT IN (
           SELECT id FROM eco_backups WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2
         )`,
      [uid, keep]
    );
    return res.status(200).json({ ok: true, prunedCount: result.rowCount || 0, kept: keep });
  } catch (err) {
    return next(err);
  }
});

// ---------- NexExpo: Portable Data Export ----------
nexecoRouter.get('/export', async (req, res, next) => {
  const uid = req.user.id;
  const scope = String(req.query.scope || 'all').toLowerCase();

  try {
    const out = {
      ecosystem: 'NexEco / Nexus',
      scope,
      exportedAt: new Date().toISOString()
    };

    if (scope === 'all' || scope === 'notes') {
      const r = await pool.query(`SELECT id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at FROM eco_notes WHERE user_id = $1 ORDER BY updated_at DESC`, [uid]).catch(() => ({ rows: [] }));
      out.notes = r.rows;
    }
    if (scope === 'all' || scope === 'vault') {
      const r = await pool.query(`SELECT id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at FROM eco_vault_items WHERE user_id = $1 ORDER BY updated_at DESC`, [uid]).catch(() => ({ rows: [] }));
      out.vaultEncrypted = r.rows;
    }
    if (scope === 'all' || scope === 'messages') {
      const r = await pool.query(`SELECT id, sender_id, recipient_id, body, created_at, expires_at FROM messages WHERE is_deleted = FALSE AND (sender_id = $1 OR recipient_id = $1) ORDER BY created_at DESC LIMIT 2000`, [uid]).catch(() => ({ rows: [] }));
      out.messages = r.rows;
    }
    if (scope === 'all' || scope === 'journal') {
      const r = await pool.query(`SELECT id, title, content, mood_tag, entry_date, created_at, updated_at FROM journal_entries ORDER BY entry_date DESC LIMIT 500`).catch(() => ({ rows: [] }));
      out.journalEntries = r.rows;
    }
    if (scope === 'all' || scope === 'memories') {
      const r = await pool.query(`SELECT id, title, caption, memory_date, created_at FROM memories ORDER BY memory_date DESC LIMIT 500`).catch(() => ({ rows: [] }));
      out.memories = r.rows;
    }
    if (scope === 'all' || scope === 'playlists') {
      const r = await pool.query(`SELECT id, name, description, created_at FROM music_playlists ORDER BY created_at DESC LIMIT 200`).catch(() => ({ rows: [] }));
      out.playlists = r.rows;
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="nexeco-export-${scope}-${new Date().toISOString().slice(0, 10)}.json"`);
    return res.status(200).send(JSON.stringify(out, null, 2));
  } catch (err) {
    return next(err);
  }
});
