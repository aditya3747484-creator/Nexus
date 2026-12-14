-- Persist per-user appearance preferences (theme, ambient effect, wallpaper, chat theme) across devices & incognito
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
