import { useEffect, useState } from 'react';
import {
  Play,
  Search,
  Tv,
  Flame,
  Film,
  Smartphone,
  Sparkles,
  Loader2,
  X
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

export default function NextubeView() {
  const [topics, setTopics] = useState([]);
  const [activeTopic, setActiveTopic] = useState('trending');
  const [mode, setMode] = useState('all'); // 'all' | 'videos' | 'shorts'
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeVideo, setActiveVideo] = useState(null);

  useEffect(() => {
    apiFetch('/api/nextube/topics')
      .then((res) => setTopics(res.topics || []))
      .catch(() => {});
  }, []);

  const loadDiscover = async (topicId, nextMode) => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(
        `/api/nextube/discover?topic=${encodeURIComponent(topicId)}&mode=${encodeURIComponent(nextMode)}`
      );
      setItems(data.items || []);
    } catch (err) {
      setError(err.message || 'Could not load Nextube feed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!query.trim()) {
      loadDiscover(activeTopic, mode);
    }
  }, [activeTopic, mode]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) {
      loadDiscover(activeTopic, mode);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(
        `/api/nextube/search?q=${encodeURIComponent(clean)}&mode=${encodeURIComponent(mode)}`
      );
      setItems(data.items || []);
    } catch (err) {
      setError(err.message || 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto nx-bg p-4 sm:p-6 lg:p-8 pb-28">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Nextube Header & Search */}
        <div className="rounded-3xl border border-[var(--nx-border)] bg-gradient-to-br from-sky-600/20 via-[var(--nx-surface)] to-indigo-600/20 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg flex items-center justify-center shrink-0">
                <Tv className="h-6 w-6" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-400">
                  Nexus Video Discovery • Cached
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Nextube</h1>
              </div>
            </div>

            <div className="inline-flex items-center p-1 rounded-2xl border border-[var(--nx-border)] nx-subtle self-start sm:self-auto">
              {[
                { id: 'all', label: 'All', icon: Sparkles },
                { id: 'videos', label: 'Videos', icon: Film },
                { id: 'shorts', label: 'Shorts', icon: Smartphone }
              ].map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      active ? 'nx-accent-bg shadow-sm' : 'nx-text-muted hover:text-[var(--nx-text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 nx-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Nextube videos, Shorts, or topics..."
                className="w-full rounded-2xl border border-[var(--nx-border)] bg-black/20 dark:bg-black/35 pl-10 pr-9 py-2.5 text-sm outline-none focus:border-[var(--nx-accent)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    loadDiscover(activeTopic, mode);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 nx-text-muted hover:text-[var(--nx-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2.5 rounded-2xl nx-accent-bg text-xs sm:text-sm font-bold shadow-md disabled:opacity-50"
            >
              Search
            </button>
          </form>

          {/* Topic Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {topics.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveTopic(t.id);
                }}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  activeTopic === t.id && !query
                    ? 'nx-accent-bg shadow-xs'
                    : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                {t.id === 'trending' ? '🔥 ' : ''}{t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Discovery Grid */}
        {loading ? (
          <div className="rounded-3xl border nx-card py-14 flex items-center justify-center gap-2 text-xs nx-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading Nextube feed...</span>
          </div>
        ) : error ? (
          <div className="rounded-3xl border nx-card py-10 text-center text-xs text-amber-400">{error}</div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl border nx-card py-12 text-center text-xs nx-text-muted">
            No videos found for this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((v) => (
              <button
                key={v.videoId}
                type="button"
                onClick={() => setActiveVideo(v)}
                className="group text-left rounded-2xl border border-[var(--nx-border)] nx-card-interactive overflow-hidden flex flex-col"
              >
                <div className="relative aspect-video w-full bg-black/50 overflow-hidden">
                  <img
                    src={v.thumbnailUrl || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="h-11 w-11 rounded-full bg-sky-500 text-white flex items-center justify-center shadow-lg">
                      <Play className="h-5 w-5 fill-current ml-0.5" />
                    </span>
                  </div>
                  {v.isShort ? (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-bold">
                      SHORTS
                    </span>
                  ) : null}
                  {v.durationText ? (
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-semibold tabular-nums">
                      {v.durationText}
                    </span>
                  ) : null}
                </div>
                <div className="p-3.5 space-y-1 flex-1">
                  <div className="text-sm font-bold line-clamp-2 leading-snug">{v.title}</div>
                  <div className="text-xs nx-text-muted truncate">{v.channelTitle}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Temporary Phase 1 Preview Modal (Phase 2 upgrades this to full IFrame SDK + Vertical Shorts) */}
      {activeVideo && (
        <div
          onClick={() => setActiveVideo(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl border nx-card overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--nx-border)]">
              <div className="min-w-0 pr-3">
                <div className="text-sm font-bold truncate">{activeVideo.title}</div>
                <div className="text-xs nx-text-muted truncate">{activeVideo.channelTitle}</div>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="p-1.5 rounded-xl nx-text-muted hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(activeVideo.videoId)}?autoplay=1&rel=0`}
                title={activeVideo.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
