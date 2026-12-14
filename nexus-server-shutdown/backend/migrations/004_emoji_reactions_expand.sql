-- ==============================================================================
-- Nexus Chat - Migration 004: Support Any Unicode Emoji in Reactions
-- ==============================================================================

ALTER TABLE message_reactions
  ALTER COLUMN emoji TYPE VARCHAR(64);
