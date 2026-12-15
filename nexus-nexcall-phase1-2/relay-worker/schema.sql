-- Nexus Cloud Relay - Cloudflare D1 Schema

CREATE TABLE IF NOT EXISTS relay_messages (
  client_message_id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  encrypted_payload TEXT NOT NULL,
  reply_to_client_id TEXT,
  sender_device_id TEXT NOT NULL,
  client_sequence_number INTEGER NOT NULL DEFAULT 0,
  message_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  relay_received_at TEXT NOT NULL,
  delivered_at TEXT,
  read_at TEXT,
  fedora_synced_at TEXT,
  relay_status TEXT NOT NULL DEFAULT 'accepted' CHECK (relay_status IN ('accepted', 'rejected')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'delivered', 'read')),
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synchronised', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_relay_recipient_delivery
  ON relay_messages (recipient_id, delivery_status, created_at);

CREATE INDEX IF NOT EXISTS idx_relay_sync_status
  ON relay_messages (sync_status, created_at);

CREATE INDEX IF NOT EXISTS idx_relay_sender_sync
  ON relay_messages (sender_id, sync_status, created_at);

CREATE TABLE IF NOT EXISTS revoked_devices (
  device_id TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL,
  reason TEXT
);

CREATE TABLE IF NOT EXISTS server_health (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL DEFAULT 'offline',
  last_heartbeat_at TEXT,
  last_sync_at TEXT,
  note TEXT
);

INSERT OR IGNORE INTO server_health (id, status) VALUES (1, 'offline');

CREATE TABLE IF NOT EXISTS relay_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS relay_login_attempts (
  ip_key TEXT NOT NULL,
  attempted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_relay_login_attempts_ip
  ON relay_login_attempts (ip_key, attempted_at);


CREATE TABLE IF NOT EXISTS call_logs (
  call_id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  caller_id TEXT NOT NULL,
  callee_id TEXT NOT NULL,
  call_type TEXT NOT NULL CHECK (call_type IN ('audio', 'video')),
  room_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'active', 'completed', 'declined', 'missed', 'failed')),
  end_reason TEXT,
  started_at TEXT NOT NULL,
  answered_at TEXT,
  ended_at TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synchronised')),
  fedora_synced_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_call_logs_sync
  ON call_logs (sync_status, created_at);
