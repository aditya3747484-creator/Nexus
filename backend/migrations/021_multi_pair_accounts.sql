-- ==============================================================================
-- Nexus Chat - Migration 021: Multi-Pair Accounts & Pair-Scoped State
-- ==============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS partner_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_users_partner_id ON users(partner_id);

-- Auto-pair existing 2 messaging users if neither has a partner_id yet
DO $$
DECLARE
  u1 UUID;
  u2 UUID;
BEGIN
  SELECT id INTO u1 FROM users WHERE role = 'user' ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO u2 FROM users WHERE role = 'user' AND id <> u1 ORDER BY created_at ASC LIMIT 1;
  IF u1 IS NOT NULL AND u2 IS NOT NULL THEN
    UPDATE users SET partner_id = u2 WHERE id = u1 AND partner_id IS NULL;
    UPDATE users SET partner_id = u1 WHERE id = u2 AND partner_id IS NULL;
  END IF;
END $$;

-- Scope couple_game_state per pair_key instead of global single-row per game_key
ALTER TABLE couple_game_state
  ADD COLUMN IF NOT EXISTS pair_key VARCHAR(128) NOT NULL DEFAULT 'default';

DO $$
DECLARE
  u1 UUID;
  u2 UUID;
  pkey TEXT;
BEGIN
  SELECT id INTO u1 FROM users WHERE role = 'user' ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO u2 FROM users WHERE role = 'user' AND id <> u1 ORDER BY created_at ASC LIMIT 1;
  IF u1 IS NOT NULL AND u2 IS NOT NULL THEN
    IF u1::text < u2::text THEN
      pkey := u1::text || ':' || u2::text;
    ELSE
      pkey := u2::text || ':' || u1::text;
    END IF;
    UPDATE couple_game_state SET pair_key = pkey WHERE pair_key = 'default';
  END IF;
END $$;

ALTER TABLE couple_game_state DROP CONSTRAINT IF EXISTS couple_game_state_pkey;
ALTER TABLE couple_game_state ADD PRIMARY KEY (pair_key, game_key);
