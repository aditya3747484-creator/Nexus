import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Film,
  Tv,
  Search,
  Play,
  ArrowLeft,
  Server,
  X,
  Star,
  Clock,
  SlidersHorizontal,
  Radio
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { resolveApiUrl } from '../utils/serverConfig.js';
import { getSocket } from '../utils/socket.js';

export default function JellyfinView({ currentUser }) {
  const [config, setConfig] = useState({ configured: false, serverUrl: '' });
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'apikey'
  const [form, setForm] = useState({
    serverUrl: 'http://100.104.156.119:8096',
    username: '',
    password: '',
    apiKey: '',
    jellyfinUserId: ''
  });
  const [libraries, setLibraries] = useState([]);
  const [selectedLib, setSelectedLib] = useState(''); // '' = all
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // TV Show drilldown
  const [activeShow, setActiveShow] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);

  // Video Player Modal & Watch Together Sync
  const [playingItem, setPlayingItem] = useState(null);
  const [transcode, setTranscode] = useState(false);
  const [watchTogether, setWatchTogether] = useState(() => {
    try {
      return localStorage.getItem('nexus_jellyfin_sync') !== 'false';
    } catch {
      return true;
    }
  });
  const [needsSyncTap, setNeedsSyncTap] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const videoRef = useRef(null);
  const watchTogetherRef = useRef(watchTogether);
  watchTogetherRef.current = watchTogether;
  const playingItemRef = useRef(playingItem);
  playingItemRef.current = playingItem;
  const transcodeRef = useRef(transcode);
  transcodeRef.current = transcode;
  const pendingRemoteSeekRef = useRef(null);
  const pendingAutoPlayRef = useRef(true);
  const suppressRemoteEmitUntilRef = useRef(0);

  const emitJellyfinSync = useCallback((itemObj, playing, posSec, txMode, { closed = false, force = false } = {}) => {
    if (!force && !watchTogetherRef.current) return;
    try {
      const sock = getSocket();
      if (!sock?.connected) return;
      if (closed) {
        sock.emit('jellyfin:sync', { closed: true, updatedAt: Date.now() });
        return;
      }
      if (!itemObj) return;
      sock.emit('jellyfin:sync', {
        item: itemObj,
        transcode: Boolean(txMode),
        isPlaying: Boolean(playing),
        positionSec: Number(posSec) || 0,
        updatedAt: Date.now()
      });
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const onJellyfinSync = (state) => {
      if (!watchTogetherRef.current) return;
      if (state?.senderId && currentUser?.id && state.senderId === currentUser.id) return;

      if (state?.closed) {
        if (playingItemRef.current && videoRef.current) {
          suppressRemoteEmitUntilRef.current = Date.now() + 800;
          videoRef.current.pause();
          setSyncNotice('Partner closed the video');
        }
        return;
      }

      if (!state?.item?.id) return;
      const elapsed = state.isPlaying ? Math.max(0, (Date.now() - (state.updatedAt || Date.now())) / 1000) : 0;
      const targetPos = (Number(state.positionSec) || 0) + elapsed;
      const cur = playingItemRef.current;

      setSyncNotice('');
      if (!cur || cur.id !== state.item.id || Boolean(state.transcode) !== Boolean(transcodeRef.current)) {
        suppressRemoteEmitUntilRef.current = Date.now() + 1200;
        pendingRemoteSeekRef.current = targetPos;
        pendingAutoPlayRef.current = Boolean(state.isPlaying);
        setTranscode(Boolean(state.transcode));
        setPlayingItem(state.item);
        setNeedsSyncTap(false);
        return;
      }

      const v = videoRef.current;
      if (!v) return;
      suppressRemoteEmitUntilRef.current = Date.now() + 900;
      if (Math.abs((v.currentTime || 0) - targetPos) > 1.8) {
        try {
          v.currentTime = targetPos;
        } catch {
          pendingRemoteSeekRef.current = targetPos;
        }
      }
      if (state.isPlaying) {
        v.play().then(() => setNeedsSyncTap(false)).catch(() => setNeedsSyncTap(true));
      } else {
        v.pause();
        setNeedsSyncTap(false);
      }
    };

    const onConnect = () => {
      if (watchTogetherRef.current) {
        sock.emit('jellyfin:request_sync');
      }
    };

    sock.on('jellyfin:sync_state', onJellyfinSync);
    sock.on('connect', onConnect);
    if (sock.connected && watchTogetherRef.current) {
      sock.emit('jellyfin:request_sync');
    }

    return () => {
      sock.off('jellyfin:sync_state', onJellyfinSync);
      sock.off('connect', onConnect);
    };
  }, [currentUser?.id]);

  const loadLibrariesAndItems = useCallback(async (libId = '', query = '') => {
    setLoading(true);
    setError('');
    try {
      const [libRes, itemsRes] = await Promise.all([
        apiFetch('/api/jellyfin/libraries'),
        apiFetch(
          `/api/jellyfin/items?${new URLSearchParams({
            ...(libId ? { parentId: libId } : {}),
            ...(query ? { search: query } : {})
          }).toString()}`
        )
      ]);
      setLibraries(libRes.libraries || []);
      setItems(itemsRes.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiFetch('/api/jellyfin/config')
      .then((cfg) => {
        setConfig(cfg);
        if (cfg.configured) {
          loadLibrariesAndItems();
        } else {
          setLoading(false);
        }
      })
      .catch(() => setLoading(false));
  }, [loadLibrariesAndItems]);

  const handleConnect = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload =
        authMode === 'login'
          ? { serverUrl: form.serverUrl, username: form.username, password: form.password }
          : { serverUrl: form.serverUrl, apiKey: form.apiKey, jellyfinUserId: form.jellyfinUserId };
      const res = await apiFetch('/api/music/jellyfin/config', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      setConfig(res);
      await loadLibrariesAndItems();
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    await apiFetch('/api/music/jellyfin/config', { method: 'DELETE' }).catch(() => {});
    setConfig({ configured: false, serverUrl: '' });
    setItems([]);
    setLibraries([]);
    setActiveShow(null);
  };

  const handleSelectLibrary = async (libId) => {
    setSelectedLib(libId);
    setActiveShow(null);
    await loadLibrariesAndItems(libId, search);
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    setActiveShow(null);
    await loadLibrariesAndItems(selectedLib, search);
  };

  const handleOpenItem = async (item) => {
    if (item.type === 'Series') {
      setActiveShow(item);
      setLoadingEpisodes(true);
      try {
        const res = await apiFetch(`/api/jellyfin/shows/${encodeURIComponent(item.id)}/episodes`);
        setEpisodes(res.episodes || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingEpisodes(false);
      }
    } else {
      const tx = Boolean(item.needsTranscode);
      pendingRemoteSeekRef.current = null;
      pendingAutoPlayRef.current = true;
      setNeedsSyncTap(false);
      setSyncNotice('');
      setTranscode(tx);
      setPlayingItem(item);
      if (watchTogetherRef.current) {
        emitJellyfinSync(item, true, 0, tx);
      }
    }
  };

  const handleSyncPlayItem = (item) => {
    if (!item || item.type === 'Series') return;
    if (!watchTogetherRef.current) {
      setWatchTogether(true);
      try {
        localStorage.setItem('nexus_jellyfin_sync', 'true');
      } catch {}
    }
    const tx = Boolean(item.needsTranscode);
    pendingRemoteSeekRef.current = null;
    pendingAutoPlayRef.current = true;
    setNeedsSyncTap(false);
    setSyncNotice('');
    setTranscode(tx);
    setPlayingItem(item);
    emitJellyfinSync(item, true, 0, tx, { force: true });
  };

  const handleToggleWatchTogether = () => {
    const next = !watchTogetherRef.current;
    setWatchTogether(next);
    try {
      localStorage.setItem('nexus_jellyfin_sync', String(next));
    } catch {}
    if (next) {
      if (playingItemRef.current && videoRef.current) {
        emitJellyfinSync(
          playingItemRef.current,
          !videoRef.current.paused,
          videoRef.current.currentTime || 0,
          transcodeRef.current,
          { force: true }
        );
      } else {
        try {
          getSocket()?.emit('jellyfin:request_sync');
        } catch {}
      }
    }
  };

  const handleClosePlayer = () => {
    if (watchTogetherRef.current) {
      emitJellyfinSync(null, false, 0, false, { closed: true });
    }
    setPlayingItem(null);
    setNeedsSyncTap(false);
    setSyncNotice('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-24">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Film className="h-6 w-6 nx-accent-text" />
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Jellyfin Media</h1>
              </div>
              <p className="text-xs sm:text-sm nx-text-muted">
                Stream your movies, shows &amp; videos through Nexus — no Tailscale required on her phone
              </p>
            </div>
            {config.configured && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleWatchTogether}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold shadow-sm transition-all ${
                    watchTogether
                      ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white ring-2 ring-rose-400/50 shadow-rose-500/25'
                      : 'nx-card border hover:border-[var(--nx-accent)] text-[var(--nx-text)]'
                  }`}
                >
                  <Radio className={`h-4 w-4 ${watchTogether ? 'animate-pulse' : ''}`} />
                  {watchTogether ? 'Watch Together: ON' : 'Watch Together: OFF'}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="text-xs text-rose-500 hover:underline"
                >
                  Disconnect Jellyfin
                </button>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
              {error}
            </div>
          )}

          {!config.configured ? (
            <form onSubmit={handleConnect} className="max-w-xl rounded-3xl border nx-card p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <Server className="h-5 w-5 nx-accent-text" />
                <div>
                  <h2 className="text-base font-semibold">Connect Your Jellyfin Server</h2>
                  <p className="text-xs nx-text-muted">
                    Use <code className="nx-accent-text">http://host.containers.internal:8096</code> if Jellyfin is on this Fedora PC.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    authMode === 'login' ? 'nx-accent-bg border-transparent' : 'nx-subtle'
                  }`}
                >
                  Username &amp; Password
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('apikey')}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    authMode === 'apikey' ? 'nx-accent-bg border-transparent' : 'nx-subtle'
                  }`}
                >
                  API Key
                </button>
              </div>
              <div>
                <label className="block text-xs nx-text-muted mb-1">Jellyfin Server URL</label>
                <input
                  type="text"
                  required
                  value={form.serverUrl}
                  onChange={(e) => setForm({ ...form, serverUrl: e.target.value })}
                  className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                />
              </div>
              {authMode === 'login' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs nx-text-muted mb-1">Jellyfin Username</label>
                    <input
                      type="text"
                      required
                      placeholder="Your Jellyfin username"
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs nx-text-muted mb-1">Jellyfin Password</label>
                    <input
                      type="password"
                      placeholder="Password (if set)"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs nx-text-muted mb-1">Jellyfin API Key</label>
                    <input
                      type="password"
                      required
                      placeholder="Jellyfin Dashboard -> API Keys -> +"
                      value={form.apiKey}
                      onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs nx-text-muted mb-1">User ID (optional)</label>
                    <input
                      type="text"
                      placeholder="Leave blank to auto-detect"
                      value={form.jellyfinUserId}
                      onChange={(e) => setForm({ ...form, jellyfinUserId: e.target.value })}
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </>
              )}
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 rounded-xl nx-accent-bg text-sm font-medium disabled:opacity-60"
              >
                {loading ? 'Connecting...' : 'Connect Jellyfin'}
              </button>
            </form>
          ) : (
            <>
              {/* Library Filter & Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectLibrary('')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium border ${
                      selectedLib === '' && !activeShow
                        ? 'nx-accent-bg border-transparent'
                        : 'nx-card nx-text-muted'
                    }`}
                  >
                    All Media
                  </button>
                  {libraries
                    .filter((l) => l.collectionType !== 'music')
                    .map((lib) => (
                      <button
                        key={lib.id}
                        type="button"
                        onClick={() => handleSelectLibrary(lib.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium border ${
                          selectedLib === lib.id && !activeShow
                            ? 'nx-accent-bg border-transparent'
                            : 'nx-card nx-text-muted'
                        }`}
                      >
                        {lib.name}
                      </button>
                    ))}
                </div>

                <form onSubmit={handleSearch} className="flex gap-2">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="h-4 w-4 nx-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search movies or shows..."
                      className="w-full rounded-2xl border nx-card pl-9 pr-3 py-2 text-xs outline-none"
                    />
                  </div>
                  <button type="submit" className="px-3.5 py-2 rounded-2xl nx-accent-bg text-xs font-medium">
                    Go
                  </button>
                </form>
              </div>

              {/* TV Show Episodes View */}
              {activeShow ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setActiveShow(null)}
                    className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Library
                  </button>

                  <div className="rounded-3xl border nx-card p-5 flex flex-col sm:flex-row gap-4">
                    {activeShow.artUrl && (
                      <img
                        src={resolveApiUrl(activeShow.artUrl)}
                        alt={activeShow.name}
                        className="w-28 h-40 object-cover rounded-2xl shrink-0"
                      />
                    )}
                    <div className="space-y-2">
                      <h2 className="text-xl font-bold">{activeShow.name}</h2>
                      <div className="flex items-center gap-3 text-xs nx-text-muted">
                        {activeShow.year && <span>{activeShow.year}</span>}
                        {activeShow.rating && (
                          <span className="inline-flex items-center gap-1 text-amber-400">
                            <Star className="h-3.5 w-3.5 fill-current" />
                            {activeShow.rating}
                          </span>
                        )}
                      </div>
                      {activeShow.overview && (
                        <p className="text-xs nx-text-muted leading-relaxed line-clamp-4">
                          {activeShow.overview}
                        </p>
                      )}
                    </div>
                  </div>

                  {loadingEpisodes ? (
                    <div className="text-center py-8 text-xs nx-text-muted">Loading episodes...</div>
                  ) : (
                    <div className="space-y-2.5">
                      {episodes.map((ep) => (
                        <div
                          key={ep.id}
                          onClick={() => handleOpenItem(ep)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenItem(ep);
                            }
                          }}
                          className="w-full text-left rounded-2xl border nx-card-interactive p-3.5 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-10 w-10 rounded-xl nx-accent-bg flex items-center justify-center shrink-0">
                              <Play className="h-4 w-4 ml-0.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">
                                {ep.parentIndexNumber != null && ep.indexNumber != null
                                  ? `S${ep.parentIndexNumber}E${ep.indexNumber} · `
                                  : ''}
                                {ep.name}
                              </div>
                              <div className="text-xs nx-text-muted truncate">
                                {ep.seasonName}
                                {ep.runtimeMin ? ` · ${ep.runtimeMin} min` : ''}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSyncPlayItem(ep);
                            }}
                            title="Play & Sync with partner"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-xs font-semibold shadow-sm shrink-0 hover:opacity-95"
                          >
                            <Radio className="h-3.5 w-3.5" />
                            Sync
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : loading ? (
                <div className="text-center py-12 text-sm nx-text-muted">Loading Jellyfin library...</div>
              ) : items.length === 0 ? (
                <div className="rounded-3xl border nx-card p-10 text-center space-y-2">
                  <Film className="h-10 w-10 nx-accent-text mx-auto opacity-80" />
                  <div className="text-sm font-semibold">No movies or shows found</div>
                  <p className="text-xs nx-text-muted">Try another search or library filter.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleOpenItem(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenItem(item);
                        }
                      }}
                      className="group text-left rounded-2xl border nx-card-interactive overflow-hidden flex flex-col cursor-pointer"
                    >
                      <div className="aspect-[2/3] w-full nx-subtle relative overflow-hidden flex items-center justify-center">
                        {item.artUrl ? (
                          <img
                            src={resolveApiUrl(item.artUrl)}
                            alt={item.name}
                            loading="lazy"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : item.type === 'Series' ? (
                          <Tv className="h-10 w-10 nx-text-muted" />
                        ) : (
                          <Film className="h-10 w-10 nx-text-muted" />
                        )}
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-medium">
                          {item.type === 'Series' ? 'Show' : item.type}
                        </span>
                        {item.type !== 'Series' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSyncPlayItem(item);
                            }}
                            title="Play & Sync with partner"
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-[11px] font-bold shadow-md hover:scale-105 transition-transform"
                          >
                            <Radio className="h-3 w-3" />
                            Sync
                          </button>
                        )}
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <div className="text-xs font-semibold truncate">{item.name}</div>
                        <div className="flex items-center gap-2 text-[11px] nx-text-muted">
                          {item.year && <span>{item.year}</span>}
                          {item.runtimeMin && (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="h-3 w-3" />
                              {item.runtimeMin}m
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Theater Video Player Modal */}
      {playingItem && (
        <div
          onClick={handleClosePlayer}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800 text-white">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate">{playingItem.name}</div>
                {playingItem.seriesName && (
                  <div className="text-xs text-zinc-400 truncate">{playingItem.seriesName}</div>
                )}
                {syncNotice && (
                  <div className="text-[11px] text-rose-400">{syncNotice}</div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleWatchTogether}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                    watchTogether
                      ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-md shadow-rose-500/25 ring-2 ring-rose-400/40'
                      : 'border border-zinc-700 text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  <Radio className={`h-3.5 w-3.5 ${watchTogether ? 'animate-pulse' : ''}`} />
                  {watchTogether ? 'Synced' : 'Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextTx = !transcode;
                    const pos = videoRef.current?.currentTime || 0;
                    const playing = videoRef.current ? !videoRef.current.paused : true;
                    pendingRemoteSeekRef.current = pos;
                    pendingAutoPlayRef.current = playing;
                    setTranscode(nextTx);
                    if (watchTogetherRef.current) {
                      emitJellyfinSync(playingItem, playing, pos, nextTx);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    transcode
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                  }`}
                  title="Turn on if a movie has no audio or won't play in your browser"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {transcode ? 'Compatibility: ON' : 'Compatibility Mode'}
                </button>
                <button
                  type="button"
                  onClick={handleClosePlayer}
                  className="p-1.5 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white"
                  aria-label="Close player"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative bg-black aspect-video w-full flex items-center justify-center">
              <video
                ref={videoRef}
                key={`${playingItem.id}-${transcode ? 'tx' : 'direct'}`}
                src={resolveApiUrl(`/api/jellyfin/video/${encodeURIComponent(playingItem.id)}${transcode ? '?transcode=1' : ''}`)}
                crossOrigin="use-credentials"
                controls
                autoPlay
                playsInline
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (pendingRemoteSeekRef.current !== null) {
                    const seekPos = pendingRemoteSeekRef.current;
                    pendingRemoteSeekRef.current = null;
                    suppressRemoteEmitUntilRef.current = Date.now() + 900;
                    try {
                      v.currentTime = seekPos;
                    } catch {}
                    if (pendingAutoPlayRef.current) {
                      v.play().then(() => setNeedsSyncTap(false)).catch(() => setNeedsSyncTap(true));
                    } else {
                      v.pause();
                    }
                  }
                }}
                onPlay={(e) => {
                  if (Date.now() < suppressRemoteEmitUntilRef.current) return;
                  emitJellyfinSync(playingItem, true, e.currentTarget.currentTime || 0, transcode);
                }}
                onPause={(e) => {
                  if (Date.now() < suppressRemoteEmitUntilRef.current) return;
                  emitJellyfinSync(playingItem, false, e.currentTarget.currentTime || 0, transcode);
                }}
                onSeeked={(e) => {
                  if (Date.now() < suppressRemoteEmitUntilRef.current) return;
                  emitJellyfinSync(playingItem, !e.currentTarget.paused, e.currentTarget.currentTime || 0, transcode);
                }}
                className="w-full h-full"
              />
              {needsSyncTap && (
                <button
                  type="button"
                  onClick={() => {
                    setNeedsSyncTap(false);
                    videoRef.current?.play().catch(() => {});
                    try {
                      getSocket()?.emit('jellyfin:request_sync');
                    } catch {}
                  }}
                  className="absolute inset-0 m-auto h-12 w-48 rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-sm font-bold shadow-2xl animate-pulse flex items-center justify-center gap-2"
                >
                  <Radio className="h-4 w-4" />
                  Tap to Sync Video
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
