import { useEffect, useRef, useState } from 'react';
import { ListPlus, Check, Plus } from 'lucide-react';
import { apiFetch } from '../api/client.js';

export default function AddToPlaylistMenu({ track, onAdded, buttonClassName = '' }) {
  const [open, setOpen] = useState(false);
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [addedId, setAddedId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setLoading(true);
    apiFetch('/api/music/playlists')
      .then((res) => setPlaylists(res.playlists || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!track) return null;

  const handleAddTo = async (playlistId, playlistName) => {
    try {
      await apiFetch(`/api/music/playlists/${playlistId}/items`, {
        method: 'POST',
        body: JSON.stringify({
          trackId: track.sourceType === 'jellyfin' ? null : track.id,
          externalKey: track.sourceType === 'jellyfin' ? String(track.id) : null,
          title: track.title,
          artist: track.artist,
          album: track.album,
          coverUrl: track.coverUrl,
          sourceType: track.sourceType || 'url',
          streamUrl: track.streamUrl,
          youtubeVideoId: track.youtubeVideoId || null
        })
      });
      setAddedId(playlistId);
      onAdded?.(playlistName);
      setTimeout(() => {
        setAddedId(null);
        setOpen(false);
      }, 650);
    } catch {
      // Ignore
    }
  };

  const handleCreateAndAdd = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const res = await apiFetch('/api/music/playlists', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (res.playlist) {
        setPlaylists((prev) => [res.playlist, ...prev]);
        setNewName('');
        await handleAddTo(res.playlist.id, res.playlist.name);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        title="Add to playlist"
        aria-label="Add to playlist"
        className={buttonClassName || 'p-2 rounded-xl nx-text-muted hover:text-[var(--nx-accent-text)] transition-colors'}
      >
        <ListPlus className="h-4 w-4" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 bottom-full mb-2 w-60 rounded-2xl border border-[var(--nx-border)] nx-surface shadow-2xl p-2.5 z-50 space-y-2"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted px-1">
            Add to Playlist
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1">
            {loading ? (
              <div className="text-xs nx-text-muted px-2 py-2">Loading playlists...</div>
            ) : playlists.length === 0 ? (
              <div className="text-xs nx-text-muted px-2 py-1.5">No playlists yet. Create one below!</div>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => handleAddTo(pl.id, pl.name)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 text-left transition-colors"
                >
                  <span className="truncate">{pl.name}</span>
                  {addedId === pl.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <span className="text-[10px] nx-text-muted shrink-0">
                      {pl.items?.length || 0}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          <form onSubmit={handleCreateAndAdd} className="flex items-center gap-1.5 pt-1.5 border-t border-[var(--nx-border)]">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New playlist name..."
              className="flex-1 min-w-0 rounded-xl border border-[var(--nx-border)] bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-[var(--nx-accent)]"
            />
            <button
              type="submit"
              disabled={!newName.trim() || creating}
              className="p-1.5 rounded-xl nx-accent-bg disabled:opacity-40 shrink-0"
              title="Create & add"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
