-- Account-wise standalone cloud files stored in Backblaze B2.
-- Chat attachments continue to live in message_attachments.

CREATE TABLE IF NOT EXISTS cloud_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  category TEXT NOT NULL DEFAULT 'document',
  size_bytes BIGINT NOT NULL DEFAULT 0,
  storage_provider TEXT NOT NULL DEFAULT 'b2',
  storage_key TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cloud_files_owner_created
  ON cloud_files (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cloud_files_storage_key
  ON cloud_files (storage_key);
