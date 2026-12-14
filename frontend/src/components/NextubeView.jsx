import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Search,
  Tv,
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

  useEffect(() => {
    const refreshBadge = () => {
      getSyncStatusSummary().then((s) => setSyncBadge(s)).catch(() => {});
    };
    refreshBadge();
    window.addEventListener('nexus:sync-updated', refreshBadge);
    return () => window.removeEventListener('nexus:sync-updated', refreshBadge);
  }, []);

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
  const swipeTouchYRef = useRef(null);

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

  const currentShort = shortsList[shortIdx] || null;
  const upNextVideos = items.filter((v) => v.videoId !== watchingVideo?.videoId && !v.isShort);

  return (
    <div className="flex-1 overflow-y-auto nx-bg p-3 sm:p-6 lg:p-8 pb-28">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header + Tabs + Search */}
        <div className="rounded-3xl border border-[var(--nx-border)] bg-gradient-to-br from-sky-600/20 via-[var(--nx-surface)] to-indigo-600/20 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  title="Back to Home (video keeps playing in PiP)"
                  aria-label="Back to Home"
                  className="p-2 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] transition-colors shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg flex items-center justify-center shrink-0">
                <Tv className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-400">
                  Nexus Video Platform
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-extrabold tracking-tight">Nextube</h1>
                  {syncBadge && (
                    <button
                      type="button"
                      onClick={() => runSyncCycle().catch(() => {})}
                      title="Tap to sync with Fedora"
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                        syncBadge.pendingCount > 0 || syncBadge.localUpdated
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      {syncBadge.pendingCount > 0
                        ? `Local • ${syncBadge.pendingCount} queued`
                        : `Synced v${syncBadge.authoritativeVersion || 0}`}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div data-no-tab-swipe="true" className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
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
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all ${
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

          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 nx-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Nextube videos, Shorts, or channels..."
                className="w-full rounded-2xl border border-[var(--nx-border)] bg-black/20 dark:bg-black/35 pl-10 pr-9 py-2.5 text-sm outline-none focus:border-[var(--nx-accent)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    loadDiscover(activeTopic, 'all');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 nx-text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button type="submit" className="px-4 py-2.5 rounded-2xl nx-accent-bg text-xs sm:text-sm font-bold shadow-md">
              Search
            </button>
          </form>

          {section !== 'home' && section !== 'shorts' && section !== 'library' && (
            <div data-no-tab-swipe="true" className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {topics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setWatchingVideo(null);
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
          )}
        </div>

        {/* VERTICAL SWIPE SHORTS VIEW */}
        {section === 'shorts' && (
          <div className="flex flex-col items-center justify-center py-2">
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
                <div className="relative w-[300px] sm:w-[340px] h-[530px] sm:h-[600px] rounded-3xl overflow-hidden border border-[var(--nx-border)] bg-black shadow-2xl">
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

                {/* Shorts Side Controls */}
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

        {/* LANDSCAPE VIDEO WATCH VIEW */}
        {section !== 'shorts' && watchingVideo && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setWatchingVideo(null)}
                  className="inline-flex items-center gap-1 text-xs nx-accent-text hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to feed</span>
                </button>
                <div className="flex items-center gap-2">
                  {onSyncVideo && (
                    <button
                      type="button"
                      onClick={() => onSyncVideo(watchingVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                        watchTogether
                          ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                          : 'nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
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
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)]"
                    >
                      <PictureInPicture2 className="h-3.5 w-3.5" />
                      <span>Mini PiP</span>
                    </button>
                  )}
                </div>
              </div>
              {isPipMinimized ? (
                <div className="aspect-video w-full rounded-3xl border border-[var(--nx-border)] nx-card flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <PictureInPicture2 className="h-8 w-8 text-sky-400" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold">Playing in Picture-in-Picture</div>
                    <p className="text-xs nx-text-muted">Drag the mini player anywhere on your screen or expand it back here.</p>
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
                <div className="aspect-video w-full rounded-3xl overflow-hidden border border-[var(--nx-border)] bg-black shadow-2xl">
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
              <div className="rounded-3xl border nx-card p-4 space-y-3">
                <h2 className="text-base sm:text-lg font-bold leading-snug">{watchingVideo.title}</h2>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-semibold nx-text-muted">{watchingVideo.channelTitle}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(watchingVideo)}
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                        followedChannels.has(watchingVideo.channelId || watchingVideo.channelTitle)
                          ? 'nx-accent-bg'
                          : 'nx-subtle border border-[var(--nx-border)]'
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
                  <div className="flex flex-wrap items-center gap-2 relative">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setReactTargetId((cur) => (cur === `watch-${watchingVideo.videoId}` ? null : `watch-${watchingVideo.videoId}`))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[var(--nx-border)] nx-subtle hover:border-rose-400"
                      >
                        <SmilePlus className="h-3.5 w-3.5 text-rose-400" />
                        <span>React</span>
                      </button>
                      {reactTargetId === `watch-${watchingVideo.videoId}` && (
                        <div className="absolute left-0 bottom-10 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1.5 animate-modal-in">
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
                    {onShareToChat && (
                      <button
                        type="button"
                        onClick={() => handleShare(watchingVideo)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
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
                            <span>Share to Chat</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleLike(watchingVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                        savedIds.has(watchingVideo.videoId)
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                          : 'border-[var(--nx-border)] nx-subtle'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>{savedIds.has(watchingVideo.videoId) ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNotInterested(watchingVideo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[var(--nx-border)] nx-subtle text-zinc-400 hover:text-amber-400"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                      <span>Not interested</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Up Next Queue */}
            <div className="lg:col-span-4 rounded-3xl border nx-card p-4 space-y-3 h-fit">
              <h3 className="text-sm font-bold">Up Next</h3>
              <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {upNextVideos.slice(0, 12).map((v) => (
                  <button
                    key={v.videoId}
                    type="button"
                    onClick={() => openVideo(v)}
                    className="w-full text-left flex gap-2.5 p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <div className="w-28 aspect-video rounded-lg overflow-hidden bg-black/40 shrink-0 relative">
                      <img src={v.thumbnailUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                      {v.durationText && (
                        <span className="absolute bottom-1 right-1 px-1 rounded bg-black/80 text-white text-[9px]">
                          {v.durationText}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold line-clamp-2">{v.title}</div>
                      <div className="text-[11px] nx-text-muted truncate mt-0.5">{v.channelTitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* LIBRARY VIEW */}
        {section === 'library' && !watchingVideo && (
          <div className="space-y-5">
            <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold">Saved Videos ({libraryData.saved.length})</h2>
              {libraryData.saved.length === 0 ? (
                <div className="text-xs nx-text-muted py-4">Videos you Save or Like will appear here.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {libraryData.saved.map((v) => (
                    <button
                      key={v.videoId}
                      type="button"
                      onClick={() => setWatchingVideo(v)}
                      className="text-left rounded-2xl border border-[var(--nx-border)] nx-card-interactive overflow-hidden"
                    >
                      <div className="aspect-video bg-black/40">
                        <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                      </div>
                      <div className="p-3">
                        <div className="text-xs font-bold line-clamp-2">{v.title}</div>
                        <div className="text-[11px] nx-text-muted mt-0.5">{v.channelTitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold">Watch History ({libraryData.history.length})</h2>
              {libraryData.history.length === 0 ? (
                <div className="text-xs nx-text-muted py-4">Your watched Nextube videos will appear here.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {libraryData.history.slice(0, 12).map((v, idx) => (
                    <button
                      key={`${v.videoId}-${idx}`}
                      type="button"
                      onClick={() => setWatchingVideo(v)}
                      className="text-left rounded-2xl border border-[var(--nx-border)] nx-card-interactive overflow-hidden"
                    >
                      <div className="aspect-video bg-black/40">
                        <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                      </div>
                      <div className="p-3">
                        <div className="text-xs font-bold line-clamp-2">{v.title}</div>
                        <div className="text-[11px] nx-text-muted mt-0.5">{v.channelTitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* HOME INTEREST ONBOARDING / EXPLORE INTEREST PICKER */}
        {!watchingVideo && ((section === 'home' && !hasExplicitInterests) || section === 'explore') && (
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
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
        )}

        {/* VIDEO FEED GRID */}
        {section !== 'shorts' && section !== 'library' && !watchingVideo && (
          loading ? (
            <div className="rounded-3xl border nx-card py-14 flex items-center justify-center gap-2 text-xs nx-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading Nextube feed...</span>
            </div>
          ) : error ? (
            <div className="rounded-3xl border nx-card py-10 text-center text-xs text-amber-400">{error}</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((v) => (
                <button
                  key={v.videoId}
                  type="button"
                  onClick={() => openVideo(v)}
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
                    {v.isShort && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-bold">
                        SHORTS
                      </span>
                    )}
                    {v.durationText && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-semibold tabular-nums">
                        {v.durationText}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1">
                    <div className="text-sm font-bold line-clamp-2 leading-snug">{v.title}</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs nx-text-muted truncate">{v.channelTitle}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {v.reason && section === 'home' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full nx-accent-pill shrink-0">
                            {v.reason}
                          </span>
                        )}
                        <div className="relative" onClick={(e) => e.stopPropagation()}>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setReactTargetId((cur) => (cur === `card-${v.videoId}` ? null : `card-${v.videoId}`));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setReactTargetId((cur) => (cur === `card-${v.videoId}` ? null : `card-${v.videoId}`));
                              }
                            }}
                            title="React with emoji burst"
                            className="inline-flex p-1.5 rounded-lg border border-[var(--nx-border)] nx-subtle nx-text-muted hover:text-rose-400"
                          >
                            <SmilePlus className="h-3.5 w-3.5" />
                          </span>
                          {reactTargetId === `card-${v.videoId}` && (
                            <div className="absolute right-0 bottom-8 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1 animate-modal-in">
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
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleShare(v);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                handleShare(v);
                              }
                            }}
                            title="Share to Chat"
                            className={`p-1.5 rounded-lg border transition-colors ${
                              sharedVideoId === v.videoId
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                                : 'border-[var(--nx-border)] nx-subtle nx-text-muted hover:text-[var(--nx-text)]'
                            }`}
                          >
                            {sharedVideoId === v.videoId ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}
