-- ==============================================================================
-- Nexus Chat - Migration 003: Per-User Clear Chat Timestamp
-- ==============================================================================

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS chat_cleared_at TIMESTAMPTZ;
