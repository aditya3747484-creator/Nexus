import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import {
  PROJECT_ROLES,
  resolveEffectiveProjectRole,
  canEditProject,
  canDuplicateProject,
  canArchiveOrDeleteProject,
  canManageProjectMembers,
  canCreateProjectInWorkspace
} from '../middleware/projectAccess.js';

export const nexprojectsRouter = Router();

// Reuse existing NexID session + NexEco access gate
nexprojectsRouter.use(requireAuth);
nexprojectsRouter.use((req, res, next) => {
  if (req.user?.role === 'admin' || req.user?.nexecoAllowed === true) {
    return next();
  }
  return res.status(403).json({ error: 'NexEco access is currently disabled for your account.' });
});

const VALID_WORKSPACE_TYPES = new Set(['personal', 'organization', 'team', 'shared']);
const VALID_CATEGORIES = new Set([
  'software', 'web', 'mobile', 'desktop', 'research', 'infrastructure', 'business', 'personal', 'other'
]);
const VALID_STATUSES = new Set(['planning', 'active', 'on_hold', 'completed', 'archived']);
const VALID_PRIORITIES = new Set(['low', 'normal', 'high', 'critical']);
const VALID_VISIBILITIES = new Set(['private', 'workspace', 'public']);
const VALID_PROJECT_ROLES = new Set(PROJECT_ROLES);

function isUuid(v) {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56) || 'workspace';
}

function generateKeyCode(name) {
  const base = String(name || 'PRJ')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'PRJ';
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${base}-${suffix}`;
}

function cleanStringArray(raw, maxLen = 40, maxItems = 16) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((s) => String(s || '').trim().slice(0, maxLen)).filter(Boolean))].slice(0, maxItems);
  }
  if (typeof raw === 'string') {
    return [...new Set(raw.split(',').map((s) => s.trim().slice(0, maxLen)).filter(Boolean))].slice(0, maxItems);
  }
  return [];
}

function cleanUrl(raw) {
  const s = String(raw || '').trim().slice(0, 500);
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  return null;
}

async function logActivity(client, { workspaceId, projectId = null, actorId, action, summary, metadata = {} }) {
  await client.query(
    `INSERT INTO np_project_activities (workspace_id, project_id, actor_id, action, summary, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [workspaceId, projectId, actorId, action, summary, JSON.stringify(metadata)]
  );
}

