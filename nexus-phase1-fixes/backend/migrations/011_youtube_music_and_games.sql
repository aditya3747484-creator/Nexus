-- ==============================================================================
-- Nexus Chat - Migration 011: Allow YouTube / YouTube Music tracks in library
-- ==============================================================================

ALTER TABLE music_tracks
  DROP CONSTRAINT IF EXISTS music_tracks_source_type_check;

ALTER TABLE music_tracks
  ADD CONSTRAINT music_tracks_source_type_check
  CHECK (source_type IN ('upload', 'url', 'jellyfin', 'youtube'));
