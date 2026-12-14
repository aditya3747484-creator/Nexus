-- ==============================================================================
-- Nexus Chat - Migration 007: WhatsApp-Style 24-Hour Statuses
-- ==============================================================================

CREATE TABLE IF NOT EXISTS user_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status_type VARCHAR(16) NOT NULL CHECK (status_type IN ('text', 'image')),
  text_content TEXT,
  bg_color VARCHAR(64),
  caption VARCHAR(300),
  mime_type VARCHAR(64),
  image_data BYTEA,
  viewed_by_partner_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_user_statuses_active
  ON user_statuses (user_id, expires_at DESC);
