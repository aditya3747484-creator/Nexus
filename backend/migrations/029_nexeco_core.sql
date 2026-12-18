-- NexEco Core Schema: Notes / App Update Planning, Zero-Knowledge Vault, Backups

CREATE TABLE IF NOT EXISTS eco_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_name TEXT NOT NULL DEFAULT 'Nexus',
  folder TEXT NOT NULL DEFAULT 'Planning',
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'idea',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eco_notes_user_updated
  ON eco_notes (user_id, pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_eco_notes_user_status
  ON eco_notes (user_id, status);

CREATE TABLE IF NOT EXISTS eco_vault_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'password',
  label TEXT NOT NULL,
  username TEXT,
  url TEXT,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eco_vault_user_updated
  ON eco_vault_items (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS eco_backups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  note_count INTEGER NOT NULL DEFAULT 0,
  vault_count INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eco_backups_user_created
  ON eco_backups (user_id, created_at DESC);
