import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import {
  resolveEffectiveProjectRole,
  hasProjectRole
} from '../middleware/projectAccess.js';

export const nexprojectsPlanningRouter = Router();

nexprojectsPlanningRouter.use(requireAuth);
nexprojectsPlanningRouter.use((req, res, next) => {
  if (req.user?.role === 'admin' || req.user?.nexecoAllowed === true) {
    return next();
  }
  return res.status(403).json({ error: 'NexEco access is currently disabled for your account.' });
});

const VALID_TASK_STATUSES = new Set(['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'completed']);
const VALID_PRIORITIES = new Set(['low', 'normal', 'high', 'critical']);
const VALID_PHASE_STATUSES = new Set(['planned', 'active', 'completed']);
const VALID_MILESTONE_STATUSES = new Set(['open', 'completed']);

function toDateStr(d) {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

function isUuid(v) {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function cleanLabels(raw) {
  if (Array.isArray(raw)) return [...new Set(raw.map((s) => String(s || '').trim().slice(0, 28)).filter(Boolean))].slice(0, 10);
  if (typeof raw === 'string') return [...new Set(raw.split(',').map((s) => s.trim().slice(0, 28)).filter(Boolean))].slice(0, 10);
  return [];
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

async function logActivity(project, actorId, action, summary) {
  await pool.query(
    `INSERT INTO np_project_activities (workspace_id, project_id, actor_id, action, summary)
     VALUES ($1, $2, $3, $4, $5)`,
    [project.workspace_id, project.id, actorId, action, summary]
  );
}

// ---------- Phases ----------
nexprojectsPlanningRouter.get('/projects/:id/phases', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });
    const { rows } = await pool.query(
      `SELECT p.id, p.name, p.description, p.position, p.status,
              p.start_date AS "startDate", p.target_date AS "targetDate",
              (SELECT COUNT(*) FROM np_tasks t WHERE t.phase_id = p.id AND t.deleted_at IS NULL)::int AS "taskCount",
              (SELECT COUNT(*) FROM np_tasks t WHERE t.phase_id = p.id AND t.deleted_at IS NULL AND t.status = 'completed')::int AS "completedCount"
       FROM np_project_phases p
       WHERE p.project_id = $1
       ORDER BY p.position ASC, p.created_at ASC`,
      [found.project.id]
    );
    return res.status(200).json({ phases: rows });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.post('/projects/:id/phases', async (req, res, next) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'Phase name is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required to manage phases.' });
    const countRes = await pool.query(`SELECT COALESCE(MAX(position), -1)::int + 1 AS next_pos FROM np_project_phases WHERE project_id = $1`, [found.project.id]);
    const status = VALID_PHASE_STATUSES.has(req.body?.status) ? req.body.status : 'planned';
    const { rows } = await pool.query(
      `INSERT INTO np_project_phases (project_id, name, description, position, status, start_date, target_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, description, position, status, start_date AS "startDate", target_date AS "targetDate"`,
      [found.project.id, name, String(req.body?.description || '').trim().slice(0, 600), countRes.rows[0].next_pos, status, req.body?.startDate || null, req.body?.targetDate || null]
    );
    await logActivity(found.project, req.user.id, 'phase.created', `Added phase "${name}"`);
    return res.status(201).json({ phase: { ...rows[0], taskCount: 0, completedCount: 0 } });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.patch('/projects/:id/phases/:phaseId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required.' });
    if (!isUuid(req.params.phaseId)) return res.status(400).json({ error: 'Invalid phaseId.' });
    const status = VALID_PHASE_STATUSES.has(req.body?.status) ? req.body.status : null;
    const { rows } = await pool.query(
      `UPDATE np_project_phases
       SET status = COALESCE($3, status), updated_at = NOW()
       WHERE id = $1 AND project_id = $2
       RETURNING id, name, status`,
      [req.params.phaseId, found.project.id, status]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Phase not found.' });
    return res.status(200).json({ phase: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.delete('/projects/:id/phases/:phaseId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required.' });
    await pool.query(`DELETE FROM np_project_phases WHERE id = $1 AND project_id = $2`, [req.params.phaseId, found.project.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Milestones ----------
nexprojectsPlanningRouter.get('/projects/:id/milestones', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });
    const { rows } = await pool.query(
      `SELECT m.id, m.title, m.description, m.phase_id AS "phaseId", m.owner_id AS "ownerId",
              m.due_date AS "dueDate", m.status, m.depends_on_milestone_id AS "dependsOnMilestoneId",
              u.display_name AS "ownerName",
              ph.name AS "phaseName",
              (SELECT COUNT(*) FROM np_tasks t WHERE t.milestone_id = m.id AND t.deleted_at IS NULL)::int AS "taskCount",
              (SELECT COUNT(*) FROM np_tasks t WHERE t.milestone_id = m.id AND t.deleted_at IS NULL AND t.status = 'completed')::int AS "completedCount"
       FROM np_project_milestones m
       LEFT JOIN users u ON u.id = m.owner_id
       LEFT JOIN np_project_phases ph ON ph.id = m.phase_id
       WHERE m.project_id = $1
       ORDER BY m.due_date ASC NULLS LAST, m.created_at ASC`,
      [found.project.id]
    );
    const today = new Date().toISOString().slice(0, 10);
    const milestones = rows.map((m) => ({
      ...m,
      progressPct: m.taskCount > 0 ? Math.round((m.completedCount / m.taskCount) * 100) : (m.status === 'completed' ? 100 : 0),
      dueDate: toDateStr(m.dueDate),
      isOverdue: Boolean(m.dueDate && m.status !== 'completed' && toDateStr(m.dueDate) < today)
    }));
    return res.status(200).json({ milestones });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.post('/projects/:id/milestones', async (req, res, next) => {
  const title = String(req.body?.title || '').trim().slice(0, 160);
  if (!title) return res.status(400).json({ error: 'Milestone title is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required to create milestones.' });
    const phaseId = isUuid(req.body?.phaseId) ? req.body.phaseId : null;
    const ownerId = isUuid(req.body?.ownerId) ? req.body.ownerId : req.user.id;
    const dependsOn = isUuid(req.body?.dependsOnMilestoneId) ? req.body.dependsOnMilestoneId : null;
    const { rows } = await pool.query(
      `INSERT INTO np_project_milestones (project_id, phase_id, title, description, owner_id, due_date, depends_on_milestone_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, description, phase_id AS "phaseId", owner_id AS "ownerId", due_date AS "dueDate", status, depends_on_milestone_id AS "dependsOnMilestoneId"`,
      [found.project.id, phaseId, title, String(req.body?.description || '').trim().slice(0, 600), ownerId, req.body?.dueDate || null, dependsOn]
    );
    await logActivity(found.project, req.user.id, 'milestone.created', `Created milestone "${title}"`);
    const dueStr = toDateStr(rows[0].dueDate);
    const todayStr = new Date().toISOString().slice(0, 10);
    return res.status(201).json({ milestone: { ...rows[0], dueDate: dueStr, taskCount: 0, completedCount: 0, progressPct: 0, isOverdue: Boolean(dueStr && dueStr < todayStr) } });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.patch('/projects/:id/milestones/:milestoneId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) return res.status(403).json({ error: 'Developer role or higher required.' });
    const status = VALID_MILESTONE_STATUSES.has(req.body?.status) ? req.body.status : null;
    const { rows } = await pool.query(
      `UPDATE np_project_milestones
       SET status = COALESCE($3, status), updated_at = NOW()
       WHERE id = $1 AND project_id = $2
       RETURNING id, title, status`,
      [req.params.milestoneId, found.project.id, status]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Milestone not found.' });
    await logActivity(found.project, req.user.id, 'milestone.updated', `Marked milestone "${rows[0].title}" as ${rows[0].status}`);
    return res.status(200).json({ milestone: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.delete('/projects/:id/milestones/:milestoneId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required.' });
    await pool.query(`DELETE FROM np_project_milestones WHERE id = $1 AND project_id = $2`, [req.params.milestoneId, found.project.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Tasks ----------
nexprojectsPlanningRouter.get('/projects/:id/tasks', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const params = [found.project.id];
    let where = `WHERE t.project_id = $1 AND t.deleted_at IS NULL`;
    if (req.query.status && VALID_TASK_STATUSES.has(req.query.status)) {
      params.push(req.query.status);
      where += ` AND t.status = $${params.length}`;
    }
    if (req.query.priority && VALID_PRIORITIES.has(req.query.priority)) {
      params.push(req.query.priority);
      where += ` AND t.priority = $${params.length}`;
    }
    if (isUuid(req.query.assigneeId)) {
      params.push(req.query.assigneeId);
      where += ` AND t.assignee_id = $${params.length}`;
    }
    if (isUuid(req.query.milestoneId)) {
      params.push(req.query.milestoneId);
      where += ` AND t.milestone_id = $${params.length}`;
    }
    if (isUuid(req.query.phaseId)) {
      params.push(req.query.phaseId);
      where += ` AND t.phase_id = $${params.length}`;
    }

    const { rows } = await pool.query(
      `SELECT t.id, t.task_key AS "taskKey", t.phase_id AS "phaseId", t.milestone_id AS "milestoneId",
              t.parent_task_id AS "parentTaskId", t.title, t.description,
              t.assignee_id AS "assigneeId", u.display_name AS "assigneeName",
              t.creator_id AS "creatorId", t.status, t.priority, t.labels,
              t.start_date AS "startDate", t.due_date AS "dueDate",
              t.estimated_hours AS "estimatedHours", t.position,
              t.completed_at AS "completedAt", t.created_at AS "createdAt", t.updated_at AS "updatedAt",
              m.title AS "milestoneTitle", ph.name AS "phaseName",
              (SELECT COUNT(*) FROM np_tasks st WHERE st.parent_task_id = t.id AND st.deleted_at IS NULL)::int AS "subtaskCount",
              (SELECT COUNT(*) FROM np_task_comments c WHERE c.task_id = t.id)::int AS "commentCount",
              COALESCE((SELECT ARRAY_AGG(d.depends_on_task_id) FROM np_task_dependencies d WHERE d.task_id = t.id), ARRAY[]::UUID[]) AS "dependsOn"
       FROM np_tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       LEFT JOIN np_project_milestones m ON m.id = t.milestone_id
       LEFT JOIN np_project_phases ph ON ph.id = t.phase_id
       ${where}
       ORDER BY t.position ASC, t.created_at DESC
       LIMIT 400`,
      params
    );
    const tasks = rows.map((t) => ({
      ...t,
      startDate: toDateStr(t.startDate),
      dueDate: toDateStr(t.dueDate)
    }));
    return res.status(200).json({ tasks });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.post('/projects/:id/tasks', async (req, res, next) => {
  const title = String(req.body?.title || '').trim().slice(0, 200);
  if (!title) return res.status(400).json({ error: 'Task title is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) {
      return res.status(403).json({ error: 'Developer role or higher is required to create tasks.' });
    }
    const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM np_tasks WHERE project_id = $1`, [found.project.id]);
    const taskKey = `${found.project.key_code}-${countRes.rows[0].cnt + 1}`;
    const status = VALID_TASK_STATUSES.has(req.body?.status) ? req.body.status : 'todo';
    const priority = VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : 'normal';
    const assigneeId = isUuid(req.body?.assigneeId) ? req.body.assigneeId : null;
    const phaseId = isUuid(req.body?.phaseId) ? req.body.phaseId : null;
    const milestoneId = isUuid(req.body?.milestoneId) ? req.body.milestoneId : null;
    const parentTaskId = isUuid(req.body?.parentTaskId) ? req.body.parentTaskId : null;
    const labels = cleanLabels(req.body?.labels);
    const est = req.body?.estimatedHours ? Number(req.body.estimatedHours) : null;

    const { rows } = await pool.query(
      `INSERT INTO np_tasks (
         project_id, task_key, phase_id, milestone_id, parent_task_id, title, description,
         assignee_id, creator_id, status, priority, labels, start_date, due_date, estimated_hours, completed_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id, task_key AS "taskKey", title, status, priority`,
      [
        found.project.id, taskKey, phaseId, milestoneId, parentTaskId, title,
        String(req.body?.description || '').trim().slice(0, 4000),
        assigneeId, req.user.id, status, priority, labels,
        req.body?.startDate || null, req.body?.dueDate || null,
        Number.isFinite(est) && est >= 0 ? est : null,
        status === 'completed' ? new Date().toISOString() : null
      ]
    );
    await logActivity(found.project, req.user.id, 'task.created', `Created task ${taskKey}: "${title}"`);
    return res.status(201).json({ task: rows[0] });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.patch('/projects/:id/tasks/:taskId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!isUuid(req.params.taskId)) return res.status(400).json({ error: 'Invalid taskId.' });

    const existingRes = await pool.query(`SELECT * FROM np_tasks WHERE id = $1 AND project_id = $2 AND deleted_at IS NULL`, [req.params.taskId, found.project.id]);
    const task = existingRes.rows[0];
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    const canEditAny = hasProjectRole(found.myRole, 'developer');
    const isAssignedContributor = found.myRole === 'contributor' && task.assignee_id === req.user.id;
    if (!canEditAny && !isAssignedContributor) {
      return res.status(403).json({ error: 'Insufficient permissions to update this task.' });
    }

    const status = req.body?.status !== undefined && VALID_TASK_STATUSES.has(req.body.status) ? req.body.status : task.status;
    const priority = req.body?.priority !== undefined && VALID_PRIORITIES.has(req.body.priority) ? req.body.priority : task.priority;
    const title = req.body?.title !== undefined ? (String(req.body.title).trim().slice(0, 200) || task.title) : task.title;
    const description = req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 4000) : task.description;
    const assigneeId = req.body?.assigneeId !== undefined ? (isUuid(req.body.assigneeId) ? req.body.assigneeId : null) : task.assignee_id;
    const dueDate = req.body?.dueDate !== undefined ? (req.body.dueDate || null) : task.due_date;
    const completedAt = status === 'completed' ? (task.completed_at || new Date().toISOString()) : null;

    await pool.query(
      `UPDATE np_tasks
       SET title=$2, description=$3, status=$4, priority=$5, assignee_id=$6, due_date=$7, completed_at=$8, updated_at=NOW()
       WHERE id=$1`,
      [task.id, title, description, status, priority, assigneeId, dueDate, completedAt]
    );
    if (status !== task.status) {
      await logActivity(found.project, req.user.id, status === 'completed' ? 'task.completed' : 'task.moved', `${task.task_key} → ${status.replace('_', ' ')}`);
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.delete('/projects/:id/tasks/:taskId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'admin')) return res.status(403).json({ error: 'Admin or owner role required to delete tasks.' });
    await pool.query(`UPDATE np_tasks SET deleted_at = NOW() WHERE id = $1 AND project_id = $2`, [req.params.taskId, found.project.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.post('/projects/:id/tasks/:taskId/comments', async (req, res, next) => {
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!body) return res.status(400).json({ error: 'Comment body is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'contributor')) return res.status(403).json({ error: 'Contributor role or higher required to comment.' });
    const { rows } = await pool.query(
      `INSERT INTO np_task_comments (task_id, author_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at AS "createdAt"`,
      [req.params.taskId, req.user.id, body]
    );
    return res.status(201).json({ comment: { ...rows[0], authorName: req.user.displayName || req.user.username } });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.post('/projects/:id/tasks/:taskId/dependencies', async (req, res, next) => {
  const depId = req.body?.dependsOnTaskId;
  if (!isUuid(depId) || depId === req.params.taskId) return res.status(400).json({ error: 'Valid dependsOnTaskId is required.' });
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) return res.status(403).json({ error: 'Developer role or higher required.' });
    await pool.query(
      `INSERT INTO np_task_dependencies (task_id, depends_on_task_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.params.taskId, depId]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.get('/projects/:id/tasks/:taskId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });
    if (!isUuid(req.params.taskId)) return res.status(400).json({ error: 'Invalid taskId.' });

    const tRes = await pool.query(
      `SELECT t.id, t.task_key AS "taskKey", t.phase_id AS "phaseId", t.milestone_id AS "milestoneId",
              t.parent_task_id AS "parentTaskId", t.title, t.description,
              t.assignee_id AS "assigneeId", u.display_name AS "assigneeName",
              t.status, t.priority, t.labels,
              t.start_date AS "startDate", t.due_date AS "dueDate",
              t.estimated_hours AS "estimatedHours",
              t.completed_at AS "completedAt", t.created_at AS "createdAt", t.updated_at AS "updatedAt"
       FROM np_tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.id = $1 AND t.project_id = $2 AND t.deleted_at IS NULL`,
      [req.params.taskId, found.project.id]
    );
    const task = tRes.rows[0];
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    const [subRes, comRes, depRes] = await Promise.all([
      pool.query(
        `SELECT id, task_key AS "taskKey", title, status, priority, due_date AS "dueDate"
         FROM np_tasks
         WHERE parent_task_id = $1 AND deleted_at IS NULL
         ORDER BY created_at ASC`,
        [task.id]
      ),
      pool.query(
        `SELECT c.id, c.body, c.created_at AS "createdAt", u.display_name AS "authorName"
         FROM np_task_comments c
         LEFT JOIN users u ON u.id = c.author_id
         WHERE c.task_id = $1
         ORDER BY c.created_at ASC`,
        [task.id]
      ),
      pool.query(
        `SELECT d.depends_on_task_id AS "id", dt.task_key AS "taskKey", dt.title, dt.status
         FROM np_task_dependencies d
         JOIN np_tasks dt ON dt.id = d.depends_on_task_id
         WHERE d.task_id = $1 AND dt.deleted_at IS NULL
         ORDER BY dt.task_key ASC`,
        [task.id]
      )
    ]);

    return res.status(200).json({
      task: {
        ...task,
        startDate: toDateStr(task.startDate),
        dueDate: toDateStr(task.dueDate)
      },
      subtasks: subRes.rows.map((s) => ({ ...s, dueDate: toDateStr(s.dueDate) })),
      comments: comRes.rows,
      dependencies: depRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

nexprojectsPlanningRouter.delete('/projects/:id/tasks/:taskId/dependencies/:depId', async (req, res, next) => {
  try {
    const found = await getAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!hasProjectRole(found.myRole, 'developer')) {
      return res.status(403).json({ error: 'Developer role or higher required.' });
    }
    await pool.query(
      `DELETE FROM np_task_dependencies WHERE task_id = $1 AND depends_on_task_id = $2`,
      [req.params.taskId, req.params.depId]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
