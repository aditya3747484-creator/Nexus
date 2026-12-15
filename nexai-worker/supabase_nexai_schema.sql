-- NexAI (OpenAI × Nexus) — Supabase Managed PostgreSQL Schema
-- Run this once in Supabase → SQL Editor

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS nexai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'New Chat',
  summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nexai_conversations_user
  ON nexai_conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS nexai_messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES nexai_conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  tool_calls JSONB,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nexai_messages_conv
  ON nexai_messages(conversation_id, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS nexai_memories (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  fact TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'preference',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nexai_memories_user
  ON nexai_memories(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexai_settings (
  user_id TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  model TEXT NOT NULL DEFAULT 'gpt-4.1-mini',
  max_output_tokens INTEGER NOT NULL DEFAULT 1200,
  daily_token_limit INTEGER NOT NULL DEFAULT 100000,
  monthly_token_limit INTEGER NOT NULL DEFAULT 2000000,
  ntfy_topic TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nexai_usage_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nexai_usage_user_date
  ON nexai_usage_logs(user_id, created_at DESC);

-- Strict Row-Level Security: block all anon/public access; Cloudflare Worker uses sb_secret_/service_role
ALTER TABLE nexai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexai_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexai_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexai_usage_logs ENABLE ROW LEVEL SECURITY;
