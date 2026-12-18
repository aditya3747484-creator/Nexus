-- ==============================================================================
-- NexProjects Phase C — Phases, Milestones, Tasks, Subtasks & Dependencies
-- ==============================================================================

CREATE TABLE IF NOT EXISTS np_project_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'completed')),
  start_date DATE,
  target_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_phases_project ON np_project_phases (project_id, position);

CREATE TABLE IF NOT EXISTS np_project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES np_project_phases(id) ON DELETE SET NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  due_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'completed')),
  depends_on_milestone_id UUID REFERENCES np_project_milestones(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_milestones_project ON np_project_milestones (project_id, due_date);

CREATE TABLE IF NOT EXISTS np_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  task_key VARCHAR(36) NOT NULL,
  phase_id UUID REFERENCES np_project_phases(id) ON DELETE SET NULL,
  milestone_id UUID REFERENCES np_project_milestones(id) ON DELETE SET NULL,
  parent_task_id UUID REFERENCES np_tasks(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  creator_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'todo'
    CHECK (status IN ('backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'completed')),
  priority VARCHAR(16) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'critical')),
  labels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  start_date DATE,
  due_date DATE,
  estimated_hours NUMERIC(6,2),
  position INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_tasks_project_status ON np_tasks (project_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_tasks_assignee ON np_tasks (assignee_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_tasks_milestone ON np_tasks (milestone_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_tasks_parent ON np_tasks (parent_task_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS np_task_dependencies (
  task_id UUID NOT NULL REFERENCES np_tasks(id) ON DELETE CASCADE,
  depends_on_task_id UUID NOT NULL REFERENCES np_tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id)
);

CREATE TABLE IF NOT EXISTS np_task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES np_tasks(id) ON DELETE CASCADE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_task_comments_task ON np_task_comments (task_id, created_at ASC);