async function ensurePersonalWorkspace(user) {
  const existing = await pool.query(
    `SELECT w.id, w.slug, w.name, w.description, w.type, w.logo_url AS "logoUrl",
            w.owner_id AS "ownerId", w.created_at AS "createdAt", w.updated_at AS "updatedAt",
            wm.role AS "myRole"
     FROM np_workspaces w
     JOIN np_workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $1
     WHERE w.type = 'personal' AND w.owner_id = $1 AND w.archived_at IS NULL
     LIMIT 1`,
    [user.id]
  );
  if (existing.rows[0]) return existing.rows[0];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const shortId = String(user.id).slice(0, 8);
    const slug = `personal-${slugify(user.username || 'user')}-${shortId}`;
    const name = `${user.displayName || user.username || 'Personal'}'s Workspace`;
    const wsRes = await client.query(
      `INSERT INTO np_workspaces (slug, name, description, type, owner_id)
       VALUES ($1, $2, $3, 'personal', $4)
       ON CONFLICT (slug) DO UPDATE SET updated_at = NOW()
       RETURNING id, slug, name, description, type, logo_url AS "logoUrl",
                 owner_id AS "ownerId", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [slug, name, 'Your personal NexProjects workspace.', user.id]
    );
    const ws = wsRes.rows[0];
    await client.query(
      `INSERT INTO np_workspace_members (workspace_id, user_id, role, invited_by)
       VALUES ($1, $2, 'owner', $2)
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [ws.id, user.id]
    );
    await client.query('COMMIT');
    return { ...ws, myRole: 'owner' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function loadProjectWithAccess(projectId, user) {
  if (!isUuid(projectId)) return null;
  const projRes = await pool.query(
    `SELECT * FROM np_projects WHERE id = $1 AND deleted_at IS NULL`,
    [projectId]
  );
  const project = projRes.rows[0];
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

function serializeProject(p, myRole, userId, tags = [], memberCount = 1) {
  return {
    id: p.id,
    workspaceId: p.workspace_id,
    keyCode: p.key_code,
    name: p.name,
    description: p.description,
    coverUrl: p.cover_url,
    category: p.category,
    ownerId: p.owner_id,
    ownerName: p.owner_name || null,
    status: p.status,
    priority: p.priority,
    visibility: p.visibility,
    startDate: p.start_date,
    targetDate: p.target_date,
    objectives: p.objectives || [],
    technologies: p.technologies || [],
    repoUrl: p.repo_url,
    docsUrl: p.docs_url,
    integrations: p.integrations || {},
    starred: Array.isArray(p.starred_by) ? p.starred_by.includes(userId) : false,
    archivedAt: p.archived_at,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    myRole,
    tags,
    memberCount: Number(memberCount) || 1
  };
}

// ---------- Workspaces ----------
nexprojectsRouter.get('/workspaces', async (req, res, next) => {
  try {
    await ensurePersonalWorkspace(req.user);
    const { rows } = await pool.query(
      `SELECT w.id, w.slug, w.name, w.description, w.type, w.logo_url AS "logoUrl",
              w.owner_id AS "ownerId", w.created_at AS "createdAt", w.updated_at AS "updatedAt",
              wm.role AS "myRole",
              (SELECT COUNT(*) FROM np_projects p WHERE p.workspace_id = w.id AND p.deleted_at IS NULL AND p.archived_at IS NULL)::int AS "projectCount",
              (SELECT COUNT(*) FROM np_workspace_members m WHERE m.workspace_id = w.id)::int AS "memberCount"
       FROM np_workspaces w
       JOIN np_workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $1
       WHERE w.archived_at IS NULL
       ORDER BY (w.type = 'personal') DESC, w.created_at ASC`,
      [req.user.id]
    );
    return res.status(200).json({ workspaces: rows });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/workspaces', async (req, res, next) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'Workspace name is required.' });
  const description = String(req.body?.description || '').trim().slice(0, 600);
  const type = VALID_WORKSPACE_TYPES.has(req.body?.type) ? req.body.type : 'team';
  const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const wsRes = await client.query(
      `INSERT INTO np_workspaces (slug, name, description, type, owner_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, slug, name, description, type, logo_url AS "logoUrl",
                 owner_id AS "ownerId", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [slug, name, description, type, req.user.id]
    );
    const ws = wsRes.rows[0];
    await client.query(
      `INSERT INTO np_workspace_members (workspace_id, user_id, role, invited_by)
       VALUES ($1, $2, 'owner', $2)`,
      [ws.id, req.user.id]
    );
    await logActivity(client, {
      workspaceId: ws.id,
      actorId: req.user.id,
      action: 'workspace.created',
      summary: `Created workspace "${name}"`
    });
    await client.query('COMMIT');
    return res.status(201).json({ workspace: { ...ws, myRole: 'owner', projectCount: 0, memberCount: 1 } });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

// Safe list of active NexEco users for project member invites
nexprojectsRouter.get('/users', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, display_name AS "displayName", role
       FROM users
       WHERE is_active = TRUE
       ORDER BY display_name ASC, username ASC
       LIMIT 100`
    );
    return res.status(200).json({ users: rows });
  } catch (err) {
    return next(err);
  }
});

// ---------- Projects ----------
nexprojectsRouter.get('/projects', async (req, res, next) => {
  try {
    const workspaceId = isUuid(req.query.workspaceId) ? req.query.workspaceId : null;
    const filter = String(req.query.filter || 'all');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const params = [req.user.id];

    let sql = `
      SELECT p.*,
             u.display_name AS owner_name,
             pm.role AS pm_role,
             wm.role AS wm_role,
             (SELECT COUNT(*) FROM np_project_members m WHERE m.project_id = p.id)::int AS member_count,
             COALESCE((SELECT ARRAY_AGG(t.tag ORDER BY t.tag) FROM np_project_tags t WHERE t.project_id = p.id), ARRAY[]::TEXT[]) AS tags
      FROM np_projects p
      LEFT JOIN users u ON u.id = p.owner_id
      LEFT JOIN np_project_members pm ON pm.project_id = p.id AND pm.user_id = $1
      LEFT JOIN np_workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = $1
      WHERE p.deleted_at IS NULL
        AND (
          p.owner_id = $1
          OR pm.user_id IS NOT NULL
          OR (p.visibility = 'workspace' AND wm.user_id IS NOT NULL)
          OR p.visibility = 'public'
        )
    `;

    if (workspaceId) {
      params.push(workspaceId);
      sql += ` AND p.workspace_id = $${params.length}`;
    }
    if (filter === 'archived') {
      sql += ` AND p.archived_at IS NOT NULL`;
    } else {
      sql += ` AND p.archived_at IS NULL`;
      if (filter === 'mine') sql += ` AND p.owner_id = $1`;
      if (filter === 'shared') sql += ` AND p.owner_id <> $1`;
      if (filter === 'starred') sql += ` AND $1 = ANY(p.starred_by)`;
    }

    sql += ` ORDER BY p.updated_at DESC LIMIT 200`;

    const { rows } = await pool.query(sql, params);
    let projects = rows
      .map((row) => {
        const myRole = resolveEffectiveProjectRole({
          user: req.user,
          project: row,
          projectMembership: row.pm_role ? { role: row.pm_role } : null,
          workspaceMembership: row.wm_role ? { role: row.wm_role } : null
        });
        return myRole ? serializeProject(row, myRole, req.user.id, row.tags || [], row.member_count) : null;
      })
      .filter(Boolean);

    if (q) {
      projects = projects.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.keyCode.toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return res.status(200).json({ projects });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects', async (req, res, next) => {
  const name = String(req.body?.name || '').trim().slice(0, 160);
  if (!name) return res.status(400).json({ error: 'Project name is required.' });

  let workspaceId = isUuid(req.body?.workspaceId) ? req.body.workspaceId : null;
  if (!workspaceId) {
    const personal = await ensurePersonalWorkspace(req.user);
    workspaceId = personal.id;
  }

  const wmRes = await pool.query(
    `SELECT role FROM np_workspace_members WHERE workspace_id = $1 AND user_id = $2`,
    [workspaceId, req.user.id]
  );
  if (!canCreateProjectInWorkspace(wmRes.rows[0])) {
    return res.status(403).json({ error: 'You do not have permission to create projects in this workspace.' });
  }

  const rawKey = String(req.body?.keyCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  const keyCode = rawKey || generateKeyCode(name);
  const description = String(req.body?.description || '').trim().slice(0, 4000);
  const category = VALID_CATEGORIES.has(req.body?.category) ? req.body.category : 'software';
  const status = VALID_STATUSES.has(req.body?.status) ? req.body.status : 'planning';
  const priority = VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : 'normal';
  const visibility = VALID_VISIBILITIES.has(req.body?.visibility) ? req.body.visibility : 'private';
  const startDate = req.body?.startDate || null;
  const targetDate = req.body?.targetDate || null;
  const objectives = cleanStringArray(req.body?.objectives, 120, 12);
  const technologies = cleanStringArray(req.body?.technologies, 40, 20);
  const tags = cleanStringArray(req.body?.tags, 32, 12);
  const repoUrl = cleanUrl(req.body?.repoUrl);
  const docsUrl = cleanUrl(req.body?.docsUrl);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pRes = await client.query(
      `INSERT INTO np_projects (
         workspace_id, key_code, name, description, category, owner_id,
         status, priority, visibility, start_date, target_date,
         objectives, technologies, repo_url, docs_url
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        workspaceId, keyCode, name, description, category, req.user.id,
        status, priority, visibility, startDate, targetDate,
        objectives, technologies, repoUrl, docsUrl
      ]
    );
    const project = pRes.rows[0];
    await client.query(
      `INSERT INTO np_project_members (project_id, user_id, role, invited_by)
       VALUES ($1, $2, 'owner', $2)`,
      [project.id, req.user.id]
    );
    for (const tag of tags) {
      await client.query(
        `INSERT INTO np_project_tags (project_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [project.id, tag]
      );
    }
    await logActivity(client, {
      workspaceId,
      projectId: project.id,
      actorId: req.user.id,
      action: 'project.created',
      summary: `Created project "${name}" (${keyCode})`
    });
    await client.query('COMMIT');
    return res.status(201).json({
      project: serializeProject({ ...project, owner_name: req.user.displayName }, 'owner', req.user.id, tags, 1)
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: `Project key "${keyCode}" is already in use.` });
    }
    return next(err);
  } finally {
    client.release();
  }
});

nexprojectsRouter.get('/projects/:id', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied to this project.' });

    const [tagsRes, membersRes, activityRes, ownerRes] = await Promise.all([
      pool.query(`SELECT tag, color FROM np_project_tags WHERE project_id = $1 ORDER BY tag`, [found.project.id]),
      pool.query(
        `SELECT m.user_id AS "userId", m.role, m.joined_at AS "joinedAt",
                u.username, u.display_name AS "displayName"
         FROM np_project_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.project_id = $1
         ORDER BY (m.role = 'owner') DESC, m.joined_at ASC`,
        [found.project.id]
      ),
      pool.query(
        `SELECT a.id, a.action, a.summary, a.metadata, a.created_at AS "createdAt",
                u.display_name AS "actorName"
         FROM np_project_activities a
         LEFT JOIN users u ON u.id = a.actor_id
         WHERE a.project_id = $1
         ORDER BY a.created_at DESC
         LIMIT 40`,
        [found.project.id]
      ),
      pool.query(`SELECT display_name FROM users WHERE id = $1`, [found.project.owner_id])
    ]);

    return res.status(200).json({
      project: serializeProject(
        { ...found.project, owner_name: ownerRes.rows[0]?.display_name || null },
        found.myRole,
        req.user.id,
        tagsRes.rows.map((r) => r.tag),
        membersRes.rows.length
      ),
      members: membersRes.rows,
      activity: activityRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.put('/projects/:id', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canEditProject(found.myRole)) {
      return res.status(403).json({ error: 'Only project owners or administrators can edit project settings.' });
    }

    const p = found.project;
    const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 160) : p.name;
    if (!name) return res.status(400).json({ error: 'Project name is required.' });
    const description = req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 4000) : p.description;
    const category = VALID_CATEGORIES.has(req.body?.category) ? req.body.category : p.category;
    const status = VALID_STATUSES.has(req.body?.status) ? req.body.status : p.status;
    const priority = VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : p.priority;
    const visibility = VALID_VISIBILITIES.has(req.body?.visibility) ? req.body.visibility : p.visibility;
    const startDate = req.body?.startDate !== undefined ? (req.body.startDate || null) : p.start_date;
    const targetDate = req.body?.targetDate !== undefined ? (req.body.targetDate || null) : p.target_date;
    const objectives = req.body?.objectives !== undefined ? cleanStringArray(req.body.objectives, 120, 12) : p.objectives;
    const technologies = req.body?.technologies !== undefined ? cleanStringArray(req.body.technologies, 40, 20) : p.technologies;
    const repoUrl = req.body?.repoUrl !== undefined ? cleanUrl(req.body.repoUrl) : p.repo_url;
    const docsUrl = req.body?.docsUrl !== undefined ? cleanUrl(req.body.docsUrl) : p.docs_url;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE np_projects
         SET name=$2, description=$3, category=$4, status=$5, priority=$6, visibility=$7,
             start_date=$8, target_date=$9, objectives=$10, technologies=$11,
             repo_url=$12, docs_url=$13, updated_at=NOW()
         WHERE id=$1
         RETURNING *`,
        [p.id, name, description, category, status, priority, visibility, startDate, targetDate, objectives, technologies, repoUrl, docsUrl]
      );
      if (req.body?.tags !== undefined) {
        const tags = cleanStringArray(req.body.tags, 32, 12);
        await client.query(`DELETE FROM np_project_tags WHERE project_id = $1`, [p.id]);
        for (const tag of tags) {
          await client.query(`INSERT INTO np_project_tags (project_id, tag) VALUES ($1, $2)`, [p.id, tag]);
        }
      }
      await logActivity(client, {
        workspaceId: p.workspace_id,
        projectId: p.id,
        actorId: req.user.id,
        action: status !== p.status ? 'project.status_changed' : 'project.updated',
        summary: status !== p.status ? `Changed status from ${p.status} to ${status}` : `Updated project "${name}"`
      });
      await client.query('COMMIT');
      return res.status(200).json({ project: serializeProject(upd.rows[0], found.myRole, req.user.id) });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects/:id/star', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const already = Array.isArray(found.project.starred_by) && found.project.starred_by.includes(req.user.id);
    if (already) {
      await pool.query(`UPDATE np_projects SET starred_by = array_remove(starred_by, $2) WHERE id = $1`, [found.project.id, req.user.id]);
    } else {
      await pool.query(`UPDATE np_projects SET starred_by = array_append(array_remove(starred_by, $2), $2) WHERE id = $1`, [found.project.id, req.user.id]);
    }
    return res.status(200).json({ starred: !already });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects/:id/archive', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canArchiveOrDeleteProject(found.myRole)) {
      return res.status(403).json({ error: 'Only the project owner can archive this project.' });
    }
    await pool.query(`UPDATE np_projects SET status = 'archived', archived_at = NOW(), updated_at = NOW() WHERE id = $1`, [found.project.id]);
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'project.archived',
      summary: `Archived project "${found.project.name}"`
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects/:id/restore', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canArchiveOrDeleteProject(found.myRole)) {
      return res.status(403).json({ error: 'Only the project owner can restore this project.' });
    }
    await pool.query(`UPDATE np_projects SET status = 'active', archived_at = NULL, updated_at = NOW() WHERE id = $1`, [found.project.id]);
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'project.restored',
      summary: `Restored project "${found.project.name}"`
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects/:id/duplicate', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canDuplicateProject(found.myRole)) {
      return res.status(403).json({ error: 'Developer role or higher is required to duplicate a project.' });
    }
    const p = found.project;
    const newName = `${p.name} (Copy)`.slice(0, 160);
    const newKey = generateKeyCode(newName);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const dupRes = await client.query(
        `INSERT INTO np_projects (
           workspace_id, key_code, name, description, category, owner_id,
           status, priority, visibility, objectives, technologies, repo_url, docs_url
         ) VALUES ($1,$2,$3,$4,$5,$6,'planning',$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [p.workspace_id, newKey, newName, p.description, p.category, req.user.id, p.priority, 'private', p.objectives, p.technologies, p.repo_url, p.docs_url]
      );
      const dup = dupRes.rows[0];
      await client.query(
        `INSERT INTO np_project_members (project_id, user_id, role, invited_by) VALUES ($1, $2, 'owner', $2)`,
        [dup.id, req.user.id]
      );
      await client.query(
        `INSERT INTO np_project_tags (project_id, tag, color)
         SELECT $1, tag, color FROM np_project_tags WHERE project_id = $2`,
        [dup.id, p.id]
      );
      await logActivity(client, {
        workspaceId: p.workspace_id,
        projectId: dup.id,
        actorId: req.user.id,
        action: 'project.duplicated',
        summary: `Duplicated from "${p.name}" (${p.key_code})`
      });
      await client.query('COMMIT');
      return res.status(201).json({ project: serializeProject(dup, 'owner', req.user.id) });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.delete('/projects/:id', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canArchiveOrDeleteProject(found.myRole)) {
      return res.status(403).json({ error: 'Only the project owner can delete this project.' });
    }
    await pool.query(`UPDATE np_projects SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1`, [found.project.id]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Project Members & Role Management ----------
nexprojectsRouter.post('/projects/:id/members', async (req, res, next) => {
  const userId = req.body?.userId;
  const role = VALID_PROJECT_ROLES.has(req.body?.role) ? req.body.role : 'contributor';
  if (!isUuid(userId)) return res.status(400).json({ error: 'Valid userId is required.' });

  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canManageProjectMembers(found.myRole, null, role)) {
      return res.status(403).json({ error: 'Insufficient permissions to invite member with this role.' });
    }
    const targetUser = await pool.query(`SELECT id, display_name FROM users WHERE id = $1 AND is_active = TRUE`, [userId]);
    if (!targetUser.rows[0]) return res.status(404).json({ error: 'User not found.' });

    await pool.query(
      `INSERT INTO np_project_members (project_id, user_id, role, invited_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [found.project.id, userId, role, req.user.id]
    );
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'member.invited',
      summary: `Added ${targetUser.rows[0].display_name} as ${role}`
    });
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.patch('/projects/:id/members/:userId', async (req, res, next) => {
  const targetUserId = req.params.userId;
  const newRole = VALID_PROJECT_ROLES.has(req.body?.role) ? req.body.role : null;
  if (!isUuid(targetUserId) || !newRole) {
    return res.status(400).json({ error: 'Valid userId and role are required.' });
  }

  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    const existing = await pool.query(`SELECT role FROM np_project_members WHERE project_id = $1 AND user_id = $2`, [found.project.id, targetUserId]);
    if (!existing.rows[0]) return res.status(404).json({ error: 'Member not found.' });

    if (!canManageProjectMembers(found.myRole, existing.rows[0].role, newRole)) {
      return res.status(403).json({ error: 'Insufficient permissions to change this member role.' });
    }
    if (targetUserId === found.project.owner_id && newRole !== 'owner') {
      return res.status(400).json({ error: 'Cannot demote the primary project owner.' });
    }

    await pool.query(`UPDATE np_project_members SET role = $3 WHERE project_id = $1 AND user_id = $2`, [found.project.id, targetUserId, newRole]);
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'member.role_updated',
      summary: `Updated member role to ${newRole}`
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.delete('/projects/:id/members/:userId', async (req, res, next) => {
  const targetUserId = req.params.userId;
  if (!isUuid(targetUserId)) return res.status(400).json({ error: 'Valid userId is required.' });

  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (targetUserId === found.project.owner_id) {
      return res.status(400).json({ error: 'Cannot remove the primary project owner.' });
    }
    const existing = await pool.query(`SELECT role FROM np_project_members WHERE project_id = $1 AND user_id = $2`, [found.project.id, targetUserId]);
    if (!existing.rows[0]) return res.status(404).json({ error: 'Member not found.' });

    if (!canManageProjectMembers(found.myRole, existing.rows[0].role, null)) {
      return res.status(403).json({ error: 'Insufficient permissions to remove this member.' });
    }

    await pool.query(`DELETE FROM np_project_members WHERE project_id = $1 AND user_id = $2`, [found.project.id, targetUserId]);
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'member.removed',
      summary: `Removed a member from project`
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Phase B: Global Dashboard Overview ----------
const DEFAULT_WIDGETS = ['status', 'team', 'dates', 'announcements', 'links', 'activity'];
const VALID_WIDGETS = new Set(DEFAULT_WIDGETS);

nexprojectsRouter.get('/overview', async (req, res, next) => {
  try {
    const workspaceId = isUuid(req.query.workspaceId) ? req.query.workspaceId : null;
    const params = [req.user.id];
    let wsClause = '';
    if (workspaceId) {
      params.push(workspaceId);
      wsClause = ` AND p.workspace_id = $${params.length}`;
    }

    const { rows } = await pool.query(
      `SELECT p.id, p.key_code AS "keyCode", p.name, p.status, p.category, p.priority,
              p.target_date AS "targetDate", p.starred_by, p.archived_at AS "archivedAt",
              p.updated_at AS "updatedAt"
       FROM np_projects p
       LEFT JOIN np_project_members pm ON pm.project_id = p.id AND pm.user_id = $1
       LEFT JOIN np_workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = $1
       WHERE p.deleted_at IS NULL
         AND (
           p.owner_id = $1
           OR pm.user_id IS NOT NULL
           OR (p.visibility = 'workspace' AND wm.user_id IS NOT NULL)
           OR p.visibility = 'public'
         )
         ${wsClause}
       ORDER BY p.updated_at DESC`,
      params
    );

    const stats = {
      total: 0,
      planning: 0,
      active: 0,
      onHold: 0,
      completed: 0,
      archived: 0,
      starred: 0
    };
    const byCategory = {};
    const upcomingDeadlines = [];
    const now = Date.now();

    for (const r of rows) {
      if (r.archivedAt) {
        stats.archived += 1;
        continue;
      }
      stats.total += 1;
      if (r.status === 'planning') stats.planning += 1;
      if (r.status === 'active') stats.active += 1;
      if (r.status === 'on_hold') stats.onHold += 1;
      if (r.status === 'completed') stats.completed += 1;
      if (Array.isArray(r.starred_by) && r.starred_by.includes(req.user.id)) stats.starred += 1;
      byCategory[r.category] = (byCategory[r.category] || 0) + 1;
      if (r.targetDate) {
        const due = new Date(r.targetDate).getTime();
        if (Number.isFinite(due) && due >= now - 86400000 * 7) {
          upcomingDeadlines.push({
            id: r.id,
            keyCode: r.keyCode,
            name: r.name,
            status: r.status,
            priority: r.priority,
            targetDate: r.targetDate
          });
        }
      }
    }

    upcomingDeadlines.sort((a, b) => new Date(a.targetDate) - new Date(b.targetDate));

    const projectIds = rows.map((r) => r.id);
    let recentActivity = [];
    if (projectIds.length > 0) {
      const actRes = await pool.query(
        `SELECT a.id, a.project_id AS "projectId", a.action, a.summary, a.created_at AS "createdAt",
                u.display_name AS "actorName", p.name AS "projectName", p.key_code AS "keyCode"
         FROM np_project_activities a
         LEFT JOIN users u ON u.id = a.actor_id
         LEFT JOIN np_projects p ON p.id = a.project_id
         WHERE a.project_id = ANY($1::uuid[])
         ORDER BY a.created_at DESC
         LIMIT 15`,
        [projectIds]
      );
      recentActivity = actRes.rows;
    }

    return res.status(200).json({
      stats,
      byCategory,
      upcomingDeadlines: upcomingDeadlines.slice(0, 8),
      recentActivity
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- Phase B: Per-Project Dashboard Widgets & Announcements ----------
nexprojectsRouter.get('/projects/:id/widgets', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const { rows } = await pool.query(
      `SELECT widgets FROM np_user_widget_prefs WHERE user_id = $1 AND project_id = $2`,
      [req.user.id, found.project.id]
    );
    const widgets = Array.isArray(rows[0]?.widgets) ? rows[0].widgets : DEFAULT_WIDGETS;
    return res.status(200).json({
      widgets,
      announcements: Array.isArray(found.project.announcements) ? found.project.announcements : []
    });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.put('/projects/:id/widgets', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!found.myRole) return res.status(403).json({ error: 'Access denied.' });

    const raw = Array.isArray(req.body?.widgets) ? req.body.widgets : DEFAULT_WIDGETS;
    const widgets = [...new Set(raw.filter((w) => VALID_WIDGETS.has(w)))];
    await pool.query(
      `INSERT INTO np_user_widget_prefs (user_id, project_id, widgets, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (user_id, project_id) DO UPDATE SET widgets = EXCLUDED.widgets, updated_at = NOW()`,
      [req.user.id, found.project.id, JSON.stringify(widgets)]
    );
    return res.status(200).json({ widgets });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.post('/projects/:id/announcements', async (req, res, next) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 1000);
  if (!title) return res.status(400).json({ error: 'Announcement title is required.' });

  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canEditProject(found.myRole)) {
      return res.status(403).json({ error: 'Only owners or administrators can post announcements.' });
    }
    const existing = Array.isArray(found.project.announcements) ? found.project.announcements : [];
    const entry = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      body,
      authorName: req.user.displayName || req.user.username,
      createdAt: new Date().toISOString()
    };
    const nextList = [entry, ...existing].slice(0, 20);
    await pool.query(
      `UPDATE np_projects SET announcements = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [found.project.id, JSON.stringify(nextList)]
    );
    await logActivity(pool, {
      workspaceId: found.project.workspace_id,
      projectId: found.project.id,
      actorId: req.user.id,
      action: 'project.announcement_posted',
      summary: `Posted announcement "${title}"`
    });
    return res.status(201).json({ announcements: nextList });
  } catch (err) {
    return next(err);
  }
});

nexprojectsRouter.delete('/projects/:id/announcements/:annId', async (req, res, next) => {
  try {
    const found = await loadProjectWithAccess(req.params.id, req.user);
    if (!found) return res.status(404).json({ error: 'Project not found.' });
    if (!canEditProject(found.myRole)) {
      return res.status(403).json({ error: 'Only owners or administrators can remove announcements.' });
    }
    const existing = Array.isArray(found.project.announcements) ? found.project.announcements : [];
    const nextList = existing.filter((a) => a.id !== req.params.annId);
    await pool.query(
      `UPDATE np_projects SET announcements = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [found.project.id, JSON.stringify(nextList)]
    );
    return res.status(200).json({ announcements: nextList });
  } catch (err) {
    return next(err);
  }
});
