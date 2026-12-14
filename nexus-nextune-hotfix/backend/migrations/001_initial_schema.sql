-- ==============================================================================
-- Nexus Chat - Migration 001: Initial Normalized Schema
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Schema migrations tracking
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (Strictly controlled: 2 messaging users + optional separate admin)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(255) UNIQUE,
  display_name VARCHAR(100) NOT NULL,
  avatar_url TEXT,
  password_hash TEXT NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_active ON users (role, is_active);

-- 3. User Settings & Privacy Consent Preferences
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme VARCHAR(16) NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  share_online_status BOOLEAN NOT NULL DEFAULT TRUE,
  share_read_receipts BOOLEAN NOT NULL DEFAULT TRUE,
  share_typing_indicator BOOLEAN NOT NULL DEFAULT TRUE,
  share_security_events BOOLEAN NOT NULL DEFAULT TRUE,
  notify_new_login BOOLEAN NOT NULL DEFAULT TRUE,
  notify_new_message BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Sessions (PostgreSQL-backed Express sessions + device metadata)
CREATE TABLE IF NOT EXISTS sessions (
  sid VARCHAR(255) PRIMARY KEY,
  sess JSONB NOT NULL,
  expire TIMESTAMPTZ NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  device_type VARCHAR(32),
  os_name VARCHAR(64),
  browser_name VARCHAR(64),
  ip_approx VARCHAR(64),
  user_agent TEXT,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions (expire);
CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions (user_id, is_revoked, expire);

-- 5. Messages (One-to-one private messaging with reply, edit, soft-delete)
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reply_to_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  is_edited BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_distinct_participants CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_recipient
  ON messages (sender_id, recipient_id, created_at DESC);

-- 6. Message Read & Delivery Receipts
CREATE TABLE IF NOT EXISTS message_read_receipts (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_receipts_user_unread
  ON message_read_receipts (user_id, read_at)
  WHERE read_at IS NULL;

-- 7. Login Events (Transparent login history)
CREATE TABLE IF NOT EXISTS login_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  username_attempted VARCHAR(64) NOT NULL,
  success BOOLEAN NOT NULL,
  failure_reason VARCHAR(128),
  device_type VARCHAR(32),
  os_name VARCHAR(64),
  browser_name VARCHAR(64),
  ip_approx VARCHAR(64),
  user_agent TEXT,
  session_id VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_events_user_created
  ON login_events (user_id, created_at DESC);

-- 8. Security Notifications (Personal & consent-based shared alerts)
CREATE TABLE IF NOT EXISTS security_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(64) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_shared_with_partner BOOLEAN NOT NULL DEFAULT FALSE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_notifications_user_created
  ON security_notifications (user_id, created_at DESC);

-- 9. Password Recovery Tokens (Hashed one-time codes / email tokens)
CREATE TABLE IF NOT EXISTS password_recovery_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_type VARCHAR(32) NOT NULL CHECK (token_type IN ('email_token', 'one_time_code')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recovery_tokens_user_active
  ON password_recovery_tokens (user_id, expires_at)
  WHERE used_at IS NULL;

-- 10. Audit Logs (Administrative & critical security actions)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('user', 'admin', 'system')),
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64),
  target_id VARCHAR(128),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_approx VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
