CREATE TABLE IF NOT EXISTS favourite_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  sender_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_favourite_messages_unique_msg
  ON favourite_messages(message_id)
  WHERE message_id IS NOT NULL;
