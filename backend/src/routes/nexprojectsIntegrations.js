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

function toDateStr(d) {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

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
        [t.taskKey, t.title, t.status, t.priority, t.assigneeName || '', t.milestoneTitle || '', toDateStr(t.dueDate) || '']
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

// ---------- Phase E: Development Tooling Provider Adapters ----------
const SUPPORTED_PROVIDERS = [
  { id: 'forgejo', label: 'Forgejo', desc: 'Self-hosted Git repositories, commits & PR links' },
  { id: 'github', label: 'GitHub', desc: 'External GitHub repository & issue tracking' },
  { id: 'gitlab', label: 'GitLab', desc: 'External GitLab repository & CI pipelines' },
  { id: 'code_server', label: 'code-server', desc: 'Browser-based VS Code workspace shortcut' },
  { id: 'plane', label: 'Plane', desc: 'Optional Plane project & cycle connector' },
  { id: 'vikunja', label: 'Vikunja', desc: 'Optional Vikunja lightweight task connector' }
];
const VALID_PROVIDERS = new Set(SUPPORTED_PROVIDERS.map((pr) => pr.id));

nexprojectsIntegrationsRouter.get('/projects/:id/integrations', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const { rows } = await pool.query(
      `SELECT provider, enabled, config, updated_at AS "updatedAt"
       FROM np_project_integrations
       WHERE project_id = $1`,
      [found.project.id]
    );
    const byId = new Map(rows.map((r) => [r.provider, r]));
    const integrations = SUPPORTED_PROVIDERS.map((meta) => {
      const saved = byId.get(meta.id);
      return {
        ...meta,
        connected: Boolean(saved),
        enabled: saved ? Boolean(saved.enabled) : false,
        config: saved?.config || {},
        updatedAt: saved?.updatedAt || null
      };
    });
    return res.status(200).json({ integrations });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.put('/projects/:id/integrations/:provider', async (req, res, next) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'Unsupported integration provider.' });
  }
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) {
      return res.status(403).json({ error: 'Only project owners or administrators can configure integrations.' });
    }
    const url = safeUrl(req.body?.config?.url);
    const repoSlug = String(req.body?.config?.repoSlug || '').trim().slice(0, 160);
    const branch = String(req.body?.config?.branch || '').trim().slice(0, 80);
    const enabled = req.body?.enabled !== false;
    const config = { url: url || '', repoSlug, branch };

    await pool.query(
      `INSERT INTO np_project_integrations (project_id, provider, enabled, config, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, NOW())
       ON CONFLICT (project_id, provider)
       DO UPDATE SET enabled = EXCLUDED.enabled, config = EXCLUDED.config, updated_at = NOW()`,
      [found.project.id, provider, enabled, JSON.stringify(config)]
    );
    await pool.query(
      `INSERT INTO np_project_activities (workspace_id, project_id, actor_id, action, summary)
       VALUES ($1, $2, $3, 'integration.updated', $4)`,
      [found.project.workspace_id, found.project.id, req.user.id, `Updated ${provider} integration`]
    );
    return res.status(200).json({ ok: true, provider, enabled, config });
  } catch (err) {
    return next(err);
  }
});

nexprojectsIntegrationsRouter.delete('/projects/:id/integrations/:provider', async (req, res, next) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'Unsupported integration provider.' });
  }
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) {
      return res.status(403).json({ error: 'Only project owners or administrators can remove integrations.' });
    }
    await pool.query(
      `DELETE FROM np_project_integrations WHERE project_id = $1 AND provider = $2`,
      [found.project.id, provider]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Phase F: Project Analytics & Member Workload ----------
nexprojectsIntegrationsRouter.get('/projects/:id/analytics', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const today = new Date().toISOString().slice(0, 10);
    const [tasksRes, msRes, membersRes] = await Promise.all([
      pool.query(
        `SELECT status, assignee_id AS "assigneeId", due_date AS "dueDate"
         FROM np_tasks
         WHERE project_id = $1 AND deleted_at IS NULL`,
        [found.project.id]
      ),
      pool.query(
        `SELECT status, due_date AS "dueDate"
         FROM np_project_milestones
         WHERE project_id = $1`,
        [found.project.id]
      ),
      pool.query(
        `SELECT m.user_id AS "userId", m.role, u.display_name AS "displayName", u.username
         FROM np_project_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.project_id = $1`,
        [found.project.id]
      )
    ]);

    const taskStats = {
      total: 0, backlog: 0, todo: 0, inProgress: 0,
      inReview: 0, blocked: 0, completed: 0, overdue: 0
    };
    const workloadMap = new Map();
    for (const m of membersRes.rows) {
      workloadMap.set(m.userId, {
        userId: m.userId,
        name: m.displayName || m.username,
        role: m.role,
        assigned: 0,
        completed: 0,
        open: 0
      });
    }

    for (const t of tasksRes.rows) {
      taskStats.total += 1;
      if (t.status === 'backlog') taskStats.backlog += 1;
      if (t.status === 'todo') taskStats.todo += 1;
      if (t.status === 'in_progress') taskStats.inProgress += 1;
      if (t.status === 'in_review') taskStats.inReview += 1;
      if (t.status === 'blocked') taskStats.blocked += 1;
      if (t.status === 'completed') taskStats.completed += 1;
      if (t.dueDate && t.status !== 'completed' && toDateStr(t.dueDate) < today) {
        taskStats.overdue += 1;
      }
      if (t.assigneeId && workloadMap.has(t.assigneeId)) {
        const w = workloadMap.get(t.assigneeId);
        w.assigned += 1;
        if (t.status === 'completed') w.completed += 1;
        else w.open += 1;
      }
    }

    const milestoneStats = { total: msRes.rows.length, completed: 0, open: 0, overdue: 0 };
    for (const m of msRes.rows) {
      if (m.status === 'completed') milestoneStats.completed += 1;
      else {
        milestoneStats.open += 1;
        if (m.dueDate && toDateStr(m.dueDate) < today) milestoneStats.overdue += 1;
      }
    }

    const completionPct = taskStats.total > 0 ? Math.round((taskStats.completed / taskStats.total) * 100) : 0;
    const workload = [...workloadMap.values()].sort((a, b) => b.assigned - a.assigned);

    return res.status(200).json({
      tasks: { ...taskStats, pending: taskStats.total - taskStats.completed, completionPct },
      milestones: milestoneStats,
      workload
    });
  } catch (err) {
    return next(err);
  }
});
