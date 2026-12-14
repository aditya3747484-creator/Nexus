-- Phase 1: Nextube YouTube Video Platform (independent from NexTune & Jellyfin)

CREATE TABLE IF NOT EXISTS nextube_videos (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  channel_id TEXT NOT NULL DEFAULT '',
  channel_title TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NOT NULL DEFAULT '',
  duration_text TEXT NOT NULL DEFAULT '',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  is_short BOOLEAN NOT NULL DEFAULT FALSE,
  topic TEXT NOT NULL DEFAULT 'general',
  view_count BIGINT NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ,
  is_unavailable BOOLEAN NOT NULL DEFAULT FALSE,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nextube_videos_topic ON nextube_videos(topic, is_short, cached_at DESC);

CREATE TABLE IF NOT EXISTS nextube_query_cache (
  cache_key TEXT PRIMARY KEY,
  video_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nextube_user_interests (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  explicit_selected BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, topic)
);

CREATE TABLE IF NOT EXISTS nextube_followed_channels (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  channel_title TEXT NOT NULL DEFAULT '',
  followed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, channel_id)
);

CREATE TABLE IF NOT EXISTS nextube_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL REFERENCES nextube_videos(video_id) ON DELETE CASCADE,
  watch_sec INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  skipped BOOLEAN NOT NULL DEFAULT FALSE,
  watched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nextube_history_user ON nextube_history(user_id, watched_at DESC);

CREATE TABLE IF NOT EXISTS nextube_saved_videos (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL REFERENCES nextube_videos(video_id) ON DELETE CASCADE,
  liked BOOLEAN NOT NULL DEFAULT TRUE,
  not_interested BOOLEAN NOT NULL DEFAULT FALSE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, video_id)
);

CREATE TABLE IF NOT EXISTS nextube_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  video_player_mode TEXT NOT NULL DEFAULT 'nextube' CHECK (video_player_mode IN ('nextube', 'inline')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
