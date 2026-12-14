import { useEffect, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  Heart,
  ListMusic,
  Clock,
  Sparkles,
  Plus,
  Trash2,
  X,
  Radio,
  Music2,
  Loader2
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

const DISCOVERY_MOODS = [
  { label: 'Trending Hits', query: 'top trending songs 2026' },
  { label: 'Romantic Vibes', query: 'hindi romantic lofi songs' },
  { label: 'Late Night Chill', query: 'late night chill lofi beats' },
  { label: 'Bollywood Mix', query: 'latest bollywood hit songs' },
  { label: 'Pop Anthems', query: 'english pop hits playlist' },
  { label: 'Workout Energy', query: 'gym workout phonk hype music' }
];

function toPlayableTrack(item) {
  return {
    id: `nextune:${item.videoId}`,
    provider: 'nextune',
    sourceType: 'youtube',
    youtubeId: item.videoId,
    videoId: item.videoId,
    title: item.title || 'Untitled Track',
    artist: item.artist || 'YouTube Music',
    album: 'NexTune',
    coverUrl: item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
    durationText: item.durationText || ''
  };
}

export default function NexTuneView({
  currentTrack = null,
  isPlaying = false,
  onPlayTrack,
  onTogglePlay
}) {
  const [section, setSection] = useState('search'); // 'search' | 'liked' | 'playlists' | 'history'
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState([]);
  const [liked, setLiked] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [creatingPl, setCreatingPl] = useState(false);
  const [activePlaylistId, setActivePlaylistId] = useState(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState(null);
  const [notice, setNotice] = useState('');

  const loadLibrary = async () => {
    setLoadingLibrary(true);
    try {
      const data = await apiFetch('/api/nextune/library');
      setLiked(data.liked || []);
      setPlaylists(data.playlists || []);
      setHistory(data.history || []);
    } catch {
      // Ignore
    } finally {
      setLoadingLibrary(false);
    }
  };

  useEffect(() => {
    loadLibrary();
  }, []);

  const runSearch = async (qText) => {
    const clean = String(qText || '').trim();
    if (!clean) return;
    setSection('search');
    setSearching(true);
    setSearchError('');
    try {
      const data = await apiFetch(`/api/nextune/search?q=${encodeURIComponent(clean)}`);
      setResults(data.items || []);
      if (!data.items?.length) {
        setSearchError('No songs found. Try another title or artist.');
      }
    } catch (err) {
      setSearchError(err.message || 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    runSearch(query);
  };

  const handlePlayItem = (item, list) => {
    const track = toPlayableTrack(item);
    const active = currentTrack?.id === track.id;
    if (active) {
      onTogglePlay?.();
      return;
    }
    const queue = (list || [item]).map(toPlayableTrack);
    onPlayTrack?.(track, queue);
    apiFetch('/api/nextune/history', {
      method: 'POST',
      body: JSON.stringify({
        videoId: item.videoId,
        title: item.title,
        artist: item.artist,
        thumbnailUrl: item.thumbnailUrl,
        durationText: item.durationText
      })
    })
      .then(() => {
        setHistory((prev) => [
          { ...item, id: `local-${Date.now()}` },
          ...prev.filter((h) => h.videoId !== item.videoId)
        ].slice(0, 40));
      })
      .catch(() => {});
  };

  const likedIds = new Set(liked.map((t) => t.videoId));

  const toggleLike = async (item) => {
    const isLiked = likedIds.has(item.videoId);
    try {
      if (isLiked) {
        await apiFetch(`/api/nextune/liked/${encodeURIComponent(item.videoId)}`, { method: 'DELETE' });
        setLiked((prev) => prev.filter((t) => t.videoId !== item.videoId));
      } else {
        await apiFetch('/api/nextune/liked', {
          method: 'POST',
          body: JSON.stringify({
            videoId: item.videoId,
            title: item.title,
            artist: item.artist,
            thumbnailUrl: item.thumbnailUrl,
            durationText: item.durationText
          })
        });
        setLiked((prev) => [item, ...prev.filter((t) => t.videoId !== item.videoId)]);
      }
    } catch {
      // Ignore
    }
  };

  const createPlaylist = async (e) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name || creatingPl) return;
    setCreatingPl(true);
    try {
      const data = await apiFetch('/api/nextune/playlists', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (data.playlist) {
        setPlaylists((prev) => [data.playlist, ...prev]);
        setNewPlaylistName('');
      }
    } catch {
      // Ignore
    } finally {
      setCreatingPl(false);
    }
  };

  const addTrackToPlaylist = async (playlistId, item) => {
    try {
      await apiFetch(`/api/nextune/playlists/${playlistId}/items`, {
        method: 'POST',
        body: JSON.stringify({
          videoId: item.videoId,
          title: item.title,
          artist: item.artist,
          thumbnailUrl: item.thumbnailUrl,
          durationText: item.durationText
        })
      });
      setPlaylistPickerTrack(null);
      setNotice(`Added "${item.title}" to playlist.`);
      setTimeout(() => setNotice(''), 2500);
      loadLibrary();
    } catch {
      // Ignore
    }
  };

  const deletePlaylist = async (playlistId) => {
    try {
      await apiFetch(`/api/nextune/playlists/${playlistId}`, { method: 'DELETE' });
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (activePlaylistId === playlistId) setActivePlaylistId(null);
    } catch {
      // Ignore
    }
  };

  const renderSongRow = (item, list) => {
    const active = currentTrack?.id === `nextune:${item.videoId}`;
    const isLiked = likedIds.has(item.videoId);
    return (
      <div
        key={`${item.videoId}-${item.id || ''}`}
        onClick={() => handlePlayItem(item, list)}
        className={`group flex items-center justify-between gap-2.5 sm:gap-3 px-2.5 sm:px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer ${
          active
            ? 'bg-emerald-500/15 border border-emerald-500/30'
            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-lg shrink-0 overflow-hidden relative bg-zinc-800/50">
            <img
              src={item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
              alt=""
              className="h-full w-full object-cover"
            />
            <div
              className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              {active && isPlaying ? (
                <Pause className="h-5 w-5 text-white" />
              ) : (
                <Play className="h-5 w-5 text-white ml-0.5" />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className={`text-sm font-semibold truncate ${active ? 'text-emerald-400' : ''}`}>
              {item.title}
            </div>
            <div className="text-xs nx-text-muted truncate mt-0.5">
              {item.artist}
              {item.durationText ? ` • ${item.durationText}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => toggleLike(item)}
            title={isLiked ? 'Remove from NexTune Liked' : 'Save to NexTune Liked'}
            className={`p-2 rounded-full transition-colors ${
              isLiked ? 'text-rose-500' : 'nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setPlaylistPickerTrack(item)}
            title="Add to NexTune Playlist"
            className="p-2 rounded-full nx-text-muted hover:text-[var(--nx-text)]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || null;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-28">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* NexTune Hero + Prominent Search Bar */}
        <div className="rounded-3xl border border-[var(--nx-border)] bg-gradient-to-br from-rose-600/20 via-[var(--nx-surface)] to-indigo-600/20 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-lg flex items-center justify-center shrink-0">
                <Radio className="h-6 w-6" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-rose-400">
                  YouTube Music Powered • Free Streaming
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">NexTune</h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'search', label: 'Search', icon: Search },
                { id: 'liked', label: `Liked (${liked.length})`, icon: Heart },
                { id: 'playlists', label: `Playlists (${playlists.length})`, icon: ListMusic },
                { id: 'history', label: 'Recent', icon: Clock }
              ].map((t) => {
                const Icon = t.icon;
                const active = section === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSection(t.id);
                      setActivePlaylistId(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      active
                        ? 'nx-accent-bg shadow-sm'
                        : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Bar */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 nx-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any song, artist, or music on YouTube Music..."
                className="w-full rounded-2xl border border-[var(--nx-border)] bg-black/20 dark:bg-black/35 pl-10 pr-9 py-2.5 text-sm outline-none focus:border-[var(--nx-accent)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 nx-text-muted hover:text-[var(--nx-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching || !query.trim()}
              className="px-4 py-2.5 rounded-2xl nx-accent-bg text-xs sm:text-sm font-bold shadow-md disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>Search</span>
            </button>
          </form>

          {/* Quick Discovery Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {DISCOVERY_MOODS.map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={() => {
                  setQuery(m.query);
                  runSearch(m.query);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)] transition-colors"
              >
                <Sparkles className="h-3 w-3 nx-accent-text" />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-emerald-400">
            {notice}
          </div>
        )}

        {/* Section Content */}
        {section === 'search' && (
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">
                {results.length > 0 ? `Results (${results.length})` : 'Discover Music'}
              </h2>
            </div>
            {searching && (
              <div className="py-10 flex items-center justify-center gap-2 text-xs nx-text-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Searching YouTube Music...</span>
              </div>
            )}
            {!searching && searchError && (
              <div className="py-8 text-center text-xs text-amber-400">{searchError}</div>
            )}
            {!searching && !searchError && results.length === 0 && (
              <div className="py-10 text-center space-y-2">
                <Music2 className="h-9 w-9 mx-auto nx-text-muted opacity-60" />
                <p className="text-xs nx-text-muted">
                  Type a song or artist above, or tap a quick mood chip to start streaming.
                </p>
              </div>
            )}
            {!searching && results.length > 0 && (
              <div className="space-y-1">
                {results.map((item) => renderSongRow(item, results))}
              </div>
            )}
          </div>
        )}

        {section === 'liked' && (
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold">NexTune Liked Songs ({liked.length})</h2>
            {loadingLibrary ? (
              <div className="py-8 text-center text-xs nx-text-muted">Loading...</div>
            ) : liked.length === 0 ? (
              <div className="py-8 text-center text-xs nx-text-muted">
                Tap the heart on any NexTune song to save it here.
              </div>
            ) : (
              <div className="space-y-1">{liked.map((item) => renderSongRow(item, liked))}</div>
            )}
          </div>
        )}

        {section === 'playlists' && (
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-4">
            {activePlaylist ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActivePlaylistId(null)}
                      className="text-xs nx-accent-text hover:underline mb-1"
                    >
                      ← All NexTune Playlists
                    </button>
                    <h2 className="text-base font-bold">{activePlaylist.name}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => deletePlaylist(activePlaylist.id)}
                    className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10"
                    title="Delete playlist"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {activePlaylist.items?.length ? (
                  <div className="space-y-1">
                    {activePlaylist.items.map((item) => renderSongRow(item, activePlaylist.items))}
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs nx-text-muted">
                    This playlist is empty. Search songs and tap + to add tracks.
                  </div>
                )}
              </>
            ) : (
              <>
                <form onSubmit={createPlaylist} className="flex gap-2">
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="New NexTune playlist name..."
                    className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={creatingPl || !newPlaylistName.trim()}
                    className="px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
                  >
                    Create
                  </button>
                </form>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setActivePlaylistId(pl.id)}
                      className="text-left p-4 rounded-2xl border border-[var(--nx-border)] nx-card-interactive flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{pl.name}</div>
                        <div className="text-xs nx-text-muted mt-0.5">
                          {pl.items?.length || 0} tracks
                        </div>
                      </div>
                      <ListMusic className="h-5 w-5 nx-accent-text shrink-0" />
                    </button>
                  ))}
                  {playlists.length === 0 && (
                    <div className="col-span-full py-6 text-center text-xs nx-text-muted">
                      No NexTune playlists yet. Create one above!
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {section === 'history' && (
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold">Recently Played in NexTune</h2>
            {history.length === 0 ? (
              <div className="py-8 text-center text-xs nx-text-muted">
                Songs you play in NexTune will appear here.
              </div>
            ) : (
              <div className="space-y-1">{history.map((item) => renderSongRow(item, history))}</div>
            )}
          </div>
        )}
      </div>

      {/* Add to Playlist Modal */}
      {playlistPickerTrack && (
        <div
          onClick={() => setPlaylistPickerTrack(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border nx-card p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold truncate">Add to NexTune Playlist</h3>
              <button
                type="button"
                onClick={() => setPlaylistPickerTrack(null)}
                className="p-1 rounded-lg nx-text-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs nx-text-muted truncate">{playlistPickerTrack.title}</div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => addTrackToPlaylist(pl.id, playlistPickerTrack)}
                  className="w-full text-left px-3 py-2.5 rounded-xl border border-[var(--nx-border)] hover:border-[var(--nx-accent)] text-xs font-semibold flex items-center justify-between"
                >
                  <span className="truncate">{pl.name}</span>
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}
              {playlists.length === 0 && (
                <div className="text-xs nx-text-muted py-4 text-center">
                  Create a playlist in the Playlists tab first.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
