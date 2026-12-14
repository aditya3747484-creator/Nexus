import { useEffect, useState, useCallback } from 'react';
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
  SlidersHorizontal
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

export default function JellyfinView() {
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

  // Video Player Modal
  const [playingItem, setPlayingItem] = useState(null);
  const [transcode, setTranscode] = useState(false);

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
      setTranscode(Boolean(item.needsTranscode));
      setPlayingItem(item);
    }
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
              <button
                type="button"
                onClick={handleDisconnect}
                className="text-xs text-rose-500 hover:underline"
              >
                Disconnect Jellyfin
              </button>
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
                        src={activeShow.artUrl}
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
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => {
                            setTranscode(Boolean(ep.needsTranscode));
                            setPlayingItem(ep);
                          }}
                          className="w-full text-left rounded-2xl border nx-card-interactive p-3.5 flex items-center justify-between gap-3"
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
                        </button>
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
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenItem(item)}
                      className="group text-left rounded-2xl border nx-card-interactive overflow-hidden flex flex-col"
                    >
                      <div className="aspect-[2/3] w-full nx-subtle relative overflow-hidden flex items-center justify-center">
                        {item.artUrl ? (
                          <img
                            src={item.artUrl}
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
                    </button>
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
          onClick={() => setPlayingItem(null)}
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
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTranscode((t) => !t)}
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
                  onClick={() => setPlayingItem(null)}
                  className="p-1.5 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white"
                  aria-label="Close player"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="bg-black aspect-video w-full flex items-center justify-center">
              <video
                key={`${playingItem.id}-${transcode ? 'tx' : 'direct'}`}
                src={`/api/jellyfin/video/${encodeURIComponent(playingItem.id)}${transcode ? '?transcode=1' : ''}`}
                controls
                autoPlay
                playsInline
                className="w-full h-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
