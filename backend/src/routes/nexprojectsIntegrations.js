import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import { resolveEffectiveProjectRole, hasProjectRole } from '../middleware/projectAccess.js';

export const nexprojectsIntegrationsRouter = Router();

nexprojectsIntegrationsRouter.use(requireAuth);
nexprojectsIntegrationsRouter.use((req, res, next) => {
  if (req.user?.role === 'admin' || req.user?.nexecoAllowed === true) {
    return next();
  }
  return res.status(403).json({ error: 'NexEco access is currently disabled for your account.' });
});

function isUuid(v) {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function safeUrl(raw) {
  const s = String(raw || '').trim().slice(0, 600);
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s : null;
}

function csvCell(v) {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

async function getAccess(projectId, user) {
  if (!isUuid(projectId)) return null;
  const pRes = await pool.query(`SELECT * FROM np_projects WHERE id = $1 AND deleted_at IS NULL`, [projectId]);
  const project = pRes.rows[0];
  if (!project) return null;
  const [pmRes, wmRes] = await Promise.all([
    pool.query(`SELECT role FROM np_project_members WHERE project_id = $1 AND user_id = $2`, [projectId, user.id]),
    pool.query(`SELECT role FROM np_workspace_members WHERE workspace_id = $1 AND user_id = $2`, [project.workspace_id, user.id])
  ]);
  const myRole = resolveEffectiveProjectRole({
    user,
    project,
    projectMembership: pmRes.rows[0] || null,
    workspaceMembership: wmRes.rows[0] || null
  });
  return { project, myRole };
}

// ---------- NexNotes Documentation Links ----------
nexprojectsIntegrationsRouter.get('/available-notes', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, app_name AS "appName", folder, status, updated_at AS "updatedAt"
       FROM eco_notes
       WHERE user_id = $1
       ORDER BY pinned DESC, updated_at DESC
       LIMIT 100`,
      [req.user.id]
    );
    return res.status(200).json({ notes: rows });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.get('/projects/:id/docs', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });
    const { rows } = await pool.query(
      `SELECT d.note_id AS "noteId", d.section_label AS "sectionLabel", d.created_at AS "linkedAt",
              n.title, n.folder, n.app_name AS "appName", n.status, n.updated_at AS "updatedAt"
       FROM np_project_doc_links d
       JOIN eco_notes n ON n.id = d.note_id
       WHERE d.project_id = $1
       ORDER BY d.section_label ASC, n.updated_at DESC`,
      [found.project.id]
    );
    return res.status(200).json({ docs: rows });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.post('/projects/:id/docs', async (req, res, next) => {
  const noteId = req.body?.noteId;
  const sectionLabel = String(req.body?.sectionLabel || 'Overview').trim().slice(0, 40) || 'Overview';
  if (!isUuid(noteId)) return res.status(400).json({ error: 'Valid noteId is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'contributor')) {
      return res.status(403).json({ error: 'Contributor role or higher required.' });
    }
    const noteCheck = await pool.query(`SELECT id, title FROM eco_notes WHERE id = $1 AND user_id = $2`, [noteId, req.user.id]);
    if (!noteCheck.rows[0]) return res.status(404).json({ error: 'Note not found in your NexNotes.' });
    await pool.query(
      `INSERT INTO np_project_doc_links (project_id, note_id, section_label, linked_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, note_id) DO UPDATE SET section_label = EXCLUDED.section_label`,
      [found.project.id, noteId, sectionLabel, req.user.id]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.delete('/projects/:id/docs/:noteId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) return res.status(403).json({ error: 'Developer role or higher required.' });
    await pool.query(`DELETE FROM np_project_doc_links WHERE project_id = $1 AND note_id = $2`, [found.project.id, req.params.noteId]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Nextcloud File Links (No Large Blobs in Postgres) ----------
nexprojectsIntegrationsRouter.get('/projects/:id/files', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });
    const { rows } = await pool.query(
      `SELECT f.id, f.name, f.nextcloud_path AS "nextcloudPath", f.url, f.created_at AS "createdAt",
              u.display_name AS "addedByName"
       FROM np_project_file_links f
       LEFT JOIN users u ON u.id = f.added_by
       WHERE f.project_id = $1
       ORDER BY f.created_at DESC`,
      [found.project.id]
    );
    return res.status(200).json({ files: rows });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.post('/projects/:id/files', async (req, res, next) => {
  const name = String(req.body?.name || '').trim().slice(0, 180);
  if (!name) return res.status(400).json({ error: 'File or folder name is required.' });
  const nextcloudPath = String(req.body?.nextcloudPath || '').trim().slice(0, 400);
  const url = safeUrl(req.body?.url);
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) return res.status(403).json({ error: 'Developer role or higher required.' });
    const { rows } = await pool.query(
      `INSERT INTO np_project_file_links (project_id, name, nextcloud_path, url, added_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, nextcloud_path AS "nextcloudPath", url, created_at AS "createdAt"`,
      [found.project.id, name, nextcloudPath, url, req.user.id]
    );
    return res.status(201).json({ file: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.delete('/projects/:id/files/:fileId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) return res.status(403).json({ error: 'Developer role or higher required.' });
    await pool.query(`DELETE FROM np_project_file_links WHERE id = $1 AND project_id = $2`, [req.params.fileId, found.project.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- NexExport: JSON & CSV ----------
nexprojectsIntegrationsRouter.get('/projects/:id/export', async (req, res, next) => {
  const format = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const [phasesRes, milestonesRes, tasksRes, activityRes] = await Promise.all([
      pool.query(`SELECT id, name, status, start_date AS "startDate", target_date AS "targetDate" FROM np_project_phases WHERE project_id = $1 ORDER BY position`, [found.project.id]),
      pool.query(`SELECT id, title, status, due_date AS "dueDate" FROM np_project_milestones WHERE project_id = $1 ORDER BY due_date NULLS LAST`, [found.project.id]),
      pool.query(
        `SELECT t.task_key AS "taskKey", t.title, t.status, t.priority, t.due_date AS "dueDate",
                u.display_name AS "assigneeName", m.title AS "milestoneTitle"
         FROM np_tasks t
         LEFT JOIN users u ON u.id = t.assignee_id
         LEFT JOIN np_project_milestones m ON m.id = t.milestone_id
         WHERE t.project_id = $1 AND t.deleted_at IS NULL
         ORDER BY t.created_at ASC`,
        [found.project.id]
      ),
      pool.query(`SELECT action, summary, created_at AS "createdAt" FROM np_project_activities WHERE project_id = $1 ORDER BY created_at DESC LIMIT 200`, [found.project.id])
    ]);

    const key = found.project.key_code || 'project';
    if (format === 'csv') {
      const header = ['TaskKey', 'Title', 'Status', 'Priority', 'Assignee', 'Milestone', 'DueDate'].join(',');
      const lines = tasksRes.rows.map((t) =>
        [t.taskKey, t.title, t.status, t.priority, t.assigneeName || '', t.milestoneTitle || '', t.dueDate ? String(t.dueDate).slice(0, 10) : '']
          .map(csvCell)
          .join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${key}-tasks.csv"`);
      return res.status(200).send([header, ...lines].join('\n'));
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${key}-export.json"`);
    return res.status(200).send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          project: {
            id: found.project.id,
            keyCode: found.project.key_code,
            name: found.project.name,
            description: found.project.description,
            category: found.project.category,
            status: found.project.status,
            priority: found.project.priority
          },
          phases: phasesRes.rows,
          milestones: milestonesRes.rows,
          tasks: tasksRes.rows,
          activity: activityRes.rows
        },
        null,
        2
      )
    );
  } catch (err) {
    return next(err);
  }
});
