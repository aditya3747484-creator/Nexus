import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Search,
  Film,
  Smartphone,
  Sparkles,
  Loader2,
  X,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  UserPlus,
  UserCheck,
  ChevronUp,
  ChevronDown,
  Home,
  Compass,
  Library,
  ArrowLeft,
  Radio,
  PictureInPicture2,
  Share2,
  Check,
  SmilePlus
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { QUICK_REACT_EMOJIS, triggerEmojiBurst } from '../utils/emojiBurst.js';
import NextubePlayer from './NextubePlayer.jsx';
import { recordActivity, getActiveUserId, getSyncStatusSummary, runSyncCycle } from '../utils/syncEngine.js';
import { getEssentialCache, setEssentialCache, getLocalModel } from '../utils/nexusLocalDb.js';
import { rankItemsWithProfile } from '../utils/recommender.js';
import { searchOfflineYouTube } from '../utils/offlineProvider.js';
import { getServerStatus } from '../utils/serverHealth.js';

export default function NextubeView({
  initialVideo = null,
  onConsumeInitialVideo,
  externalVideo = null,
  onExternalVideoChange = null,
  externalVideoPos = 0,
  onExternalVideoProgress = null,
  watchTogether = false,
  onSyncVideo = null,
  isPipMinimized = false,
  onMinimizePip = null,
  onRestorePip = null,
  onBack = null,
  onShareToChat = null,
  remoteSync = null,
  onPlaybackState = null
}) {
  const [section, setSection] = useState('home'); // 'home' | 'shorts' | 'videos' | 'explore' | 'library' | 'search'
  const [topics, setTopics] = useState([]);
  const [activeTopic, setActiveTopic] = useState('trending');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [shortsList, setShortsList] = useState([]);
  const [shortIdx, setShortIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [localWatchingVideo, setLocalWatchingVideo] = useState(initialVideo);
  const watchingVideo = onExternalVideoChange ? externalVideo : localWatchingVideo;
  const setWatchingVideo = (v) => {
    if (onExternalVideoChange) onExternalVideoChange(v);
    else setLocalWatchingVideo(v);
  };
  const [savedIds, setSavedIds] = useState(new Set());
  const [followedChannels, setFollowedChannels] = useState(new Set());
  const [libraryData, setLibraryData] = useState({ saved: [], history: [], followed: [] });
  const [selectedInterests, setSelectedInterests] = useState([]);
  const [hasExplicitInterests, setHasExplicitInterests] = useState(true);
  const [savingInterests, setSavingInterests] = useState(false);
  const [sharedVideoId, setSharedVideoId] = useState(null);
  const [reactTargetId, setReactTargetId] = useState(null);
  const [syncBadge, setSyncBadge] = useState(null);

  const swipeTouchYRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const refreshBadge = () => {
      getSyncStatusSummary().then((s) => setSyncBadge(s)).catch(() => {});
    };
    refreshBadge();
    window.addEventListener('nexus:sync-updated', refreshBadge);
    return () => window.removeEventListener('nexus:sync-updated', refreshBadge);
  }, []);

  useEffect(() => {
    if (section === 'search' && !watchingVideo) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [section, watchingVideo]);

  const handleShare = async (video) => {
    if (!onShareToChat || !video?.videoId) return;
    try {
      await onShareToChat(video);
      setSharedVideoId(video.videoId);
      setTimeout(() => {
        setSharedVideoId((cur) => (cur === video.videoId ? null : cur));
      }, 2200);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (initialVideo?.videoId) {
      setWatchingVideo(initialVideo);
      setSection(initialVideo.isShort ? 'shorts' : 'videos');
      onConsumeInitialVideo?.();
    }
  }, [initialVideo]);

  const loadLibrary = async () => {
    try {
      const res = await apiFetch('/api/nextube/library');
      const lib = {
        saved: res.saved || [],
        history: res.history || [],
        followed: res.followed || []
      };
      setLibraryData(lib);
      setSavedIds(new Set(lib.saved.map((v) => v.videoId)));
      setFollowedChannels(new Set(lib.followed.map((c) => c.channelId)));
      setEssentialCache('nextube:library', lib).catch(() => {});
    } catch {
      const cached = await getEssentialCache('nextube:library').catch(() => null);
      if (cached) {
        setLibraryData({
          saved: cached.saved || [],
          history: cached.history || [],
          followed: cached.followed || []
        });
        setSavedIds(new Set((cached.saved || []).map((v) => v.videoId)));
        setFollowedChannels(new Set((cached.followed || []).map((c) => c.channelId)));
      }
    }
  };

  useEffect(() => {
    apiFetch('/api/nextube/topics')
      .then((res) => setTopics(res.topics || []))
      .catch(() => {});
    loadLibrary();
  }, []);

  const loadHomeFeed = async () => {
    setLoading(true);
    setError('');
    const uid = getActiveUserId();
    try {
      const data = await apiFetch('/api/nextube/home');
      const feedItems = data.items || [];
      setEssentialCache('nextube:home_feed', feedItems).catch(() => {});
      const model = uid ? await getLocalModel(uid).catch(() => null) : null;
      setItems(model?.profile ? rankItemsWithProfile(feedItems, model.profile) : feedItems);
      setHasExplicitInterests(Boolean(data.hasExplicitInterests));
      setSelectedInterests(data.selectedTopics || []);
    } catch (err) {
      const [cachedHome, model] = await Promise.all([
        getEssentialCache('nextube:home_feed').catch(() => null),
        uid ? getLocalModel(uid).catch(() => null) : Promise.resolve(null)
      ]);
      const fallbackPool = [
        ...(cachedHome || []),
        ...(model?.nextubeRecs || []),
        ...(libraryData.saved || []),
        ...(libraryData.history || [])
      ];
      const deduped = Array.from(
        new Map(fallbackPool.filter((v) => v?.videoId).map((v) => [v.videoId, v])).values()
      );
      if (deduped.length > 0) {
        setItems(rankItemsWithProfile(deduped, model?.profile));
      } else {
        setError(err.message || 'Could not load Nextube Home.');
      }
    } finally {
      setLoading(false);
    }
  };

  const saveInterests = async (topicsList) => {
    setSavingInterests(true);
    try {
      await apiFetch('/api/nextube/interests', {
        method: 'PUT',
        body: JSON.stringify({ topics: topicsList })
      });
      setHasExplicitInterests(true);
      await loadHomeFeed();
    } catch {
      // Ignore
    } finally {
      setSavingInterests(false);
    }
  };

  const loadDiscover = async (topicId, mode = 'all') => {
    setLoading(true);
    setError('');
    const cacheKey = `nextube:discover:${topicId}:${mode}`;
    const uid = getActiveUserId();
    try {
      const data = await apiFetch(
        `/api/nextube/discover?topic=${encodeURIComponent(topicId)}&mode=${encodeURIComponent(mode)}`
      );
      const list = data.items || [];
      setEssentialCache(cacheKey, list).catch(() => {});
      const model = uid ? await getLocalModel(uid).catch(() => null) : null;
      const ranked = model?.profile ? rankItemsWithProfile(list, model.profile) : list;
      if (mode === 'shorts') {
        setShortsList(ranked);
        setShortIdx(0);
      } else {
        setItems(ranked);
      }
    } catch (err) {
      const [cached, model] = await Promise.all([
        getEssentialCache(cacheKey).catch(() => null),
        uid ? getLocalModel(uid).catch(() => null) : Promise.resolve(null)
      ]);
      if (Array.isArray(cached) && cached.length > 0) {
        const ranked = rankItemsWithProfile(cached, model?.profile);
        if (mode === 'shorts') {
          setShortsList(ranked);
          setShortIdx(0);
        } else {
          setItems(ranked);
        }
      } else {
        setError(err.message || 'Could not load Nextube feed.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'home') {
      if (!query.trim()) loadHomeFeed();
    } else if (section === 'shorts') {
      if (shortsList.length === 0) loadDiscover(activeTopic, 'shorts');
    } else if (section === 'videos' || section === 'explore') {
      if (!query.trim()) loadDiscover(activeTopic, section === 'videos' ? 'videos' : 'all');
    }
  }, [section, activeTopic]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    setSection('search');
    setWatchingVideo(null);
    setLoading(true);
    setError('');
    const uid = getActiveUserId();
    if (uid) {
      recordActivity(uid, {
        provider: 'youtube',
        module: 'nextube',
        contentId: clean,
        activityType: 'search',
        topic: activeTopic,
        title: clean
      }).catch(() => {});
    }
    try {
      if (!getServerStatus().online) throw new Error('offline');
      const data = await apiFetch(`/api/nextube/search?q=${encodeURIComponent(clean)}&mode=all`);
      setItems(data.items || []);
    } catch (err) {
      const directItems = await searchOfflineYouTube(clean, { isMusic: false }).catch(() => []);
      if (directItems.length > 0) {
        const model = uid ? await getLocalModel(uid).catch(() => null) : null;
        setItems(model?.profile ? rankItemsWithProfile(directItems, model.profile) : directItems);
        return;
      }
      const qLow = clean.toLowerCase();
      const cachedHome = await getEssentialCache('nextube:home_feed').catch(() => []);
      const localPool = Array.from(
        new Map(
          [...(cachedHome || []), ...(libraryData.saved || []), ...(libraryData.history || [])]
            .filter((v) => v?.videoId)
            .map((v) => [v.videoId, v])
        ).values()
      ).filter(
        (v) =>
          String(v.title || '').toLowerCase().includes(qLow) ||
          String(v.channelTitle || '').toLowerCase().includes(qLow)
      );
      if (localPool.length > 0) {
        const model = uid ? await getLocalModel(uid).catch(() => null) : null;
        setItems(rankItemsWithProfile(localPool, model?.profile));
      } else {
        setError(err.message || 'Search failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleToggleLike = async (video) => {
    const nextLiked = !savedIds.has(video.videoId);
    const uid = getActiveUserId();
    if (uid && video?.videoId) {
      recordActivity(uid, {
        provider: 'youtube',
        module: 'nextube',
        contentId: video.videoId,
        activityType: nextLiked ? 'like' : 'unlike',
        topic: video.topic || activeTopic,
        artist: video.channelTitle,
        title: video.title
      }).catch(() => {});
    }
    setSavedIds((prev) => {
      const copy = new Set(prev);
      if (nextLiked) copy.add(video.videoId);
      else copy.delete(video.videoId);
      return copy;
    });
    setLibraryData((prev) => {
      const nextSaved = nextLiked
        ? [video, ...(prev.saved || []).filter((v) => v.videoId !== video.videoId)]
        : (prev.saved || []).filter((v) => v.videoId !== video.videoId);
      const nextLib = { ...prev, saved: nextSaved };
      setEssentialCache('nextube:library', nextLib).catch(() => {});
      return nextLib;
    });
    await apiFetch('/api/nextube/interact', {
      method: 'POST',
      body: JSON.stringify({ videoId: video.videoId, liked: nextLiked })
    }).catch(() => {});
    loadLibrary();
  };

  const handleNotInterested = async (video) => {
    const uid = getActiveUserId();
    if (uid && video?.videoId) {
      recordActivity(uid, {
        provider: 'youtube',
        module: 'nextube',
        contentId: video.videoId,
        activityType: 'not_interested',
        topic: video.topic || activeTopic,
        artist: video.channelTitle,
        title: video.title
      }).catch(() => {});
    }
    setItems((prev) => prev.filter((v) => v.videoId !== video.videoId));
    setShortsList((prev) => prev.filter((v) => v.videoId !== video.videoId));
    if (watchingVideo?.videoId === video.videoId) {
      setWatchingVideo(null);
    }
    await apiFetch('/api/nextube/interact', {
      method: 'POST',
      body: JSON.stringify({ videoId: video.videoId, notInterested: true })
    }).catch(() => {});
  };

  const handleToggleFollow = async (video) => {
    const cid = video.channelId || video.channelTitle;
    if (!cid) return;
    const isFollowed = followedChannels.has(cid);
    const uid = getActiveUserId();
    if (uid) {
      recordActivity(uid, {
        provider: 'youtube',
        module: 'nextube',
        contentId: cid,
        activityType: isFollowed ? 'unfollow' : 'follow',
        artist: video.channelTitle,
        title: video.channelTitle
      }).catch(() => {});
    }
    setFollowedChannels((prev) => {
      const copy = new Set(prev);
      if (isFollowed) copy.delete(cid);
      else copy.add(cid);
      return copy;
    });
    if (isFollowed) {
      await apiFetch(`/api/nextube/follow/${encodeURIComponent(cid)}`, { method: 'DELETE' }).catch(() => {});
    } else {
      await apiFetch('/api/nextube/follow', {
        method: 'POST',
        body: JSON.stringify({ channelId: cid, channelTitle: video.channelTitle })
      }).catch(() => {});
    }
    loadLibrary();
  };

  const openVideo = (v) => {
    if (v.isShort && section === 'shorts') return;
    const uid = getActiveUserId();
    if (uid && v?.videoId) {
      recordActivity(uid, {
        provider: 'youtube',
        module: 'nextube',
        contentId: v.videoId,
        activityType: 'watch',
        topic: v.topic || activeTopic,
        artist: v.channelTitle,
        title: v.title,
        metadata: { thumbnailUrl: v.thumbnailUrl, durationText: v.durationText, isShort: Boolean(v.isShort) }
      }).catch(() => {});
    }
    setWatchingVideo(v);
  };

  const exitSearchMode = () => {
    setQuery('');
    setSection('home');
    loadHomeFeed();
  };

  const currentShort = shortsList[shortIdx] || null;
  const upNextVideos = items.filter((v) => v.videoId !== watchingVideo?.videoId && !v.isShort);
  const isWatchingLandscape = section !== 'shorts' && Boolean(watchingVideo);
  const isSearchOnly = section === 'search' && !isWatchingLandscape;

  const renderVideoCard = (v, keyPrefix = 'feed') => {
    const initial = String(v.channelTitle || 'N').trim().charAt(0).toUpperCase() || 'N';
    return (
      <div
        key={`${keyPrefix}-${v.videoId}`}
        role="button"
        tabIndex={0}
        onClick={() => openVideo(v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openVideo(v);
          }
        }}
        className="group text-left cursor-pointer sm:rounded-2xl sm:border sm:border-[var(--nx-border)] sm:nx-card-interactive overflow-hidden flex flex-col"
      >
        <div className="relative aspect-video w-full bg-black overflow-hidden">
          <img
            src={v.thumbnailUrl || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
          <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <span className="h-12 w-12 rounded-full bg-red-600/95 text-white flex items-center justify-center shadow-lg">
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </span>
          </div>
          {v.isShort && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-rose-600/95 text-white text-[10px] font-bold tracking-wide">
              SHORTS
            </span>
          )}
          {v.durationText && (
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[11px] font-semibold tabular-nums">
              {v.durationText}
            </span>
          )}
        </div>

        <div className="px-3 py-3 sm:p-3.5 flex items-start gap-3 flex-1">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-sky-500/80 to-indigo-600/80 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
            {initial}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-semibold line-clamp-2 leading-snug">{v.title}</div>
            <div className="flex items-center gap-1.5 text-xs nx-text-muted flex-wrap">
              <span className="truncate max-w-[180px]">{v.channelTitle}</span>
              {v.reason && section === 'home' && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full nx-accent-pill shrink-0">
                  {v.reason}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReactTargetId((cur) => (cur === `card-${v.videoId}` ? null : `card-${v.videoId}`));
                }}
                title="React with emoji burst"
                className="p-1.5 rounded-full nx-text-muted hover:text-rose-400 hover:bg-white/5 transition-colors"
              >
                <SmilePlus className="h-4 w-4" />
              </button>
              {reactTargetId === `card-${v.videoId}` && (
                <div className="absolute right-0 bottom-9 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1 animate-modal-in">
                  {QUICK_REACT_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReactTargetId(null);
                        triggerEmojiBurst(em, { broadcast: true, source: 'nextube-card' });
                      }}
                      className="h-6 w-6 rounded-full text-sm flex items-center justify-center hover:scale-125 transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {onShareToChat && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleShare(v);
                }}
                title="Share to Chat"
                className={`p-1.5 rounded-full transition-colors ${
                  sharedVideoId === v.videoId
                    ? 'text-emerald-400 bg-emerald-500/15'
                    : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-white/5'
                }`}
              >
                {sharedVideoId === v.videoId ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto nx-bg pb-24">
      {/* 1. COMPACT REAL-YT BROWSE HEADER (hidden during Watch & Search-Only views) */}
      {!isWatchingLandscape && !isSearchOnly && (
        <div className="sticky top-0 z-30 nx-bg/95 backdrop-blur-md border-b border-[var(--nx-border)]">
          <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  title="Back to Home (video keeps playing in PiP)"
                  aria-label="Back to Home"
                  className="p-2 rounded-full nx-subtle hover:border-[var(--nx-accent)] transition-colors shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="h-7 w-9 rounded-lg bg-gradient-to-br from-red-500 to-rose-600 text-white shadow flex items-center justify-center shrink-0">
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              </div>
              <span className="text-lg font-extrabold tracking-tight truncate">Nextube</span>
              {syncBadge && (
                <button
                  type="button"
                  onClick={() => runSyncCycle().catch(() => {})}
                  title="Tap to sync with Fedora"
                  className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                    syncBadge.pendingCount > 0 || syncBadge.localUpdated
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  {syncBadge.pendingCount > 0
                    ? `${syncBadge.pendingCount} queued`
                    : `v${syncBadge.authoritativeVersion || 0}`}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSection('search')}
                title="Search Nextube"
                aria-label="Search Nextube"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold transition-colors"
              >
                <Search className="h-4 w-4" />
                <span className="hidden sm:inline">Search</span>
              </button>
            </div>
          </div>

          {/* Section Nav + Topic Chips */}
          <div className="max-w-7xl mx-auto px-3 sm:px-5 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar" data-no-tab-swipe="true">
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'shorts', label: 'Shorts', icon: Smartphone },
              { id: 'videos', label: 'Videos', icon: Film },
              { id: 'explore', label: 'Explore', icon: Compass },
              { id: 'library', label: 'Library', icon: Library }
            ].map((t) => {
              const Icon = t.icon;
              const active = section === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSection(t.id);
                    if (t.id !== 'videos') setWatchingVideo(null);
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-[var(--nx-text)] text-[var(--nx-bg)] shadow-sm'
                      : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}

            {section !== 'shorts' && section !== 'library' && topics.length > 0 && (
              <>
                <div className="h-4 w-px bg-[var(--nx-border)] mx-1 shrink-0" />
                {topics.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setWatchingVideo(null);
                      setActiveTopic(t.id);
                      if (section === 'home') setSection('explore');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                      activeTopic === t.id && section !== 'home' && !query
                        ? 'nx-accent-bg shadow-xs'
                        : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {t.id === 'trending' ? '🔥 ' : ''}{t.label}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. SEARCH-ONLY TOP BAR (when searching: ONLY search bar + results on screen) */}
      {isSearchOnly && (
        <div className="sticky top-0 z-30 nx-bg/95 backdrop-blur-md border-b border-[var(--nx-border)]">
          <form onSubmit={handleSearch} className="max-w-4xl mx-auto px-3 sm:px-5 py-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={exitSearchMode}
              title="Back"
              aria-label="Back"
              className="p-2 rounded-full nx-subtle hover:bg-white/10 shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="relative flex-1">
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search YouTube / Nextube..."
                className="w-full rounded-full border border-[var(--nx-border)] bg-black/20 dark:bg-black/40 pl-4 pr-9 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 nx-text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="p-2.5 rounded-full nx-accent-bg text-white shadow-md shrink-0"
              aria-label="Run search"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* 3. VERTICAL SWIPE SHORTS VIEW */}
      {section === 'shorts' && (
        <div className="max-w-7xl mx-auto px-3 py-4 flex flex-col items-center justify-center">
          {loading ? (
            <div className="py-16 flex items-center gap-2 text-xs nx-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading Shorts...</span>
            </div>
          ) : !currentShort ? (
            <div className="py-16 text-xs nx-text-muted">No Shorts found.</div>
          ) : (
            <div
              onTouchStart={(e) => {
                swipeTouchYRef.current = e.touches[0]?.clientY ?? null;
              }}
              onTouchEnd={(e) => {
                if (swipeTouchYRef.current === null) return;
                const diff = swipeTouchYRef.current - (e.changedTouches[0]?.clientY ?? swipeTouchYRef.current);
                swipeTouchYRef.current = null;
                if (diff > 55 && shortIdx < shortsList.length - 1) setShortIdx((i) => i + 1);
                else if (diff < -55 && shortIdx > 0) setShortIdx((i) => i - 1);
              }}
              className="flex items-center gap-3 sm:gap-5"
            >
              <div className="relative w-[310px] sm:w-[350px] h-[540px] sm:h-[610px] rounded-3xl overflow-hidden border border-[var(--nx-border)] bg-black shadow-2xl">
                <NextubePlayer
                  video={currentShort}
                  isShort
                  onEnded={() => {
                    if (shortIdx < shortsList.length - 1) setShortIdx((i) => i + 1);
                  }}
                  onSkipNext={() => {
                    if (shortIdx < shortsList.length - 1) setShortIdx((i) => i + 1);
                  }}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-4 pt-10">
                  <div className="text-xs font-bold text-white line-clamp-2">{currentShort.title}</div>
                  <div className="text-[11px] text-zinc-300 mt-0.5">{currentShort.channelTitle}</div>
                </div>
              </div>

              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  disabled={shortIdx <= 0}
                  onClick={() => setShortIdx((i) => Math.max(0, i - 1))}
                  className="p-2.5 rounded-full border border-[var(--nx-border)] nx-card disabled:opacity-30"
                  title="Previous Short"
                >
                  <ChevronUp className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleLike(currentShort)}
                  className={`p-2.5 rounded-full border border-[var(--nx-border)] nx-card ${
                    savedIds.has(currentShort.videoId) ? 'text-rose-500 border-rose-500/40' : ''
                  }`}
                  title="Like / Save Short"
                >
                  <ThumbsUp className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNotInterested(currentShort);
                    if (shortIdx >= shortsList.length - 1) setShortIdx(0);
                  }}
                  className="p-2.5 rounded-full border border-[var(--nx-border)] nx-card text-zinc-400 hover:text-amber-400"
                  title="Not interested"
                >
                  <ThumbsDown className="h-5 w-5" />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setReactTargetId((cur) => (cur === `short-${currentShort.videoId}` ? null : `short-${currentShort.videoId}`))}
                    title="React with emoji burst"
                    className="p-3 rounded-2xl border border-[var(--nx-border)] nx-card hover:text-rose-400"
                  >
                    <SmilePlus className="h-5 w-5" />
                  </button>
                  {reactTargetId === `short-${currentShort.videoId}` && (
                    <div className="absolute right-14 top-0 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1.5 animate-modal-in">
                      {QUICK_REACT_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setReactTargetId(null);
                            triggerEmojiBurst(em, { broadcast: true, source: 'nextube-short' });
                          }}
                          className="h-7 w-7 rounded-full text-base flex items-center justify-center hover:scale-125 transition-transform"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {onShareToChat && (
                  <button
                    type="button"
                    onClick={() => handleShare(currentShort)}
                    title="Share Short to Chat"
                    className={`p-3 rounded-2xl border transition-all ${
                      sharedVideoId === currentShort.videoId
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                        : 'border-[var(--nx-border)] nx-card'
                    }`}
                  >
                    {sharedVideoId === currentShort.videoId ? <Check className="h-5 w-5" /> : <Share2 className="h-5 w-5" />}
                  </button>
                )}
                <button
                  type="button"
                  disabled={shortIdx >= shortsList.length - 1}
                  onClick={() => setShortIdx((i) => Math.min(shortsList.length - 1, i + 1))}
                  className="p-2.5 rounded-full border border-[var(--nx-border)] nx-card disabled:opacity-30"
                  title="Next Short"
                >
                  <ChevronDown className="h-5 w-5" />
                </button>
                <div className="text-[10px] nx-text-muted tabular-nums">
                  {shortIdx + 1}/{shortsList.length}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. REAL-YT WATCH VIEW: ZERO BLOCKS ABOVE THE PLAYING VIDEO */}
      {isWatchingLandscape && (
        <div className="max-w-7xl mx-auto lg:px-6 lg:pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8">
              {/* Edge-to-edge sticky 16:9 player at the very top */}
              <div className="sticky top-0 z-20 lg:static bg-black lg:rounded-2xl overflow-hidden shadow-2xl">
                {isPipMinimized ? (
                  <div className="aspect-video w-full nx-card flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <PictureInPicture2 className="h-8 w-8 text-sky-400" />
                    <div className="space-y-1">
                      <div className="text-sm font-bold">Playing in Picture-in-Picture</div>
                      <p className="text-xs nx-text-muted">Drag the mini player anywhere or expand it back here.</p>
                    </div>
                    {onRestorePip && (
                      <button
                        type="button"
                        onClick={onRestorePip}
                        className="px-4 py-2 rounded-full nx-accent-bg text-xs font-bold shadow-md"
                      >
                        Expand Back Here
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="aspect-video w-full bg-black">
                    <NextubePlayer
                      video={watchingVideo}
                      startSeconds={externalVideoPos}
                      remoteSync={remoteSync}
                      onPlaybackState={onPlaybackState}
                      onProgress={onExternalVideoProgress}
                      onSkipNext={() => {
                        if (upNextVideos[0]) setWatchingVideo(upNextVideos[0]);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Video title, channel, and horizontal YouTube action pills */}
              <div className="px-3.5 sm:px-4 lg:px-0 py-3.5 space-y-3 border-b border-[var(--nx-border)] lg:border-none">
                <h2 className="text-base sm:text-xl font-bold leading-snug">{watchingVideo.title}</h2>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {String(watchingVideo.channelTitle || 'N').trim().charAt(0).toUpperCase() || 'N'}
                    </div>
                    <span className="text-sm font-semibold truncate">{watchingVideo.channelTitle}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleFollow(watchingVideo)}
                    className={`inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 ${
                      followedChannels.has(watchingVideo.channelId || watchingVideo.channelTitle)
                        ? 'nx-subtle border border-[var(--nx-border)]'
                        : 'bg-[var(--nx-text)] text-[var(--nx-bg)]'
                    }`}
                  >
                    {followedChannels.has(watchingVideo.channelId || watchingVideo.channelTitle) ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Scrollable action bar (including Back to feed, Sync, Mini PiP, React, Share, Save) */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setWatchingVideo(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)] shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>

                  {onSyncVideo && (
                    <button
                      type="button"
                      onClick={() => onSyncVideo(watchingVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 ${
                        watchTogether
                          ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                          : 'nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
                      }`}
                    >
                      <Radio className={`h-3.5 w-3.5 ${watchTogether ? 'animate-pulse' : ''}`} />
                      <span>{watchTogether ? 'Synced' : 'Sync'}</span>
                    </button>
                  )}

                  {onMinimizePip && (
                    <button
                      type="button"
                      onClick={onMinimizePip}
                      title="Pop out into draggable Picture-in-Picture"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)] shrink-0"
                    >
                      <PictureInPicture2 className="h-3.5 w-3.5" />
                      <span>Mini PiP</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleLike(watchingVideo)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 ${
                      savedIds.has(watchingVideo.videoId)
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                        : 'border-[var(--nx-border)] nx-subtle'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>{savedIds.has(watchingVideo.videoId) ? 'Saved' : 'Save'}</span>
                  </button>

                  {onShareToChat && (
                    <button
                      type="button"
                      onClick={() => handleShare(watchingVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all shrink-0 ${
                        sharedVideoId === watchingVideo.videoId
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : 'border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)]'
                      }`}
                    >
                      {sharedVideoId === watchingVideo.videoId ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Shared!</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3.5 w-3.5" />
                          <span>Share</span>
                        </>
                      )}
                    </button>
                  )}

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setReactTargetId((cur) => (cur === `watch-${watchingVideo.videoId}` ? null : `watch-${watchingVideo.videoId}`))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[var(--nx-border)] nx-subtle hover:border-rose-400"
                    >
                      <SmilePlus className="h-3.5 w-3.5 text-rose-400" />
                      <span>React</span>
                    </button>
                    {reactTargetId === `watch-${watchingVideo.videoId}` && (
                      <div className="fixed left-4 bottom-24 sm:absolute sm:left-0 sm:bottom-11 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1.5 animate-modal-in">
                        {QUICK_REACT_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setReactTargetId(null);
                              triggerEmojiBurst(em, { broadcast: true, source: 'nextube-watch' });
                            }}
                            className="h-7 w-7 rounded-full text-base flex items-center justify-center hover:scale-125 transition-transform"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNotInterested(watchingVideo)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[var(--nx-border)] nx-subtle text-zinc-400 hover:text-amber-400 shrink-0"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    <span>Hide</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Up Next Queue (full-width YT cards on mobile, compact sidebar on desktop) */}
            <div className="lg:col-span-4 space-y-3 pb-6">
              <h3 className="text-sm font-bold px-3.5 lg:px-0">Up Next</h3>
              <div className="grid grid-cols-1 gap-4 lg:gap-2.5 lg:max-h-[700px] lg:overflow-y-auto lg:pr-1">
                {upNextVideos.slice(0, 14).map((v) => (
                  <button
                    key={v.videoId}
                    type="button"
                    onClick={() => openVideo(v)}
                    className="w-full text-left flex flex-col sm:flex-row lg:flex-row gap-2.5 sm:px-3.5 lg:px-1.5 lg:py-1.5 lg:rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <div className="w-full sm:w-44 lg:w-36 aspect-video sm:rounded-xl lg:rounded-lg overflow-hidden bg-black shrink-0 relative">
                      <img src={v.thumbnailUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                      {v.durationText && (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-white text-[10px] font-semibold tabular-nums">
                          {v.durationText}
                        </span>
                      )}
                    </div>
                    <div className="px-3.5 sm:px-0 min-w-0 flex-1">
                      <div className="text-sm lg:text-xs font-semibold line-clamp-2 leading-snug">{v.title}</div>
                      <div className="text-xs lg:text-[11px] nx-text-muted truncate mt-1">{v.channelTitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. LIBRARY VIEW */}
      {section === 'library' && !isWatchingLandscape && (
        <div className="max-w-7xl mx-auto px-3 sm:px-5 pt-4 space-y-5">
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold">Saved Videos ({libraryData.saved.length})</h2>
            {libraryData.saved.length === 0 ? (
              <div className="text-xs nx-text-muted py-4">Videos you Save or Like will appear here.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {libraryData.saved.map((v) => renderVideoCard(v, 'saved'))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold">Watch History ({libraryData.history.length})</h2>
            {libraryData.history.length === 0 ? (
              <div className="text-xs nx-text-muted py-4">Your watched Nextube videos will appear here.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {libraryData.history.slice(0, 12).map((v, idx) => renderVideoCard(v, `hist-${idx}`))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. HOME INTEREST ONBOARDING / EXPLORE INTEREST PICKER (hidden in Search-Only mode) */}
      {!isWatchingLandscape && !isSearchOnly && ((section === 'home' && !hasExplicitInterests) || section === 'explore') && (
        <div className="max-w-7xl mx-auto px-3 sm:px-5 pt-4">
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-sky-400" />
                  <span>{section === 'home' ? 'Personalize Your Nextube Feed' : 'Your Topic Interests'}</span>
                </h2>
                <p className="text-xs nx-text-muted mt-0.5">
                  Pick topics you enjoy—our recommendation engine learns as you watch.
                </p>
              </div>
              <button
                type="button"
                disabled={savingInterests || selectedInterests.length === 0}
                onClick={() => saveInterests(selectedInterests)}
                className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-40 shrink-0"
              >
                {savingInterests ? 'Saving...' : 'Save Interests'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {topics.filter((t) => t.id !== 'trending').map((t) => {
                const picked = selectedInterests.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedInterests((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      picked
                        ? 'nx-accent-bg shadow-xs'
                        : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {picked ? '✓ ' : '+ '}{t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 7. REAL-YT VIDEO FEED GRID (Full-width thumbnails on mobile, 2/3-col on desktop) */}
      {section !== 'shorts' && section !== 'library' && !isWatchingLandscape && (
        <div className="max-w-7xl mx-auto sm:px-5 pt-2 sm:pt-4">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs nx-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{isSearchOnly ? 'Searching Nextube...' : 'Loading Nextube feed...'}</span>
            </div>
          ) : error ? (
            <div className="mx-3 rounded-2xl border border-[var(--nx-border)] nx-card py-10 text-center text-xs text-amber-400">
              {error}
            </div>
          ) : items.length === 0 && isSearchOnly ? (
            <div className="py-16 text-center text-xs nx-text-muted">
              {query.trim() ? 'No matching videos found. Try another search.' : 'Type a search above to find videos on Nextube.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {items.map((v) => renderVideoCard(v, 'feed'))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
