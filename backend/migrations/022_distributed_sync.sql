-- ==============================================================================
-- Nexus Chat - Migration 022: Distributed Intelligence, Sync & Checkpoints
-- ==============================================================================

CREATE TABLE IF NOT EXISTS activity_events (
  event_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id VARCHAR(128) NOT NULL,
  provider VARCHAR(32) NOT NULL,
  module VARCHAR(32) NOT NULL,
  content_id VARCHAR(128) NOT NULL,
  activity_type VARCHAR(32) NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  topic VARCHAR(100),
  artist VARCHAR(180),
  title VARCHAR(240),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  event_timestamp TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_events_user_time
  ON activity_events (user_id, event_timestamp DESC);

CREATE TABLE IF NOT EXISTS recommendation_models (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_version INTEGER NOT NULL,
  profile_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  nextube_recs JSONB NOT NULL DEFAULT '[]'::jsonb,
  nextune_recs JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_authoritative BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, model_version)
);

CREATE INDEX IF NOT EXISTS idx_rec_models_user_ver
  ON recommendation_models (user_id, model_version DESC);

CREATE TABLE IF NOT EXISTS device_sync_checkpoints (
  device_id VARCHAR(128) NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_event_sync_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_acked_model_version INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, user_id)
);
