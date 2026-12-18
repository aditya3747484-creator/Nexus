-- ==============================================================================
-- NexProjects Phase B — Dashboards, Announcements & Widget Preferences
-- ==============================================================================

ALTER TABLE np_projects
  ADD COLUMN IF NOT EXISTS announcements JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS np_user_widget_prefs (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  widgets JSONB NOT NULL DEFAULT '["status","team","dates","announcements","links","activity"]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_np_widget_prefs_user ON np_user_widget_prefs (user_id);
