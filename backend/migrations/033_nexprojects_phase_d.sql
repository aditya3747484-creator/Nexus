-- ==============================================================================
-- NexProjects Phase D — NexEco Integrations (NexNotes, Nextcloud, Adapters)
-- Never duplicates eco_notes editor, vault crypto, or Nextcloud file storage.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS np_project_doc_links (
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  note_id UUID NOT NULL REFERENCES eco_notes(id) ON DELETE CASCADE,
  section_label VARCHAR(40) NOT NULL DEFAULT 'Overview',
  linked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, note_id)
);

CREATE TABLE IF NOT EXISTS np_project_file_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  name VARCHAR(180) NOT NULL,
  nextcloud_path TEXT NOT NULL DEFAULT '',
  url TEXT,
  added_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_np_file_links_project ON np_project_file_links (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS np_project_integrations (
  project_id UUID NOT NULL REFERENCES np_projects(id) ON DELETE CASCADE,
  provider VARCHAR(40) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, provider)
);
