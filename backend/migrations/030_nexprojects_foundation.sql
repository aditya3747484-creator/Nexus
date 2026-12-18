-- ==============================================================================
-- NexProjects Phase A — Foundation Schema
-- Reuses existing Nexus/NexEco users(id) table (no duplicate identity store).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS np_workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type VARCHAR(20) NOT NULL DEFAULT 'personal'
    CHECK (type IN ('personal', 'organization', 'team', 'shared')),
  logo_url TEXT,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_workspaces_owner ON np_workspaces (owner_id);
CREATE INDEX IF NOT EXISTS idx_np_workspaces_type ON np_workspaces (type);

CREATE TABLE IF NOT EXISTS np_workspace_members (
  workspace_id UUID NOT NULL REFERENCES np_workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_np_workspace_members_user ON np_workspace_members (user_id);

CREATE TABLE IF NOT EXISTS np_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES np_workspaces(id) ON DELETE CASCADE,
  key_code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  category VARCHAR(32) NOT NULL DEFAULT 'software'
    CHECK (category IN (
      'software', 'web', 'mobile', 'desktop',
      'research', 'infrastructure', 'business', 'personal', 'other'
    )),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'planning'
    CHECK (status IN ('planning', 'active', 'on_hold', 'completed', 'archived')),
  priority VARCHAR(16) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'critical')),
  visibility VARCHAR(16) NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'workspace', 'public')),
  start_date DATE,
  target_date DATE,
  objectives TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  technologies TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  repo_url TEXT,
  docs_url TEXT,
  integrations JSONB NOT NULL DEFAULT '{}'::jsonb,
  starred_by UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  archived_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_projects_workspace ON np_projects (workspace_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_projects_owner ON np_projects (owner_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_projects_status ON np_projects (status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_np_projects_updated ON np_projects (updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS np_project_members (
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'contributor'
    CHECK (role IN ('owner', 'admin', 'developer', 'contributor', 'viewer')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_np_project_members_user ON np_project_members (user_id);

CREATE TABLE IF NOT EXISTS np_project_tags (
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  tag VARCHAR(40) NOT NULL,
  color VARCHAR(24) NOT NULL DEFAULT '#8B9CF7',
  PRIMARY KEY (project_id, tag)
);

CREATE TABLE IF NOT EXISTS np_project_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES np_workspaces(id) ON DELETE CASCADE,
  project_id UUID REFERENCES np_projects(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_activities_project_created
  ON np_project_activities (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_np_activities_workspace_created
  ON np_project_activities (workspace_id, created_at DESC);
