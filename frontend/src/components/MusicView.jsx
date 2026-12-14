import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Music,
  Play,
  Pause,
  Heart,
  Plus,
  ListMusic,
  Trash2,
  Upload,
  Link2,
  Server,
  Search,
  X,
  Disc3,
  CheckCircle2,
  AlertCircle,
  Radio,
  MoreHorizontal,
  Shuffle
} from 'lucide-react';
import { io } from 'socket.io-client';
import { getApiBase } from '../utils/serverConfig.js';
import { apiFetch } from '../api/client.js';
import AddToPlaylistMenu from './AddToPlaylistMenu.jsx';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read audio file.'));
    reader.readAsDataURL(file);
  });
}

export default function MusicView({
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onSyncQueue,
  listenTogether = false,
  onToggleListenTogether = null,
  onSyncPlayTrack = null,
  stealthMode = false,
  unlockCode = 7,
  onUnlockStealth = null
}) {
  const [tab, setTab] = useState('library'); // 'library' | 'playlists' | 'favorites' | 'queue' | 'jellyfin'
  const [playlists, setPlaylists] = useState([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [tracks, setTracks] = useState([]);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [codeAttempts, setCodeAttempts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('nexus_stealth_code_guard') || '{}');
      if (saved.lockedUntil && Date.now() >= saved.lockedUntil) {
        localStorage.removeItem('nexus_stealth_code_guard');
        return { fails: 0, lockedUntil: 0 };
      }
      return { fails: Number(saved.fails) || 0, lockedUntil: Number(saved.lockedUntil) || 0 };
    } catch {
      return { fails: 0, lockedUntil: 0 };
    }
  });
  const [codeFeedback, setCodeFeedback] = useState('');
  const tapTimesRef = useRef([]);

  const handleBlankFooterTap = () => {
    if (!stealthMode) return;
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 3000);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 5) {
      tapTimesRef.current = [];
      setShowCodeModal(true);
    }
  };
  const [addMode, setAddMode] = useState('youtube'); // 'youtube' | 'upload' | 'url'
  const [form, setForm] = useState({
    title: '',
    artist: '',
    album: '',
    audioUrl: '',
    coverUrl: ''
  });
  const [selectedFile, setSelectedFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [openTrackMenuId, setOpenTrackMenuId] = useState(null);

  // Jellyfin state
  const [jfConfig, setJfConfig] = useState({ configured: false, serverUrl: '', jellyfinUserId: '' });
  const [jfForm, setJfForm] = useState({ serverUrl: '', apiKey: '', jellyfinUserId: '' });
  const [jfTracks, setJfTracks] = useState([]);
  const [jfSearch, setJfSearch] = useState('');
  const [jfLoading, setJfLoading] = useState(false);

  const loadMusic = useCallback(async () => {
    try {
      const [tRes, qRes, pRes, jfRes] = await Promise.all([
        apiFetch('/api/music/tracks'),
        apiFetch('/api/music/queue'),
        apiFetch('/api/music/playlists').catch(() => ({ playlists: [] })),
        apiFetch('/api/music/jellyfin/config').catch(() => ({ configured: false }))
      ]);
      const loadedTracks = tRes.tracks || [];
      const loadedQueue = qRes.queue || [];
      setTracks(loadedTracks);
      setQueue(loadedQueue);
      setPlaylists(pRes.playlists || []);
      onSyncQueue?.(loadedQueue.map((q) => q.track));
      setJfConfig(jfRes);
      if (jfRes.configured) {
        setJfForm((prev) => ({
          ...prev,
          serverUrl: jfRes.serverUrl || '',
          jellyfinUserId: jfRes.jellyfinUserId || ''
        }));
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [onSyncQueue]);

  useEffect(() => {
    loadMusic();
  }, [loadMusic]);

  useEffect(() => {
    const socket = io(getApiBase() || '/', { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('music:tracks_updated', () => {
      apiFetch('/api/music/tracks')
        .then((res) => setTracks(res.tracks || []))
        .catch(() => {});
    });
    socket.on('music:queue_updated', () => {
      apiFetch('/api/music/queue')
        .then((res) => {
          const q = res.queue || [];
          setQueue(q);
          onSyncQueue?.(q.map((item) => item.track));
        })
        .catch(() => {});
    });
    socket.on('music:playlists_updated', () => {
      apiFetch('/api/music/playlists')
        .then((res) => setPlaylists(res.playlists || []))
        .catch(() => {});
    });
    return () => socket.disconnect();
  }, [onSyncQueue]);

  const loadJellyfinTracks = useCallback(async (query = '') => {
    setJfLoading(true);
    try {
      const res = await apiFetch(
        `/api/music/jellyfin/tracks${query ? `?search=${encodeURIComponent(query)}` : ''}`
      );
      setJfTracks(res.tracks || []);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setJfLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'jellyfin' && jfConfig.configured && jfTracks.length === 0) {
      loadJellyfinTracks();
    }
  }, [tab, jfConfig.configured, jfTracks.length, loadJellyfinTracks]);

  const handleAddTrack = async (e) => {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    setSaving(true);
    try {
      let payload;
      if (addMode === 'upload') {
        if (!selectedFile) throw new Error('Please choose an audio file.');
        if (selectedFile.size > 15 * 1024 * 1024) {
          throw new Error('Audio file must be 15 MB or smaller.');
        }
        const audioBase64 = await fileToBase64(selectedFile);
        const defaultTitle = selectedFile.name.replace(/\.[^/.]+$/, '');
        payload = {
          sourceType: 'upload',
          title: form.title.trim() || defaultTitle,
          artist: form.artist.trim(),
          album: form.album.trim(),
          coverUrl: form.coverUrl.trim(),
          mimeType: selectedFile.type || 'audio/mpeg',
          audioBase64
        };
      } else {
        payload = {
          sourceType: addMode === 'youtube' ? 'youtube' : 'url',
          title: form.title.trim(),
          artist: form.artist.trim(),
          album: form.album.trim(),
          coverUrl: form.coverUrl.trim(),
          audioUrl: form.audioUrl.trim()
        };
      }

      const res = await apiFetch('/api/music/tracks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setTracks((prev) => [res.track, ...prev]);
      setForm({ title: '', artist: '', album: '', audioUrl: '', coverUrl: '' });
      setSelectedFile(null);
      setShowAddModal(false);
      setNotice({ type: 'success', text: `Added "${res.track.title}" to ${stealthMode ? 'library' : 'shared library'}.` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = async (trackId) => {
    try {
      const res = await apiFetch(`/api/music/tracks/${trackId}/favorite`, { method: 'POST' });
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, isFavorite: res.isFavorite } : t))
      );
    } catch {
      // Ignore
    }
  };

  const handleAddToQueue = async (trackId) => {
    try {
      const res = await apiFetch('/api/music/queue', {
        method: 'POST',
        body: JSON.stringify({ trackId })
      });
      const q = res.queue || [];
      setQueue(q);
      onSyncQueue?.(q.map((item) => item.track));
      setNotice({ type: 'success', text: stealthMode ? 'Added to Up Next queue.' : 'Added to shared listening queue.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleRemoveFromQueue = async (queueId) => {
    try {
      const res = await apiFetch(`/api/music/queue/${queueId}`, { method: 'DELETE' });
      const q = res.queue || [];
      setQueue(q);
      onSyncQueue?.(q.map((item) => item.track));
    } catch {
      // Ignore
    }
  };

  const handleClearQueue = async () => {
    try {
      await apiFetch('/api/music/queue', { method: 'DELETE' });
      setQueue([]);
      onSyncQueue?.([]);
    } catch {
      // Ignore
    }
  };

  const handleDeleteTrack = async (trackId) => {
    try {
      await apiFetch(`/api/music/tracks/${trackId}`, { method: 'DELETE' });
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      setQueue((prev) => prev.filter((q) => q.track.id !== trackId));
    } catch {
      // Ignore
    }
  };

  const handleCreatePlaylist = async (e) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;
    try {
      const res = await apiFetch('/api/music/playlists', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (res.playlist) {
        setPlaylists((prev) => [res.playlist, ...prev]);
        setSelectedPlaylistId(res.playlist.id);
        setNewPlaylistName('');
        setNotice({ type: 'success', text: `Created playlist "${res.playlist.name}".` });
      }
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleDeletePlaylist = async (playlistId) => {
    try {
      await apiFetch(`/api/music/playlists/${playlistId}`, { method: 'DELETE' });
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) setSelectedPlaylistId(null);
    } catch {
      // Ignore
    }
  };

  const handleRemoveFromPlaylist = async (playlistId, itemId) => {
    try {
      const res = await apiFetch(`/api/music/playlists/${playlistId}/items/${itemId}`, {
        method: 'DELETE'
      });
      if (res.playlists) setPlaylists(res.playlists);
    } catch {
      // Ignore
    }
  };

  const handleSaveJellyfin = async (e) => {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    setJfLoading(true);
    try {
      const res = await apiFetch('/api/music/jellyfin/config', {
        method: 'PUT',
        body: JSON.stringify(jfForm)
      });
      setJfConfig(res);
      setNotice({ type: 'success', text: 'Connected to Jellyfin music library.' });
      await loadJellyfinTracks();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setJfLoading(false);
    }
  };

  const handleDisconnectJellyfin = async () => {
    await apiFetch('/api/music/jellyfin/config', { method: 'DELETE' }).catch(() => {});
    setJfConfig({ configured: false, serverUrl: '', jellyfinUserId: '' });
    setJfTracks([]);
  };

  const filteredTracks = tracks.filter((t) => {
    if (tab === 'favorites' && !t.isFavorite) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.album.toLowerCase().includes(q)
    );
  });

  const renderTrackRow = (track, listForPlayback, extraAction = null, index = null) => {
    const active = currentTrack?.id === track.id;
    const menuOpen = openTrackMenuId === track.id;
    return (
      <div
        key={track.id}
        onClick={() => {
          setOpenTrackMenuId(null);
          if (active) onTogglePlay?.();
          else onPlayTrack?.(track, listForPlayback);
        }}
        className={`group relative flex items-center justify-between gap-2 sm:gap-3 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-colors cursor-pointer ${
          active
            ? 'bg-emerald-500/12 dark:bg-emerald-500/15'
            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
          {index !== null && (
            <div className="hidden sm:flex w-6 justify-center text-xs font-medium tabular-nums nx-text-muted shrink-0">
              {active && isPlaying ? (
                <span className="inline-flex items-end gap-0.5 h-3.5">
                  <span className="w-0.5 h-3 bg-emerald-500 animate-pulse rounded-full" />
                  <span className="w-0.5 h-2 bg-emerald-500 animate-pulse rounded-full" />
                  <span className="w-0.5 h-3.5 bg-emerald-500 animate-pulse rounded-full" />
                </span>
              ) : (
                <>
                  <span className="group-hover:hidden">{index + 1}</span>
                  <Play className="h-3.5 w-3.5 hidden group-hover:block text-[var(--nx-text)]" />
                </>
              )}
            </div>
          )}

          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg shrink-0 flex items-center justify-center overflow-hidden relative shadow-sm bg-zinc-800/40">
            {track.coverUrl ? (
              <img src={track.coverUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className={`h-full w-full flex items-center justify-center ${active ? 'bg-emerald-500 text-black' : 'nx-subtle nx-accent-text'}`}>
                <Music className="h-5 w-5" />
              </div>
            )}
            <div className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
              {active && isPlaying ? (
                <Pause className="h-5 w-5 text-white" />
              ) : (
                <Play className="h-5 w-5 text-white ml-0.5" />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className={`text-sm font-semibold truncate ${active ? 'text-emerald-500' : ''}`}>
              {track.title}
            </div>
            <div className="text-xs nx-text-muted truncate mt-0.5">
              {track.artist}
              {track.album ? ` • ${track.album}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {!stealthMode && onSyncPlayTrack && (
            <button
              type="button"
              onClick={() => onSyncPlayTrack(track, listForPlayback)}
              title="Play & Sync with partner"
              className={`inline-flex items-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-full text-xs font-bold transition-all ${
                active && listenTogether
                  ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-sm'
                  : 'border border-[var(--nx-border-strong)] hover:border-emerald-500/60 hover:text-emerald-500 nx-text-muted'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${active && listenTogether && isPlaying ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">{active && listenTogether ? 'Synced' : 'Sync'}</span>
            </button>
          )}

          {track.sourceType !== 'jellyfin' && (
            <button
              type="button"
              onClick={() => handleToggleFavorite(track.id)}
              title={track.isFavorite ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className={`hidden sm:inline-flex p-2 rounded-full transition-colors ${
                track.isFavorite ? 'text-emerald-500' : 'nx-text-muted hover:text-[var(--nx-text)]'
              }`}
            >
              <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />
            </button>
          )}

          <div className="hidden sm:block">
            <AddToPlaylistMenu
              track={track}
              onAdded={(plName) => setNotice({ type: 'success', text: `Added "${track.title}" to "${plName}".` })}
            />
          </div>

          {extraAction}

          {track.sourceType !== 'jellyfin' && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenTrackMenuId((cur) => (cur === track.id ? null : track.id))}
                title="More options"
                className="p-2 rounded-full nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 bottom-full mb-1.5 w-48 rounded-xl border border-[var(--nx-border)] nx-surface shadow-2xl py-1 z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenTrackMenuId(null);
                      handleToggleFavorite(track.id);
                    }}
                    className="sm:hidden w-full px-3 py-2 flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 text-left"
                  >
                    <Heart className={`h-3.5 w-3.5 ${track.isFavorite ? 'text-emerald-500 fill-current' : 'nx-text-muted'}`} />
                    <span>{track.isFavorite ? 'Remove from Liked' : 'Save to Liked Songs'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenTrackMenuId(null);
                      handleAddToQueue(track.id);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 text-left"
                  >
                    <ListMusic className="h-3.5 w-3.5 nx-text-muted" />
                    <span>{stealthMode ? 'Add to Up Next' : 'Add to Shared Queue'}</span>
                  </button>
                  {!extraAction && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenTrackMenuId(null);
                        handleDeleteTrack(track.id);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 text-rose-500 hover:bg-rose-500/10 text-left"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete track</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-24">
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Spotify-Style Gradient Hero Banner */}
          <div className="relative overflow-hidden rounded-3xl border border-[var(--nx-border)] bg-gradient-to-br from-emerald-600/25 via-[var(--nx-surface)] to-fuchsia-600/15 p-5 sm:p-7">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-xl flex items-center justify-center shrink-0">
                  <Disc3 className={`h-9 w-9 sm:h-11 sm:w-11 ${isPlaying ? 'animate-spin' : ''}`} />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-500">
                    {stealthMode ? 'Personal Audio Library' : 'Shared Listening Room'}
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight truncate">Nexus Music</h1>
                  <p className="text-xs sm:text-sm nx-text-muted">
                    {tracks.length} {tracks.length === 1 ? 'song' : 'songs'} • {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const pick = tracks[Math.floor(Math.random() * tracks.length)];
                      if (pick) onPlayTrack?.(pick, tracks);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold shadow-lg shadow-emerald-500/25 transition-transform active:scale-95"
                  >
                    <Shuffle className="h-4 w-4" />
                    Shuffle Play
                  </button>
                )}
                {!stealthMode && onToggleListenTogether && (
                  <button
                    type="button"
                    onClick={onToggleListenTogether}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold shadow-sm transition-all ${
                      listenTogether
                        ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white ring-2 ring-rose-400/50 shadow-rose-500/25'
                        : 'nx-card border hover:border-[var(--nx-accent)] text-[var(--nx-text)]'
                    }`}
                  >
                    <Radio className={`h-4 w-4 ${listenTogether ? 'animate-pulse' : ''}`} />
                    {listenTogether ? 'Listen Together: ON' : 'Listen Together: OFF'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-[var(--nx-border-strong)] nx-card hover:border-emerald-500/60 text-sm font-semibold shadow-sm"
                >
                  <Plus className="h-4 w-4" />
                  Add Track
                </button>
              </div>
            </div>
          </div>

          {notice.text && (
            <div
              className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-xs ${
                notice.type === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              }`}
            >
              <div className="flex items-center gap-2">
                {notice.type === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{notice.text}</span>
              </div>
              <button type="button" onClick={() => setNotice({ type: '', text: '' })}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Spotify-Style Pill Navigation + Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {[
                { id: 'library', label: `All Songs (${tracks.length})` },
                { id: 'playlists', label: `Playlists (${playlists.length})` },
                { id: 'favorites', label: `Liked Songs (${tracks.filter((t) => t.isFavorite).length})` },
                { id: 'queue', label: stealthMode ? `Up Next (${queue.length})` : `Shared Queue (${queue.length})` },
                { id: 'jellyfin', label: 'Jellyfin' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                    tab === t.id
                      ? 'bg-emerald-500 text-black shadow-sm'
                      : 'nx-card border nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {(tab === 'library' || tab === 'favorites') && (
              <div className="relative sm:w-64 shrink-0">
                <Search className="h-4 w-4 nx-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search in library..."
                  className="w-full rounded-full border nx-card pl-10 pr-4 py-2 text-xs sm:text-sm outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Library & Liked Songs */}
          {(tab === 'library' || tab === 'favorites') && (
            <div className="space-y-6">
              {/* Quick Picks Grid (Spotify Home style) */}
              {tab === 'library' && !search.trim() && tracks.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-sm font-bold tracking-tight">Quick Picks</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {tracks.slice(0, 6).map((track) => {
                      const active = currentTrack?.id === track.id;
                      return (
                        <div
                          key={`qp-${track.id}`}
                          onClick={() => (active ? onTogglePlay?.() : onPlayTrack?.(track, tracks))}
                          className={`group flex items-center gap-2.5 rounded-xl border overflow-hidden cursor-pointer transition-all pr-2.5 ${
                            active
                              ? 'border-emerald-500/60 bg-emerald-500/12'
                              : 'nx-card hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="h-12 w-12 shrink-0 bg-zinc-800/50 flex items-center justify-center overflow-hidden">
                            {track.coverUrl ? (
                              <img src={track.coverUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <Music className="h-5 w-5 nx-accent-text" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs font-bold truncate ${active ? 'text-emerald-500' : ''}`}>
                              {track.title}
                            </div>
                            <div className="text-[11px] nx-text-muted truncate">{track.artist}</div>
                          </div>
                          <div className={`h-8 w-8 rounded-full bg-emerald-500 text-black flex items-center justify-center shrink-0 shadow-md transition-opacity ${
                            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}>
                            {active && isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {loading ? (
                <div className="text-center py-12 text-sm nx-text-muted">Loading music...</div>
              ) : filteredTracks.length === 0 ? (
                <div className="rounded-3xl border nx-card p-8 text-center space-y-3">
                  <Music className="h-10 w-10 text-emerald-500 mx-auto opacity-80" />
                  <div className="text-sm font-semibold">
                    {tab === 'favorites' ? 'No liked songs yet' : (stealthMode ? 'Your music library is empty' : 'Your shared music library is empty')}
                  </div>
                  <p className="text-xs nx-text-muted max-w-md mx-auto">
                    {stealthMode ? 'Upload an MP3/M4A file, add a direct audio stream URL, or connect your Jellyfin server to start listening.' : 'Upload an MP3/M4A file, add a direct audio stream URL, or connect your Jellyfin server to start listening together.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border nx-card overflow-visible p-2 sm:p-3">
                  <div className="hidden sm:flex items-center justify-between px-4 pb-2 mb-1 border-b border-[var(--nx-border)] text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                    <div className="flex items-center gap-3.5">
                      <span className="w-6 text-center">#</span>
                      <span>Title</span>
                    </div>
                    <span>Actions</span>
                  </div>
                  <div className="space-y-0.5">
                    {filteredTracks.map((track, idx) => renderTrackRow(track, filteredTracks, null, idx))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Named Playlists */}
          {tab === 'playlists' && (
            <div className="space-y-4">
              <form onSubmit={handleCreatePlaylist} className="rounded-3xl border nx-card p-4 flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Create a new playlist (e.g. Late Night Drive, Chill)..."
                  className="flex-1 rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                />
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl nx-accent-bg text-xs font-semibold disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  Create Playlist
                </button>
              </form>

              {playlists.length === 0 ? (
                <div className="rounded-3xl border nx-card p-8 text-center space-y-2">
                  <ListMusic className="h-9 w-9 nx-accent-text mx-auto opacity-80" />
                  <div className="text-sm font-semibold">No playlists yet</div>
                  <p className="text-xs nx-text-muted">
                    Create a playlist above, or tap the + icon on any playing song to start one.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    {playlists.map((pl) => {
                      const isSelected = (selectedPlaylistId || playlists[0]?.id) === pl.id;
                      return (
                        <div
                          key={pl.id}
                          onClick={() => setSelectedPlaylistId(pl.id)}
                          className={`cursor-pointer rounded-2xl border p-3.5 flex items-center justify-between gap-2 transition-all ${
                            isSelected
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                              : 'nx-card hover:border-[var(--nx-border-strong)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{pl.name}</div>
                            <div className="text-[11px] nx-text-muted">
                              {pl.items?.length || 0} {pl.items?.length === 1 ? 'song' : 'songs'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {pl.items?.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPlayTrack?.(pl.items[0], pl.items);
                                }}
                                title="Play playlist"
                                className="p-1.5 rounded-xl nx-accent-bg"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeletePlaylist(pl.id);
                              }}
                              title="Delete playlist"
                              className="p-1.5 rounded-xl nx-text-muted hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="md:col-span-2 space-y-2.5">
                    {(() => {
                      const activePl = playlists.find((p) => p.id === (selectedPlaylistId || playlists[0]?.id));
                      if (!activePl) return null;
                      const headerBar = (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border nx-card px-3.5 py-2.5 mb-2">
                          <div className="text-xs font-bold truncate">
                            {activePl.name} <span className="nx-text-muted font-normal">({activePl.items?.length || 0})</span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await apiFetch('/api/nextune/playlists/import-from-music', {
                                  method: 'POST',
                                  body: JSON.stringify({ musicPlaylistId: activePl.id })
                                });
                                const msg = res.importedCount > 0
                                  ? `Added "${activePl.name}" (${res.importedCount} track${res.importedCount === 1 ? '' : 's'}) to NexTune!`
                                  : `No YouTube-linked tracks in "${activePl.name}" to import to NexTune.`;
                                setFeedback({ type: res.importedCount > 0 ? 'success' : 'error', text: msg });
                              } catch (err) {
                                setFeedback({ type: 'error', text: err.message || 'Could not send playlist to NexTune.' });
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 text-white text-xs font-bold shadow-xs hover:opacity-95"
                          >
                            <Radio className="h-3.5 w-3.5" />
                            <span>Add this playlist to NexTune</span>
                          </button>
                        </div>
                      );
                      if (!activePl.items || activePl.items.length === 0) {
                        return (
                          <>
                            {headerBar}
                            <div className="rounded-3xl border nx-card p-8 text-center text-xs nx-text-muted">
                              <strong>{activePl.name}</strong> is empty. Tap the <strong>+</strong> button on any song in Library, Jellyfin, or the Music Player bar to add it here!
                            </div>
                          </>
                        );
                      }
                      return (
                        <>
                          {headerBar}
                          {activePl.items.map((track, idx) =>
                        renderTrackRow(
                          track,
                          activePl.items,
                          <button
                            type="button"
                            onClick={() => handleRemoveFromPlaylist(activePl.id, track.itemId)}
                            title="Remove from playlist"
                            className="p-2 rounded-xl nx-text-muted hover:text-rose-500"
                          >
                            <X className="h-4 w-4" />
                          </button>,
                          idx
                        )
                      )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Shared Queue */}
          {tab === 'queue' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs nx-text-muted">
                  {stealthMode ? 'Queue up songs you want to play next.' : 'Synced live between both accounts — add songs for each other to play next.'}
                </p>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    className="text-xs text-rose-500 hover:underline"
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="rounded-3xl border nx-card p-8 text-center space-y-2">
                  <ListMusic className="h-9 w-9 nx-accent-text mx-auto opacity-80" />
                  <div className="text-sm font-semibold">{stealthMode ? 'Up Next queue is empty' : 'Shared queue is empty'}</div>
                  <p className="text-xs nx-text-muted">
                    Tap the queue icon on any track in Library to add it here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {queue.map((item, idx) =>
                    renderTrackRow(
                      item.track,
                      queue.map((q) => q.track),
                      <button
                        type="button"
                        onClick={() => handleRemoveFromQueue(item.queueId)}
                        title="Remove from queue"
                        className="p-2 rounded-xl nx-text-muted hover:text-rose-500"
                      >
                        <X className="h-4 w-4" />
                      </button>,
                      idx
                    )
                  )}
                </div>
              )}
            </div>
          )}

          {/* Jellyfin Integration */}
          {tab === 'jellyfin' && (
            <div className="space-y-4">
              {!jfConfig.configured ? (
                <form onSubmit={handleSaveJellyfin} className="rounded-3xl border nx-card p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <Server className="h-5 w-5 nx-accent-text" />
                    <div>
                      <h2 className="text-base font-semibold">Connect Jellyfin Server</h2>
                      <p className="text-xs nx-text-muted">
                        {stealthMode ? 'Stream your personal Jellyfin music library seamlessly. For Jellyfin on this same PC, use http://host.containers.internal:8096' : 'Stream your Jellyfin music through Nexus — your partner can listen without connecting to Tailscale. For Jellyfin on this same Fedora PC, use http://host.containers.internal:8096'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs nx-text-muted mb-1">Server URL</label>
                      <input
                        type="url"
                        required
                        placeholder="http://host.containers.internal:8096"
                        value={jfForm.serverUrl}
                        onChange={(e) => setJfForm({ ...jfForm, serverUrl: e.target.value })}
                        className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs nx-text-muted mb-1">Jellyfin API Key</label>
                      <input
                        type="password"
                        required
                        placeholder="Paste API key from Dashboard -> API Keys"
                        value={jfForm.apiKey}
                        onChange={(e) => setJfForm({ ...jfForm, apiKey: e.target.value })}
                        className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs nx-text-muted mb-1">Jellyfin User ID (optional)</label>
                    <input
                      type="text"
                      placeholder="Optional user ID for user-specific libraries"
                      value={jfForm.jellyfinUserId}
                      onChange={(e) => setJfForm({ ...jfForm, jellyfinUserId: e.target.value })}
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={jfLoading}
                    className="px-4 py-2 rounded-xl nx-accent-bg text-sm font-medium disabled:opacity-60"
                  >
                    {jfLoading ? 'Connecting...' : 'Connect Jellyfin'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl border nx-card p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span>
                        Connected to <strong>{jfConfig.serverUrl}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnectJellyfin}
                      className="text-xs text-rose-500 hover:underline"
                    >
                      Disconnect
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={jfSearch}
                      onChange={(e) => setJfSearch(e.target.value)}
                      placeholder="Search Jellyfin songs..."
                      className="flex-1 rounded-2xl border nx-card px-4 py-2 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => loadJellyfinTracks(jfSearch)}
                      className="px-4 py-2 rounded-2xl nx-accent-bg text-sm font-medium"
                    >
                      Search
                    </button>
                  </div>

                  {jfLoading ? (
                    <div className="text-center py-8 text-xs nx-text-muted">Loading Jellyfin tracks...</div>
                  ) : (
                    <div className="space-y-2.5">
                      {jfTracks.map((track, idx) => renderTrackRow(track, jfTracks, null, idx))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Subtle blank footer space */}
          <div
            onClick={handleBlankFooterTap}
            className="pt-12 pb-10 text-center select-none cursor-default"
          >
            <span className="text-[11px] nx-text-muted opacity-45">
              Nexus Music • Audio Library
            </span>
          </div>
        </div>
      </div>

      {showCodeModal && (
        <div
          onClick={() => setShowCodeModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl border nx-card p-5 shadow-2xl space-y-4 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Select Index</h3>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="p-1 rounded-full nx-text-muted hover:opacity-80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(() => {
              const now = Date.now();
              const isLocked = codeAttempts.lockedUntil > now;
              const minsLeft = isLocked ? Math.max(1, Math.ceil((codeAttempts.lockedUntil - now) / 60000)) : 0;
              return (
                <>
                  {isLocked ? (
                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-center text-xs text-rose-400">
                      Index selection locked for {minsLeft}m after 5 wrong attempts.
                    </div>
                  ) : (
                    <>
                      {codeFeedback && (
                        <div className="text-center text-xs text-rose-400 font-medium">
                          {codeFeedback}
                        </div>
                      )}
                      <div className="grid grid-cols-5 gap-2">
                        {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              if (num === Number(unlockCode)) {
                                setCodeFeedback('');
                                setCodeAttempts({ fails: 0, lockedUntil: 0 });
                                try {
                                  localStorage.removeItem('nexus_stealth_code_guard');
                                } catch {}
                                setShowCodeModal(false);
                                onUnlockStealth?.();
                                return;
                              }
                              const nextFails = codeAttempts.fails + 1;
                              const lockedUntil = nextFails >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
                              const nextState = { fails: nextFails, lockedUntil };
                              setCodeAttempts(nextState);
                              try {
                                localStorage.setItem('nexus_stealth_code_guard', JSON.stringify(nextState));
                              } catch {}
                              if (lockedUntil) {
                                setCodeFeedback('');
                              } else {
                                setCodeFeedback(`Incorrect index (${5 - nextFails} ${5 - nextFails === 1 ? 'try' : 'tries'} left)`);
                              }
                            }}
                            className="py-2.5 rounded-xl border border-[var(--nx-border)] text-sm font-semibold hover:bg-[var(--nx-accent-soft)] hover:border-[var(--nx-accent)] transition-colors"
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Add Track Modal */}
      {showAddModal && (
        <div
          onClick={() => setShowAddModal(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border nx-card p-6 space-y-4 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{stealthMode ? 'Add Song to Library' : 'Add Song to Shared Library'}</h2>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 nx-text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setAddMode('youtube')}
                className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-medium border ${
                  addMode === 'youtube' ? 'nx-accent-bg border-transparent' : 'nx-subtle'
                }`}
              >
                <Music className="h-3.5 w-3.5" />
                YT Music
              </button>
              <button
                type="button"
                onClick={() => setAddMode('upload')}
                className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-medium border ${
                  addMode === 'upload' ? 'nx-accent-bg border-transparent' : 'nx-subtle'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload
              </button>
              <button
                type="button"
                onClick={() => setAddMode('url')}
                className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-medium border ${
                  addMode === 'url' ? 'nx-accent-bg border-transparent' : 'nx-subtle'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Direct URL
              </button>
            </div>

            <form onSubmit={handleAddTrack} className="space-y-3">
              {addMode === 'upload' ? (
                <label className="block rounded-2xl border border-dashed border-[var(--nx-border-strong)] p-4 text-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
                  <Upload className="h-5 w-5 nx-accent-text mx-auto mb-1" />
                  <div className="text-xs font-medium">
                    {selectedFile ? selectedFile.name : 'Choose MP3, M4A, WAV, OGG or FLAC (max 15 MB)'}
                  </div>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              ) : addMode === 'youtube' ? (
                <div>
                  <label className="block text-xs nx-text-muted mb-1">
                    YouTube Music / YouTube Song URL
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://music.youtube.com/watch?v=..."
                    value={form.audioUrl}
                    onChange={(e) => setForm({ ...form, audioUrl: e.target.value })}
                    className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                  />
                  <p className="text-[11px] nx-text-muted mt-1">
                    Title, artist &amp; cover art are fetched automatically if left blank.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs nx-text-muted mb-1">Direct Audio URL</label>
                  <input
                    type="url"
                    required
                    placeholder="https://example.com/song.mp3"
                    value={form.audioUrl}
                    onChange={(e) => setForm({ ...form, audioUrl: e.target.value })}
                    className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs nx-text-muted mb-1">
                  Title {addMode === 'upload' || addMode === 'youtube' ? '(optional)' : ''}
                </label>
                <input
                  type="text"
                  required={addMode === 'url'}
                  placeholder={addMode === 'youtube' ? 'Auto-filled from YouTube Music' : 'Song title'}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs nx-text-muted mb-1">Artist</label>
                  <input
                    type="text"
                    placeholder="Artist name"
                    value={form.artist}
                    onChange={(e) => setForm({ ...form, artist: e.target.value })}
                    className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs nx-text-muted mb-1">Album</label>
                  <input
                    type="text"
                    placeholder="Album"
                    value={form.album}
                    onChange={(e) => setForm({ ...form, album: e.target.value })}
                    className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl nx-accent-bg text-sm font-medium disabled:opacity-60"
              >
                {saving ? 'Adding...' : 'Add to Library'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
