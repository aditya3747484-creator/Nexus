-- ==============================================================================
-- Nexus Chat - Migration 009: Document Attachments
-- ==============================================================================

ALTER TABLE message_attachments
  DROP CONSTRAINT IF EXISTS message_attachments_attachment_type_check;

ALTER TABLE message_attachments
  ADD CONSTRAINT message_attachments_attachment_type_check
  CHECK (attachment_type IN ('image', 'audio', 'document'));
