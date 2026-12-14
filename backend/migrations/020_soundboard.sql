CREATE TABLE IF NOT EXISTS soundboard_clips (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  emoji VARCHAR(16) NOT NULL DEFAULT '🔊',
  mime_type VARCHAR(80) NOT NULL DEFAULT 'audio/mpeg',
  audio_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_soundboard_clips_created_at
  ON soundboard_clips(created_at DESC);
