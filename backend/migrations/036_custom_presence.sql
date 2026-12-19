-- Custom Chat Presence, Availability Status & Privacy Controls

ALTER TABLE user_live_status
  ADD COLUMN IF NOT EXISTS presence_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS status_emoji TEXT,
  ADD COLUMN IF NOT EXISTS status_text TEXT,
  ADD COLUMN IF NOT EXISTS status_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS default_status TEXT NOT NULL DEFAULT 'active';

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS presence_visibility TEXT NOT NULL DEFAULT 'everyone',
  ADD COLUMN IF NOT EXISTS share_last_seen BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS share_custom_status BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS invisible_mode BOOLEAN NOT NULL DEFAULT FALSE;
