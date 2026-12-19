-- Backblaze B2 object storage support for message attachments.
-- Existing attachments remain stored in Postgres (storage_provider = 'postgres', data NOT NULL).
-- New uploads store the file in B2 (storage_provider = 'b2', storage_key set, data NULL).

ALTER TABLE message_attachments
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'postgres',
  ADD COLUMN IF NOT EXISTS storage_key TEXT;

ALTER TABLE message_attachments
  ALTER COLUMN data DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_message_attachments_storage_key
  ON message_attachments (storage_key)
  WHERE storage_key IS NOT NULL;
