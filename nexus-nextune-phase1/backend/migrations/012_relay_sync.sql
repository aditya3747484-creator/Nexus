-- ==============================================================================
-- Nexus Chat - Migration 012: Three-Layer Relay & Sync Support
-- ==============================================================================

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS client_message_id UUID,
  ADD COLUMN IF NOT EXISTS sender_device_id TEXT,
  ADD COLUMN IF NOT EXISTS client_sequence_number BIGINT,
  ADD COLUMN IF NOT EXISTS relay_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fedora_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_msg_id
  ON messages (client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS relay_devices (
  device_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_label TEXT,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  last_token_issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_relay_devices_user
  ON relay_devices (user_id, is_revoked);
