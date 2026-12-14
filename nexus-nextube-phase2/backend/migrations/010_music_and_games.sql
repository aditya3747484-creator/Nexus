-- ==============================================================================
-- Nexus Chat - Migration 010: Nexus Music & Couple Games
-- ==============================================================================

CREATE TABLE IF NOT EXISTS music_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  artist VARCHAR(140),
  album VARCHAR(140),
  cover_url TEXT,
  source_type VARCHAR(20) NOT NULL DEFAULT 'url' CHECK (source_type IN ('upload', 'url', 'jellyfin')),
  audio_url TEXT,
  mime_type VARCHAR(80),
  audio_data BYTEA,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_music_tracks_created
  ON music_tracks (created_at DESC);

CREATE TABLE IF NOT EXISTS music_favorites (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, track_id)
);

CREATE TABLE IF NOT EXISTS music_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
  added_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_music_queue_created
  ON music_queue (created_at ASC);

CREATE TABLE IF NOT EXISTS jellyfin_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  server_url TEXT NOT NULL,
  api_key TEXT NOT NULL,
  jellyfin_user_id TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS couple_game_state (
  game_key VARCHAR(64) PRIMARY KEY,
  state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
