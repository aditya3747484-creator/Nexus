-- ==============================================================================
-- Nexus Chat - Migration 006: Mood Status & Floating Busy Note
-- ==============================================================================

CREATE TABLE IF NOT EXISTS user_live_status (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mood_emoji VARCHAR(16),
  mood_label VARCHAR(40),
  floating_note VARCHAR(160),
  floating_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
