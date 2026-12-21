import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Plus,
  Heart,
  Star,
  Share2,
  Radio,
  Trash2,
  ExternalLink,
  Sparkles,
  Clock,
  Flame,
  Eye,
  X,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Zap,
  Play,
  Pause,
  RotateCcw,
  Bookmark,
  SlidersHorizontal
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getSocket } from '../utils/socket.js';

const SHORT_TOPICS = [
  { id: 'trending', label: '✨ For You', queries: ['viral funny shorts', 'trending shorts india', 'best shorts 2026', 'satisfying shorts'] },
  { id: 'funny', label: '😂 Funny', queries: ['comedy shorts india', 'funny memes shorts', 'try not to laugh shorts'] },
  { id: 'music', label: '🎵 Music', queries: ['aesthetic music edit shorts', 'bollywood lofi shorts', 'song cover shorts'] },
  { id: 'edits', label: '🎬 Edits', queries: ['cinematic car edit shorts', 'anime edit shorts', 'movie edit shorts'] },
  { id: 'cats', label: '🐱 Cute', queries: ['cute cats shorts', 'funny kittens shorts', 'adorable pets shorts'] },
  { id: 'tech', label: '💻 Tech', queries: ['cool tech gadgets shorts', 'coding tips shorts', 'ai tools shorts'] },
  { id: 'study', label: '📚 Study', queries: ['study motivation shorts', 'jee tips shorts', 'science facts shorts'] },
  { id: 'food', label: '🍜 Food', queries: ['street food india shorts', 'easy recipe shorts', 'quick snacks shorts'] },
  { id: 'travel', label: '✈️ Travel', queries: ['beautiful places india shorts', 'travel aesthetic shorts', 'mountains nature shorts'] }
];

const IG_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'funny', label: 'Funny' },
  { id: 'music', label: 'Music' },
  { id: 'edits', label: 'Edits' },
  { id: 'love', label: 'Love' },
  { id: 'travel', label: 'Travel' },
  { id: 'coding', label: 'Coding' },
  { id: 'study', label: 'Study' },
  { id: 'food', label: 'Food' },
  { id: 'other', label: 'Other' }
];
const ADD_CATEGORIES = IG_CATEGORIES.filter((c) => c.id !== 'all');

const SEEN_STORAGE_KEY = 'nexus_shorts_seen_v1';
const SEEN_TITLES_KEY = 'nexus_shorts_seen_titles_v1';
const LAST_REEL_KEY = 'nexus_shorts_last_v1';
const LIKED_STORAGE_KEY = 'nexus_shorts_liked_v1';
const ALGO_STORAGE_KEY = 'nexus_shorts_algo_v1';
const MAX_STORED_SEEN = 5000;
const MAX_STORED_TITLES = 600;
const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth < 768;
const PRELOAD_AHEAD_PC = 1;
const PRELOAD_AHEAD_MOBILE = 1;
const KEEP_BEHIND_PC = 0;
const KEEP_BEHIND_MOBILE = 0;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'your', 'you', 'are',
  'was', 'not', 'but', 'have', 'all', 'can', 'will', 'just', 'like', 'how',
  'what', 'when', 'who', 'why', 'short', 'shorts', 'viral', 'trending', 'best',
  'video', 'youtube', 'reels', 'reel', 'india', 'indian', '2025', '2026', 'new', 'part'
]);

function extractKeywords(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .slice(0, 6);
}

function loadSeenShortsSet() {
  try {
    const arr = JSON.parse(localStorage.getItem(SEEN_STORAGE_KEY) || '[]');
    if (Array.isArray(arr)) return new Set(arr.filter(Boolean));
  } catch {}
  return new Set();
}

function normalizeTitleKey(title = '') {
  return String(title)
    .toLowerCase()
    .replace(/#\w+/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 64);
}

function loadSeenTitlesSet() {
  try {
    const arr = JSON.parse(localStorage.getItem(SEEN_TITLES_KEY) || '[]');
    return new Set(Array.isArray(arr) ? arr.filter(Boolean).slice(-MAX_STORED_TITLES) : []);
  } catch {
    return new Set();
  }
}

function saveSeenTitlesSet(set) {
  try {
    localStorage.setItem(SEEN_TITLES_KEY, JSON.stringify(Array.from(set).slice(-MAX_STORED_TITLES)));
  } catch {}
}

function loadLikedReelsList() {
  try {
    const arr = JSON.parse(localStorage.getItem(LIKED_STORAGE_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((x) => x && x.vid) : [];
  } catch {
    return [];
  }
}

function saveLikedReelsList(list) {
  try {
    localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {}
}

function saveLastWatchedReel(vid, title) {
  try {
    localStorage.setItem(LAST_REEL_KEY, JSON.stringify({ vid, title: title || '', at: Date.now() }));
  } catch {}
}

function saveSeenShortsSet(set) {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-MAX_STORED_SEEN)));
  } catch {}
}

function loadAlgoProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(ALGO_STORAGE_KEY) || '{}');
    return {
      topics: p?.topics && typeof p.topics === 'object' ? p.topics : {},
      keywords: p?.keywords && typeof p.keywords === 'object' ? p.keywords : {},
      channels: p?.channels && typeof p.channels === 'object' ? p.channels : {},
      searches: Array.isArray(p?.searches) ? p.searches.slice(0, 12) : []
    };
  } catch {
    return { topics: {}, keywords: {}, channels: {}, searches: [] };
  }
}

function saveAlgoProfile(profile) {
  try {
    // Keep keyword map compact (top 60)
    const trimmedKw = Object.fromEntries(
      Object.entries(profile.keywords || {})
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 60)
    );
    const trimmedCh = Object.fromEntries(
      Object.entries(profile.channels || {})
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 40)
    );
    localStorage.setItem(
      ALGO_STORAGE_KEY,
      JSON.stringify({
        topics: profile.topics || {},
        keywords: trimmedKw,
        channels: trimmedCh,
        searches: Array.isArray(profile.searches) ? profile.searches.slice(0, 12) : []
      })
    );
  } catch {}
}

function scoreShort(item, profile) {
  let score = 0;
  if (item._topic && profile.topics[item._topic]) {
    score += profile.topics[item._topic] * 1.6;
  }
  const ch = (item.channelTitle || '').toLowerCase();
  if (ch && profile.channels[ch]) {
    score += profile.channels[ch] * 2;
  }
  for (const kw of extractKeywords(item.title)) {
    if (profile.keywords[kw]) score += profile.keywords[kw];
  }
  // Tiny randomness so feed never feels robotic
  score += Math.random() * 0.8;
  return score;
}

function getYtVideoId(item) {
  return item?.videoId || item?.video_id || item?.id || '';
}

function loadInstagramEmbedScript() {
  return new Promise((resolve) => {
    if (window.instgrm?.Embeds?.process) {
      resolve(true);
      return;
    }
    let script = document.getElementById('nx-ig-embed-js');
    if (!script) {
      script = document.createElement('script');
      script.id = 'nx-ig-embed-js';
      script.src = 'https://www.instagram.com/embed.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    } else {
      script.addEventListener('load', () => resolve(true), { once: true });
      setTimeout(() => resolve(Boolean(window.instgrm?.Embeds?.process)), 1500);
    }
  });
}

function InstagramEmbedFrame({ url, onInteract }) {
  const wrapRef = useRef(null);
  const [html, setHtml] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setHtml('');
    apiFetch(`/api/reels/oembed?url=${encodeURIComponent(url)}`)
      .then((res) => {
        if (!active) return;
        if (res?.html) setHtml(res.html);
        else setFailed(true);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [url]);

  useEffect(() => {
    if (!html || !wrapRef.current) return;
    loadInstagramEmbedScript().then(() => {
      try { window.instgrm?.Embeds?.process(); } catch {}
    });
  }, [html]);

  if (failed) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-6 text-center rounded-2xl bg-black/40 border border-white/10 min-h-[260px]">
        <Film className="h-9 w-9 text-pink-400/70" />
        <p className="text-xs text-zinc-300 max-w-xs">
          Couldn&apos;t load the inline Instagram preview (the Reel may be private or restricted).
        </p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onInteract}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 text-white text-xs font-bold shadow"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Open on Instagram
        </a>
      </div>
    );
  }
  if (!html) {
    return (
      <div className="flex items-center justify-center min-h-[260px] rounded-2xl bg-black/30 border border-white/10 text-xs text-zinc-400">
        Loading Instagram preview…
      </div>
    );
  }
  return (
    <div
      ref={wrapRef}
      onClick={onInteract}
      className="ig-embed-wrap w-full overflow-hidden rounded-2xl bg-white/5 flex justify-center"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export default function ReelsView({ currentUser, onShareToChat, onShareVideo, onBack }) {
  const [sourceTab, setSourceTab] = useState('shorts');
  const [toast, setToast] = useState('');
  const [syncBanner, setSyncBanner] = useState(null);

  // Endless YouTube Shorts state
  const [topicId, setTopicId] = useState('trending');
  const [customSearch, setCustomSearch] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [shorts, setShorts] = useState([]);
  const [shortsLoading, setShortsLoading] = useState(false);
  const [shortsError, setShortsError] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [likedReels, setLikedReels] = useState(() => loadLikedReelsList());
  const [likedIds, setLikedIds] = useState(() => new Set(loadLikedReelsList().map((x) => x.vid)));
  const [savedColIds, setSavedColIds] = useState(() => new Set());
  const [showYtControls, setShowYtControls] = useState(true); // Keep YT Settings & Quality gear visible by default
  const [preloadAhead, setPreloadAhead] = useState(() => (isMobileViewport() ? PRELOAD_AHEAD_MOBILE : PRELOAD_AHEAD_PC));
  const [keepBehind, setKeepBehind] = useState(() => (isMobileViewport() ? KEEP_BEHIND_MOBILE : KEEP_BEHIND_PC));
  const [colItems, setColItems] = useState([]);
  const [colLoading, setColLoading] = useState(false);
  const [algoProfile, setAlgoProfile] = useState(loadAlgoProfile);

  const iframeRefs = useRef({});
  const warmedRef = useRef(new Set());
  const activeVidRef = useRef(null);
  const seenIdsRef = useRef(loadSeenShortsSet());
  const persistentSeenRef = useRef(loadSeenShortsSet());
  const persistentSeenTitlesRef = useRef(loadSeenTitlesSet());
  const [seenCount, setSeenCount] = useState(() => loadSeenShortsSet().size);
  const algoRef = useRef(algoProfile);
  const queryCursorRef = useRef(0);
  const feedRef = useRef(null);
  const slideRefs = useRef([]);
  const watchStartRef = useRef({ idx: 0, ts: Date.now() });

  // Saved Instagram Reels state
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sortMode, setSortMode] = useState('smart');
  const [category, setCategory] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('funny');
  const [saving, setSaving] = useState(false);
  const [activeIgId, setActiveIgId] = useState(null);

  useEffect(() => { algoRef.current = algoProfile; }, [algoProfile]);
  useEffect(() => {
    const flushSeen = () => {
      saveSeenShortsSet(persistentSeenRef.current);
      saveSeenTitlesSet(persistentSeenTitlesRef.current);
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushSeen(); };
    window.addEventListener('pagehide', flushSeen);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushSeen);
      document.removeEventListener('visibilitychange', onVisibility);
      flushSeen();
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      const mobile = isMobileViewport();
      setPreloadAhead(mobile ? PRELOAD_AHEAD_MOBILE : PRELOAD_AHEAD_PC);
      setKeepBehind(mobile ? KEEP_BEHIND_MOBILE : KEEP_BEHIND_PC);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  // Update local personalized "For You" algorithm weights
  const applyAlgoSignal = useCallback((item, weight) => {
    if (!item || !weight) return;
    setAlgoProfile((prev) => {
      const next = {
        topics: { ...prev.topics },
        keywords: { ...prev.keywords },
        channels: { ...prev.channels }
      };
      const tKey = item._topic && item._topic !== 'trending' ? item._topic : null;
      if (tKey) next.topics[tKey] = Math.max(-10, Math.min(60, (next.topics[tKey] || 0) + weight));
      const ch = (item.channelTitle || '').toLowerCase();
      if (ch && ch !== 'youtube shorts') {
        next.channels[ch] = Math.max(-6, Math.min(40, (next.channels[ch] || 0) + Math.sign(weight)));
      }
      for (const kw of extractKeywords(item.title)) {
        next.keywords[kw] = Math.max(-6, Math.min(30, (next.keywords[kw] || 0) + weight * 0.6));
      }
      saveAlgoProfile(next);
      return next;
    });
  }, []);

  const topLearnedTopics = useMemo(() => {
    return Object.entries(algoProfile.topics || {})
      .filter(([, score]) => score > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => SHORT_TOPICS.find((t) => t.id === id)?.label || id);
  }, [algoProfile]);

  const fetchShortsBatch = useCallback(async ({ reset = false, searchOverride = null, topicOverride = null } = {}) => {
    setShortsLoading(true);
    setShortsError('');
    try {
      const useTopic = topicOverride || topicId;
      const useSearch = searchOverride !== null ? searchOverride : activeSearchQuery;
      const topicObj = SHORT_TOPICS.find((t) => t.id === useTopic) || SHORT_TOPICS[0];

      if (reset) {
        seenIdsRef.current = new Set(persistentSeenRef.current);
        queryCursorRef.current = 0;
        warmedRef.current.clear();
    setShorts([]);
        setActiveIdx(0);
        if (feedRef.current) feedRef.current.scrollTop = 0;
      }

      const pickPersonalizedQuery = (cursor) => {
        if (useSearch.trim()) {
          const suffixes = ['shorts', 'viral shorts', 'funny shorts', 'best shorts', 'new shorts'];
          return cursor === 0 ? `${useSearch.trim()} shorts` : `${useSearch.trim()} ${suffixes[cursor % suffixes.length]}`;
        }
        // In "For You" mode, actively use saved SEARCHES + top liked topics & keywords!
        if (useTopic === 'trending') {
          const prof = algoRef.current;
          const savedSearches = Array.isArray(prof.searches) ? prof.searches : [];
          const rankedTopics = Object.entries(prof.topics || {})
            .filter(([k, v]) => v > 0 && k !== 'trending')
            .sort((a, b) => b[1] - a[1]);
          const topKws = Object.entries(prof.keywords || {})
            .filter(([, v]) => v > 1)
            .sort((a, b) => b[1] - a[1]);

          if (savedSearches.length > 0 && cursor % 2 === 0) {
            const s = savedSearches[Math.floor(cursor / 2) % savedSearches.length];
            const mods = ['shorts', 'viral shorts', 'edit shorts', 'best shorts'];
            return { q: `${s} ${mods[cursor % mods.length]}`, topicTag: 'For You' };
          }
          if (topKws.length > 0 && cursor % 3 === 1) {
            const kw = topKws[cursor % topKws.length][0];
            return { q: `${kw} shorts`, topicTag: 'For You' };
          }
          if (rankedTopics.length > 0 && cursor % 3 === 2) {
            const pickId = rankedTopics[cursor % rankedTopics.length][0];
            const tObj = SHORT_TOPICS.find((t) => t.id === pickId);
            if (tObj) return { q: tObj.queries[cursor % tObj.queries.length], topicTag: pickId };
          }
        }
        const baseQ = topicObj.queries[cursor % topicObj.queries.length];
        return {
          q: cursor >= topicObj.queries.length ? `${baseQ} viral` : baseQ,
          topicTag: useTopic
        };
      };

      const picked = pickPersonalizedQuery(queryCursorRef.current);
      queryCursorRef.current += 1;
      const queryText = typeof picked === 'string' ? picked : picked.q;
      const queryTopicTag = typeof picked === 'string' ? useTopic : picked.topicTag;

      const res = await apiFetch(`/api/nextube/search?q=${encodeURIComponent(queryText)}&mode=shorts`);
      const fresh = [];
      for (const it of (Array.isArray(res?.items) ? res.items : [])) {
        const vid = getYtVideoId(it);
        const tKey = normalizeTitleKey(it.title);
        if (!vid || persistentSeenRef.current.has(vid) || seenIdsRef.current.has(vid) || (tKey.length >= 14 && persistentSeenTitlesRef.current.has(tKey))) continue;
        seenIdsRef.current.add(vid);
        fresh.push({ ...it, _vid: vid, _topic: queryTopicTag });
      }

      // Grab a second batch automatically if fewer than 6 unseen Shorts came back
      if (fresh.length < 6 && !useSearch.trim()) {
        const picked2 = pickPersonalizedQuery(queryCursorRef.current);
        queryCursorRef.current += 1;
        const q2 = typeof picked2 === 'string' ? picked2 : picked2.q;
        const tag2 = typeof picked2 === 'string' ? useTopic : picked2.topicTag;
        try {
          const res2 = await apiFetch(`/api/nextube/search?q=${encodeURIComponent(q2)}&mode=shorts`);
          for (const it of (res2?.items || [])) {
            const vid = getYtVideoId(it);
            const tKey = normalizeTitleKey(it.title);
        if (!vid || persistentSeenRef.current.has(vid) || seenIdsRef.current.has(vid) || (tKey.length >= 14 && persistentSeenTitlesRef.current.has(tKey))) continue;
            seenIdsRef.current.add(vid);
            fresh.push({ ...it, _vid: vid, _topic: tag2 });
          }
        } catch {}
      }

      if (fresh.length === 0 && reset) {
        try {
          const disc = await apiFetch('/api/nextube/discover?topic=trending&mode=shorts');
          for (const it of (disc?.items || [])) {
            const vid = getYtVideoId(it);
            const tKey = normalizeTitleKey(it.title);
        if (!vid || persistentSeenRef.current.has(vid) || seenIdsRef.current.has(vid) || (tKey.length >= 14 && persistentSeenTitlesRef.current.has(tKey))) continue;
            seenIdsRef.current.add(vid);
            fresh.push({ ...it, _vid: vid, _topic: 'trending' });
          }
        } catch {}
      }

      // Re-rank batch by personalized "For You" score!
      if (useTopic === 'trending' && !useSearch.trim() && fresh.length > 1) {
        const prof = algoRef.current;
        fresh.sort((a, b) => scoreShort(b, prof) - scoreShort(a, prof));
      }

      setShorts((prev) => (reset ? fresh : [...prev, ...fresh]));
      if (reset && fresh.length === 0) {
        setShortsError('All caught up here! Try another topic or tap Reset Seen.');
      }
    } catch (err) {
      setShortsError(err?.message || 'Could not load YouTube Shorts right now.');
    } finally {
      setShortsLoading(false);
    }
  }, [topicId, activeSearchQuery]);

  // Initial load
  useEffect(() => {
    if (sourceTab === 'shorts' && shorts.length === 0 && !shortsLoading) {
      fetchShortsBatch({ reset: true });
    }
  }, [sourceTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track visible Short via IntersectionObserver
  useEffect(() => {
    if (sourceTab !== 'shorts' || !feedRef.current || shorts.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        let bestIdx = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            const idx = Number(entry.target.getAttribute('data-idx'));
            if (!Number.isNaN(idx)) bestIdx = idx;
          }
        }
        if (bestIdx !== null && bestRatio >= 0.55) {
          setActiveIdx(bestIdx);
        }
      },
      { root: feedRef.current, threshold: [0.35, 0.55, 0.75] }
    );
    slideRefs.current.forEach((el) => { if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [sourceTab, shorts.length]);

  // Watch-time learning + persistent seen memory + preload next 6 thumbnails
  useEffect(() => {
    // Score previous Short based on dwell time
    const prev = watchStartRef.current;
    const elapsedSec = (Date.now() - prev.ts) / 1000;
    if (prev.idx !== activeIdx && shorts[prev.idx]) {
      if (elapsedSec >= 4) applyAlgoSignal(shorts[prev.idx], 1.5);
      else if (elapsedSec < 1.8 && elapsedSec > 0.4) applyAlgoSignal(shorts[prev.idx], -0.7);
    }
    watchStartRef.current = { idx: activeIdx, ts: Date.now() };

    setIsPlaying(true);
    const cur = shorts[activeIdx];
    if (cur) {
      const curVid = cur._vid || getYtVideoId(cur);
      if (curVid) {
        let changed = false;
        if (!persistentSeenRef.current.has(curVid)) {
          persistentSeenRef.current.add(curVid);
          seenIdsRef.current.add(curVid);
          saveSeenShortsSet(persistentSeenRef.current);
          setSeenCount(persistentSeenRef.current.size);
          changed = true;
        }
        const tKey = normalizeTitleKey(cur.title);
        if (tKey.length >= 14 && !persistentSeenTitlesRef.current.has(tKey)) {
          persistentSeenTitlesRef.current.add(tKey);
          saveSeenTitlesSet(persistentSeenTitlesRef.current);
        }
        if (changed) saveLastWatchedReel(curVid, cur.title);
      }
    }
    // Preload next 6 thumbnails
    for (let offset = 1; offset <= 6; offset++) {
      const next = shorts[activeIdx + offset];
      if (!next) continue;
      const vid = next._vid || getYtVideoId(next);
      const img = new Image();
      img.decoding = 'async';
      img.src = next.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    }
  }, [activeIdx, shorts, applyAlgoSignal]);

  // Fetch more Shorts when within 4 of the end (keeps preload buffer full!)
  useEffect(() => {
    if (sourceTab === 'shorts' && shorts.length > 0 && !shortsLoading && activeIdx >= shorts.length - 4 && shorts.length < 200) {
      fetchShortsBatch({ reset: false });
    }
  }, [sourceTab, activeIdx, shorts.length, shortsLoading, fetchShortsBatch]);

  const sendYtCommand = useCallback((vid, func, args = []) => {
    const win = iframeRefs.current[vid]?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args, id: vid }), '*');
    } catch {}
  }, []);

  const sendYtListening = useCallback((vid) => {
    const win = iframeRefs.current[vid]?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'listening', id: vid }), '*');
    } catch {}
  }, []);

  // Smoothly switch playback & mute via postMessage without destroying/reloading iframes
  useEffect(() => {
    const cur = shorts[activeIdx];
    if (!cur) return;
    const curVid = cur._vid || getYtVideoId(cur);
    activeVidRef.current = curVid;
    const syncAll = () => {
      Object.entries(iframeRefs.current).forEach(([vid, el]) => {
        const win = el?.contentWindow;
        if (!win) return;
        try {
          win.postMessage(JSON.stringify({ event: 'listening', id: vid }), '*');
          if (vid === curVid) {
            win.postMessage(JSON.stringify({ event: 'command', func: muted ? 'mute' : 'unMute', args: [], id: vid }), '*');
            win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [], id: vid }), '*');
          } else {
            win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [], id: vid }), '*');
            win.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [], id: vid }), '*');
          }
        } catch {}
      });
    };
    syncAll();
    const retryTimer = setTimeout(syncAll, 260);
    return () => clearTimeout(retryTimer);
  }, [activeIdx, muted, shorts]);

  const handleTogglePlay = useCallback(() => {
    const cur = shorts[activeIdx];
    if (!cur) return;
    const vid = cur._vid || getYtVideoId(cur);
    if (isPlaying) { sendYtCommand(vid, 'pauseVideo'); setIsPlaying(false); }
    else { sendYtCommand(vid, 'playVideo'); setIsPlaying(true); }
  }, [activeIdx, shorts, isPlaying, sendYtCommand]);

  const handleRestartShort = useCallback(() => {
    const cur = shorts[activeIdx];
    if (!cur) return;
    const vid = cur._vid || getYtVideoId(cur);
    sendYtCommand(vid, 'seekTo', [0, true]);
    sendYtCommand(vid, 'playVideo');
    setIsPlaying(true);
  }, [activeIdx, shorts, sendYtCommand]);

  const scrollToIndex = useCallback((idx) => {
    const clamped = Math.max(0, Math.min(shorts.length - 1, idx));
    const el = slideRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveIdx(clamped);
    }
  }, [shorts.length]);

  // PC Keyboard shortcuts
  useEffect(() => {
    if (sourceTab !== 'shorts') return;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); scrollToIndex(activeIdx + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); scrollToIndex(activeIdx - 1); }
      else if (e.key === 'm' || e.key === 'M') { setMuted((prev) => !prev); }
      else if (e.key === ' ') { e.preventDefault(); handleTogglePlay(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sourceTab, activeIdx, scrollToIndex, handleTogglePlay]);

  const handleSaveToCollection = async (item) => {
    const vid = item._vid || getYtVideoId(item);
    if (!vid) return;
    const shortUrl = `https://www.youtube.com/shorts/${vid}`;
    const text = `🎬 ${item.title || 'YouTube Short'}\n${shortUrl}`;
    try {
      await apiFetch('/api/messages/favourites', {
        method: 'POST',
        body: JSON.stringify({
          text,
          senderLabel: currentUser?.displayName || currentUser?.username || 'Reels'
        })
      });
      setSavedColIds((prev) => {
        const next = new Set(prev);
        next.add(vid);
        return next;
      });
      applyAlgoSignal(item, 4);
      loadSavedCollections();
      showToast('Saved to Collections!');
    } catch {
      showToast('Could not save to Collections right now.');
    }
  };

  const extractSavedReelMeta = (fav) => {
    const raw = String(fav?.text || '');
    const ytMatch = raw.match(/(?:youtube\.com\/(?:shorts\/|watch\?v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    const igMatch = raw.match(/https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/[a-zA-Z0-9_-]+[^\s]*/i);
    if (!ytMatch && !igMatch) return null;
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    const title = lines.find((l) => !/^https?:\/\//i.test(l))?.replace(/^🎬\s*/, '') || (ytMatch ? 'YouTube Short' : 'Instagram Reel');
    if (ytMatch) {
      return {
        id: fav.id,
        kind: 'youtube',
        vid: ytMatch[1],
        url: `https://www.youtube.com/shorts/${ytMatch[1]}`,
        title,
        senderLabel: fav.senderLabel || 'Saved'
      };
    }
    return {
      id: fav.id,
      kind: 'instagram',
      vid: null,
      url: igMatch[0],
      title,
      senderLabel: fav.senderLabel || 'Saved'
    };
  };

  const loadSavedCollections = useCallback(async () => {
    setColLoading(true);
    try {
      const res = await apiFetch('/api/messages/favourites');
      const favs = Array.isArray(res?.favourites) ? res.favourites : [];
      const parsed = favs.map(extractSavedReelMeta).filter(Boolean);
      setColItems(parsed);
      setSavedColIds((prev) => {
        const next = new Set(prev);
        for (const p of parsed) if (p.vid) next.add(p.vid);
        return next;
      });
    } catch {
      setColItems([]);
    } finally {
      setColLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSavedCollections();
  }, [loadSavedCollections]);

  useEffect(() => {
    if (sourceTab === 'collections') loadSavedCollections();
  }, [sourceTab, loadSavedCollections]);

  const handleRemoveFromCollection = async (favId, vid) => {
    try {
      await apiFetch(`/api/messages/favourites/${favId}`, { method: 'DELETE' });
      setColItems((prev) => prev.filter((x) => x.id !== favId));
      if (vid) {
        setSavedColIds((prev) => {
          const next = new Set(prev);
          next.delete(vid);
          return next;
        });
      }
      showToast('Removed from Collections');
    } catch {
      showToast('Could not remove right now.');
    }
  };

  const handlePlaySavedShort = (saved) => {
    if (!saved?.vid) return;
    const item = {
      _vid: saved.vid,
      videoId: saved.vid,
      title: saved.title || 'YouTube Short',
      channelTitle: saved.senderLabel || 'Saved Collection',
      thumbnailUrl: `https://i.ytimg.com/vi/${saved.vid}/hqdefault.jpg`,
      _topic: 'saved'
    };
    setShorts((prev) => {
      const existingIdx = prev.findIndex((s) => (s._vid || getYtVideoId(s)) === saved.vid);
      if (existingIdx >= 0) {
        setTimeout(() => scrollToIndex(existingIdx), 50);
        return prev;
      }
      const next = [item, ...prev];
      setTimeout(() => scrollToIndex(0), 50);
      return next;
    });
    setSourceTab('shorts');
  };

  const toggleLike = (item) => {
    const vid = item._vid || getYtVideoId(item);
    if (!vid) return;
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(vid)) {
        next.delete(vid);
        setLikedReels((list) => {
          const updated = list.filter((x) => x.vid !== vid);
          saveLikedReelsList(updated);
          return updated;
        });
      } else {
        next.add(vid);
        setLikedReels((list) => {
          const entry = {
            id: `liked-${vid}`,
            kind: 'youtube',
            vid,
            url: `https://www.youtube.com/shorts/${vid}`,
            title: item.title || 'YouTube Short',
            senderLabel: 'Liked'
          };
          const updated = [entry, ...list.filter((x) => x.vid !== vid)];
          saveLikedReelsList(updated);
          return updated;
        });
        applyAlgoSignal(item, 8);
        showToast('Liked! Showing more like this & saved.');
      }
      return next;
    });
  };

  const handleShareShort = async (item) => {
    const vid = item._vid || getYtVideoId(item);
    if (!vid) return;
    applyAlgoSignal(item, 5);
    if (onShareVideo) {
      try {
        await onShareVideo({
          videoId: vid,
          title: item.title || 'YouTube Short',
          isShort: true
        });
        showToast('Sent straight to Chat!');
        return;
      } catch (err) {
        console.warn('Direct video share failed, falling back:', err);
      }
    }
    const shortUrl = `https://www.youtube.com/shorts/${vid}`;
    const text = `🎬 ${item.title || 'YouTube Short'}\n${shortUrl}`;
    if (onShareToChat) {
      const ok = await onShareToChat(text);
      showToast(ok ? 'Sent straight to Chat!' : 'Copied — paste in Chat!');
    } else {
      try { navigator.clipboard?.writeText(shortUrl); } catch {}
      showToast('Link copied for Chat!');
    }
  };

  // Saved IG logic
  const loadReels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/reels?sort=${encodeURIComponent(sortMode)}&category=${encodeURIComponent(category)}`);
      setReels(Array.isArray(res?.reels) ? res.reels : []);
    } catch { setReels([]); }
    finally { setLoading(false); }
  }, [sortMode, category]);

  useEffect(() => { if (sourceTab === 'instagram') loadReels(); }, [sourceTab, loadReels]);

  useEffect(() => {
    const sock = getSocket();
    const onUpdated = () => { if (sourceTab === 'instagram') loadReels(); };
    const onSync = (payload) => {
      if (!payload?.reel || payload.syncedBy === currentUser?.id) return;
      setSyncBanner(payload);
      setActiveIgId(payload.reel.id);
      setSourceTab('instagram');
    };
    sock?.on('reels:updated', onUpdated);
    sock?.on('reels:sync', onSync);
    return () => { sock?.off('reels:updated', onUpdated); sock?.off('reels:sync', onSync); };
  }, [loadReels, currentUser?.id, sourceTab]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = customSearch.trim();
    if (q) {
      setAlgoProfile((prev) => {
        const nextSearches = [q, ...(prev.searches || []).filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 12);
        const nextKw = { ...(prev.keywords || {}) };
        for (const kw of extractKeywords(q)) nextKw[kw] = Math.min(40, (nextKw[kw] || 0) + 6);
        const next = { ...prev, keywords: nextKw, searches: nextSearches };
        saveAlgoProfile(next);
        algoRef.current = next;
        return next;
      });
    }
    setActiveSearchQuery(q);
    setShowFilters(false);
    fetchShortsBatch({ reset: true, searchOverride: q });
  };

  const handlePickTopic = (id) => {
    if (id && id !== 'trending') {
      setAlgoProfile((prev) => {
        const next = { ...prev, topics: { ...(prev.topics || {}), [id]: Math.min(60, (prev.topics?.[id] || 0) + 3) } };
        saveAlgoProfile(next);
        algoRef.current = next;
        return next;
      });
    }
    setTopicId(id);
    setActiveSearchQuery('');
    setCustomSearch('');
    setShowFilters(false);
    fetchShortsBatch({ reset: true, searchOverride: '', topicOverride: id });
  };

  const handleAddIg = async (e) => {
    e.preventDefault();
    if (!newUrl.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/reels', {
        method: 'POST',
        body: JSON.stringify({ url: newUrl.trim(), title: newTitle.trim(), category: newCategory })
      });
      setNewUrl(''); setNewTitle(''); setShowAdd(false);
      showToast('Reel saved to your shared vault!');
      loadReels();
    } catch (err) {
      showToast(err?.message || 'Could not save that Reel link.');
    } finally { setSaving(false); }
  };

  const handleLikeIg = async (id) => { try { await apiFetch(`/api/reels/${id}/like`, { method: 'POST' }); loadReels(); } catch {} };
  const handleFavoriteIg = async (id) => { try { await apiFetch(`/api/reels/${id}/favorite`, { method: 'POST' }); loadReels(); } catch {} };
  const handleWatchIg = async (id) => { try { await apiFetch(`/api/reels/${id}/watch`, { method: 'POST' }); } catch {} };
  const handleSyncIg = async (reel) => {
    try { await apiFetch(`/api/reels/${reel.id}/sync`, { method: 'POST' }); showToast('Synced! Sent live to your partner.'); }
    catch { showToast('Could not sync right now.'); }
  };
  const handleDeleteIg = async (id) => { try { await apiFetch(`/api/reels/${id}`, { method: 'DELETE' }); showToast('Reel removed.'); loadReels(); } catch {} };

  const displayedReels = activeIgId && syncBanner
    ? [...reels.filter((r) => r.id === activeIgId), ...reels.filter((r) => r.id !== activeIgId)]
    : reels;

  // ========== TAB 1: FULL-SCREEN IG/YT REELS THEATER ==========
  if (sourceTab === 'shorts') {
    const activeTopicLabel = activeSearchQuery
      ? `"${activeSearchQuery}"`
      : (SHORT_TOPICS.find((t) => t.id === topicId)?.label || '✨ For You');

    return (
      <div className="relative flex-1 h-[100dvh] sm:h-full min-h-0 w-full flex flex-col bg-[#06060b] text-white overflow-hidden select-none pb-[env(safe-area-inset-bottom)]">
        {/* Dedicated Top Bar (2 clean rows on phone = ZERO overlap; 1 row on PC) */}
        <div className="shrink-0 z-30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-2.5 sm:px-3 pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 bg-[#0b0b12] border-b border-white/10">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  title="Back"
                  className="p-1.5 rounded-full hover:bg-white/10 text-zinc-200 shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="inline-flex rounded-full bg-white/[0.06] border border-white/10 p-0.5 shrink-0">
                <button type="button" onClick={() => setSourceTab('shorts')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow">
                  <Zap className="h-3 w-3" /> Shorts
                </button>
                <button type="button" onClick={() => setSourceTab('instagram')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-zinc-300 hover:text-white">
                  <Film className="h-3 w-3" /> IG
                </button>
                <button type="button" onClick={() => setSourceTab('collections')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-zinc-300 hover:text-white">
                  <Bookmark className="h-3 w-3" /> Saved
                </button>
              </div>
            </div>
            <button type="button" onClick={() => fetchShortsBatch({ reset: true })} title="Refresh Feed" className="sm:hidden p-1.5 rounded-full bg-white/[0.06] border border-white/15 text-white shrink-0">
              <RefreshCw className={`h-3.5 w-3.5 ${shortsLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
            <button type="button" onClick={() => setShowFilters((v) => !v)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/15 text-[11px] font-semibold text-zinc-100 hover:bg-white/15">
              <SlidersHorizontal className="h-3 w-3 text-pink-400" />
              <span className="max-w-[130px] sm:max-w-[150px] truncate">{activeTopicLabel}</span>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowYtControls((v) => !v)}
                title={showYtControls ? 'YT Settings & Quality ON (tap for Clean View)' : 'Show YT Settings & Quality gear'}
                className={`px-2 py-1 rounded-full border text-[10px] font-bold transition-colors ${
                  showYtControls
                    ? 'bg-pink-600 border-pink-400 text-white'
                    : 'bg-white/[0.06] border-white/15 text-zinc-300 hover:bg-white/15'
                }`}
              >
                CC
              </button>
              <button type="button" onClick={() => setMuted((m) => !m)} title={muted ? 'Unmute (M)' : 'Mute (M)'} className="p-1.5 rounded-full bg-white/[0.06] border border-white/15 text-white hover:bg-white/15">
                {muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4 text-emerald-300" />}
              </button>
              <button type="button" onClick={() => fetchShortsBatch({ reset: true })} title="Refresh Feed" className="hidden sm:inline-flex p-1.5 rounded-full bg-white/[0.06] border border-white/15 text-white hover:bg-white/15">
                <RefreshCw className={`h-4 w-4 ${shortsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Topics, Search & For You Taste Drawer */}
        {showFilters && (
          <div className="absolute top-[86px] sm:top-14 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[460px] z-40 rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 p-3 shadow-2xl space-y-2.5">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <input
                  type="text"
                  value={customSearch}
                  onChange={(e) => setCustomSearch(e.target.value)}
                  placeholder="Search Shorts (cricket, edits, cats…)"
                  className="w-full rounded-xl bg-white/10 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-pink-400"
                  autoFocus
                />
              </div>
              <button type="submit" className="px-3.5 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-xs font-bold">Go</button>
              <button type="button" onClick={() => setShowFilters(false)} className="p-2 rounded-xl hover:bg-white/10 text-zinc-400"><X className="h-4 w-4" /></button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {SHORT_TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handlePickTopic(t.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    topicId === t.id && !activeSearchQuery ? 'bg-pink-600 border-pink-400 text-white' : 'bg-white/5 border-white/15 text-zinc-300 hover:bg-white/15'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="pt-2 border-t border-white/10 space-y-1.5 text-[10px] text-zinc-400">
              {topLearnedTopics.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span>For You boost: <strong className="text-pink-300">{topLearnedTopics.join(' · ')}</strong></span>
                  <button
                    type="button"
                    onClick={() => {
                      const empty = { topics: {}, keywords: {}, channels: {} };
                      setAlgoProfile(empty);
                      saveAlgoProfile(empty);
                      showToast('For You taste reset!');
                    }}
                    className="text-amber-300 hover:text-amber-200 font-semibold shrink-0"
                  >
                    Reset Taste
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span>{seenCount} watched Short(s) hidden (saved in memory)</span>
                <button
                  type="button"
                  onClick={() => {
                    persistentSeenRef.current = new Set();
                    seenIdsRef.current = new Set();
                    persistentSeenTitlesRef.current = new Set();
                    saveSeenShortsSet(persistentSeenRef.current);
                    saveSeenTitlesSet(persistentSeenTitlesRef.current);
                    setSeenCount(0);
                    setShowFilters(false);
                    showToast('Watched history cleared!');
                    fetchShortsBatch({ reset: true });
                  }}
                  className="text-pink-400 hover:text-pink-300 font-semibold"
                >
                  Reset Seen
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 rounded-full bg-zinc-950/95 border border-white/20 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
            {toast}
          </div>
        )}

        {/* Desktop Up / Down Arrows (far right) */}
        {shorts.length > 0 && (
          <div className="hidden md:flex flex-col gap-3 absolute right-5 top-1/2 -translate-y-1/2 z-30">
            <button type="button" onClick={() => scrollToIndex(activeIdx - 1)} disabled={activeIdx <= 0} title="Previous Short (↑)" className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center disabled:opacity-25">
              <ChevronUp className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => scrollToIndex(activeIdx + 1)} disabled={activeIdx >= shorts.length - 1 && !shortsLoading} title="Next Short (↓)" className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center disabled:opacity-25">
              <ChevronDown className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Snap-Scroll Feed (takes full remaining height below header) */}
        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <div ref={feedRef} className="h-full w-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar" style={{ scrollbarWidth: 'none' }}>
          {shorts.length === 0 && shortsLoading && (
            <div className="h-full w-full flex flex-col items-center justify-center gap-3 text-zinc-300">
              <div className="h-10 w-10 rounded-full border-2 border-pink-500 border-t-transparent animate-spin" />
              <p className="text-xs font-medium">Loading your personalized Shorts…</p>
            </div>
          )}

          {shorts.length === 0 && !shortsLoading && shortsError && (
            <div className="h-full w-full flex flex-col items-center justify-center gap-3 px-6 text-center">
              <Film className="h-10 w-10 text-rose-400/70" />
              <p className="text-sm font-semibold">{shortsError}</p>
              <button type="button" onClick={() => fetchShortsBatch({ reset: true })} className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-xs font-bold">
                Try Again
              </button>
            </div>
          )}

          {shorts.map((item, idx) => {
            const vid = item._vid || getYtVideoId(item);
            const isActive = idx === activeIdx;
            const shouldPreload = idx >= Math.max(0, activeIdx - keepBehind) && idx <= activeIdx + preloadAhead;
            const isLiked = likedIds.has(vid);
            // Static embedSrc so switching reels or muting/unmuting NEVER destroys or reloads the iframe!
            const ytOrigin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';
            const embedSrc = `https://www.youtube.com/embed/${vid}?autoplay=0&mute=1&loop=1&playlist=${vid}&playsinline=1&rel=0&modestbranding=1&fs=0&iv_load_policy=3&disablekb=1&controls=${showYtControls ? 1 : 0}&enablejsapi=1${ytOrigin ? `&origin=${ytOrigin}` : ''}`;

            return (
              <div
                key={`${vid}-${idx}`}
                data-idx={idx}
                ref={(el) => { slideRefs.current[idx] = el; }}
                className="h-full w-full snap-start snap-always flex items-center justify-center p-0"
              >
                <div className="relative h-full w-full sm:w-auto sm:h-[calc(100dvh-48px)] flex items-end justify-center sm:gap-5">
                  {/* 9:16 Video Frame — ZERO overlapping title text on PC! */}
                  <div className="relative h-full w-full sm:w-auto sm:h-full sm:aspect-[9/16] bg-black sm:rounded-none sm:rounded-r-xl overflow-hidden sm:shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
                    {shouldPreload ? (
                      <>
                        <iframe
                          ref={(el) => {
                            if (el) iframeRefs.current[vid] = el;
                            else {
                              delete iframeRefs.current[vid];
                              warmedRef.current.delete(vid);
                            }
                          }}
                          key={`${vid}-${showYtControls ? 1 : 0}`}
                          src={embedSrc}
                          title={item.title || 'YouTube Short'}
                          className="absolute inset-0 w-full h-full border-0"
                          loading="eager"
                          onLoad={() => {
                            sendYtListening(vid);
                            if (isActive) {
                              sendYtCommand(vid, muted ? 'mute' : 'unMute');
                              sendYtCommand(vid, 'playVideo');
                              setTimeout(() => {
                                if (activeVidRef.current === vid) {
                                  sendYtCommand(vid, muted ? 'mute' : 'unMute');
                                  sendYtCommand(vid, 'playVideo');
                                }
                              }, 350);
                              warmedRef.current.add(vid);
                            } else if (!warmedRef.current.has(vid)) {
                              // Handshake + retry so YouTube's player actually receives the muted pre-buffer command after booting
                              warmedRef.current.add(vid);
                              setTimeout(() => {
                                if (activeVidRef.current !== vid) {
                                  sendYtListening(vid);
                                  sendYtCommand(vid, 'mute');
                                  sendYtCommand(vid, 'playVideo');
                                }
                              }, 350);
                              setTimeout(() => {
                                if (activeVidRef.current !== vid) {
                                  sendYtCommand(vid, 'mute');
                                  sendYtCommand(vid, 'playVideo');
                                }
                              }, 950);
                              setTimeout(() => {
                                if (activeVidRef.current !== vid) {
                                  sendYtCommand(vid, 'pauseVideo');
                                  sendYtCommand(vid, 'seekTo', [0, true]);
                                }
                              }, 2100);
                            }
                          }}
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          allowFullScreen
                        />
                        {!isActive && (
                          <div className="pointer-events-none absolute inset-0 bg-black">
                            <img
                              src={item.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`}
                              alt=""
                              className="w-full h-full object-cover opacity-90"
                              loading="eager"
                              decoding="async"
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <button type="button" onClick={() => scrollToIndex(idx)} className="absolute inset-0 w-full h-full group">
                        <img
                          src={item.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`}
                          alt={item.title || 'YouTube Short'}
                          className="w-full h-full object-cover opacity-80 group-hover:opacity-100"
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                          <span className="h-14 w-14 rounded-full bg-black/60 border border-white/25 flex items-center justify-center">
                            <Play className="h-6 w-6 text-white fill-white ml-0.5" />
                          </span>
                        </div>
                      </button>
                    )}

                    {/* MOBILE ONLY: clean IG/YT right-edge action rail + short caption safely above YT controls */}
                    <div className="sm:hidden pointer-events-none absolute inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] px-3.5 pr-16">
                      <p className="text-[12px] font-semibold text-white line-clamp-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                        {item.title || 'YouTube Short'}
                      </p>
                      <p className="text-[10px] text-zinc-200/90 truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                        {item.channelTitle || 'YouTube Shorts'}
                      </p>
                    </div>
                    <div className="sm:hidden absolute right-2.5 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-3">
                      <button type="button" onClick={() => toggleLike(item)} className="flex flex-col items-center gap-0.5">
                        <span className="h-11 w-11 rounded-full bg-black/45 border border-white/15 flex items-center justify-center">
                          <Heart className={`h-5 w-5 ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'}`} />
                        </span>
                        <span className="text-[10px] font-semibold drop-shadow">{isLiked ? 'Liked' : 'Like'}</span>
                      </button>
                      <button type="button" onClick={() => handleShareShort(item)} className="flex flex-col items-center gap-0.5">
                        <span className="h-11 w-11 rounded-full bg-black/45 border border-white/15 flex items-center justify-center">
                          <Share2 className="h-5 w-5 text-white" />
                        </span>
                        <span className="text-[10px] font-semibold drop-shadow">Share</span>
                      </button>
                      <button type="button" onClick={() => handleSaveToCollection(item)} className="flex flex-col items-center gap-0.5">
                        <span className="h-11 w-11 rounded-full bg-black/45 border border-white/15 flex items-center justify-center">
                          <Bookmark className={`h-5 w-5 ${savedColIds.has(vid) ? 'text-amber-400 fill-amber-400' : 'text-white'}`} />
                        </span>
                        <span className="text-[10px] font-semibold drop-shadow">{savedColIds.has(vid) ? 'Saved' : 'Save'}</span>
                      </button>
                      <a href={`https://www.youtube.com/shorts/${vid}`} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-0.5">
                        <span className="h-11 w-11 rounded-full bg-black/45 border border-white/15 flex items-center justify-center">
                          <ExternalLink className="h-4 w-4 text-white" />
                        </span>
                        <span className="text-[10px] font-semibold drop-shadow">YT</span>
                      </a>
                    </div>
                  </div>

                  {/* DESKTOP SIDE PANEL: Action Rail + Clean Info Card (ZERO text overlapping the video!) */}
                  <div className="hidden sm:flex flex-col justify-end gap-4 h-full pb-2 w-56 lg:w-64 shrink-0">
                    {/* Action buttons row/column matching IG & YT */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button type="button" onClick={() => toggleLike(item)} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title="Like (trains For You)">
                        <Heart className={`h-5 w-5 ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'}`} />
                      </button>
                      <button type="button" onClick={handleTogglePlay} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
                        {isPlaying ? <Pause className="h-5 w-5 text-white" /> : <Play className="h-5 w-5 text-white fill-white ml-0.5" />}
                      </button>
                      <button type="button" onClick={handleRestartShort} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title="Restart Short">
                        <RotateCcw className="h-4 w-4 text-white" />
                      </button>
                      <button type="button" onClick={() => handleShareShort(item)} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title="Share to Chat">
                        <Share2 className="h-5 w-5 text-white" />
                      </button>
                      <button type="button" onClick={() => handleSaveToCollection(item)} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title="Save to Collections">
                        <Bookmark className={`h-5 w-5 ${savedColIds.has(vid) ? 'text-amber-400 fill-amber-400' : 'text-white'}`} />
                      </button>
                      <button type="button" onClick={() => setMuted((m) => !m)} className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title={muted ? 'Unmute (M)' : 'Mute (M)'}>
                        {muted ? <VolumeX className="h-5 w-5 text-rose-300" /> : <Volume2 className="h-5 w-5 text-emerald-300" />}
                      </button>
                      <a href={`https://www.youtube.com/shorts/${vid}`} target="_blank" rel="noopener noreferrer" className="h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-transform hover:scale-105" title="Open on YouTube">
                        <ExternalLink className="h-4 w-4 text-white" />
                      </a>
                    </div>

                    {/* Clean Side Title & Metadata Card (never touches the video!) */}
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2 backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-pink-300">
                        <span>{item._topic && item._topic !== 'trending' ? item._topic : 'For You'}</span>
                        <span className="text-zinc-400">#{idx + 1}</span>
                      </div>
                      <h2 className="text-sm font-semibold leading-snug text-white line-clamp-4">
                        {item.title || 'YouTube Short'}
                      </h2>
                      <p className="text-xs text-zinc-400 truncate">
                        {item.channelTitle || 'YouTube Shorts'}
                      </p>
                      <div className="pt-1 border-t border-white/10 text-[10px] text-zinc-500">
                        ↑/↓ swipe · Space play · M mute
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {shortsLoading && shorts.length > 0 && (
            <div className="h-24 w-full flex items-center justify-center gap-2 text-xs text-zinc-400">
              <RefreshCw className="h-4 w-4 animate-spin text-pink-400" /> Loading more personalized Shorts…
            </div>
          )}
        </div>
        </div>
      </div>
    );
  }

  // ========== TAB 3: COLLECTIONS (SAVED REELS INSIDE REELS) ==========
  if (sourceTab === 'collections') {
    return (
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto px-3 sm:px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button type="button" onClick={onBack} title="Back" className="p-2 rounded-xl hover:bg-white/10 shrink-0">
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 flex items-center justify-center shadow-lg shrink-0">
              <Bookmark className="h-5 w-5 text-white fill-white/80" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold truncate">Saved Reels Collection</h1>
              <p className="text-xs nx-text-muted truncate">{colItems.length} saved reel{colItems.length === 1 ? '' : 's'} synced with Collections</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-2xl border border-[var(--nx-border)] nx-subtle p-1 gap-1">
              <button type="button" onClick={() => setSourceTab('shorts')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold nx-text-muted hover:text-[var(--nx-text)]">
                <Zap className="h-3.5 w-3.5" /> Shorts
              </button>
              <button type="button" onClick={() => setSourceTab('instagram')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold nx-text-muted hover:text-[var(--nx-text)]">
                <Film className="h-3.5 w-3.5" /> IG
              </button>
              <button type="button" onClick={() => setSourceTab('collections')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold nx-accent-bg">
                <Bookmark className="h-3.5 w-3.5" /> Saved
              </button>
            </div>
            <button type="button" onClick={loadSavedCollections} title="Refresh Saved" className="p-2 rounded-xl border border-[var(--nx-border)] nx-subtle">
              <RefreshCw className={`h-4 w-4 ${colLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {toast && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-zinc-950/95 border border-white/20 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
            {toast}
          </div>
        )}

        {colLoading ? (
          <div className="text-center py-12 text-xs nx-text-muted">Loading your saved reels…</div>
        ) : (() => {
          const seenVids = new Set(colItems.map((x) => x.vid).filter(Boolean));
          const mergedSaved = [
            ...colItems,
            ...likedReels.filter((lr) => lr.vid && !seenVids.has(lr.vid))
          ];
          if (mergedSaved.length === 0) {
            return (
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-8 text-center space-y-2">
                <Bookmark className="h-9 w-9 mx-auto text-amber-400/60" />
                <p className="text-sm font-semibold">No saved or liked reels yet</p>
                <p className="text-xs nx-text-muted">Tap <strong>Like</strong> or <strong>Bookmark</strong> while watching any Short and it will appear right here in your grid.</p>
              </div>
            );
          }
          return (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-1.5 sm:gap-2.5 pb-24">
              {mergedSaved.map((saved) => {
                const isLikedOnly = String(saved.id || '').startsWith('liked-');
                return (
                  <div
                    key={saved.id}
                    className="group relative aspect-[9/16] rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-950 border border-white/10 shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() => saved.vid ? handlePlaySavedShort(saved) : window.open(saved.url, '_blank', 'noopener,noreferrer')}
                      className="absolute inset-0 w-full h-full text-left"
                    >
                      {saved.vid ? (
                        <img
                          src={`https://i.ytimg.com/vi/${saved.vid}/hqdefault.jpg`}
                          alt={saved.title}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-rose-600/30 to-violet-700/30 p-2 text-center">
                          <Film className="h-6 w-6 text-pink-300" />
                          <span className="mt-1 text-[10px] font-semibold text-pink-200">IG Reel</span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="h-9 w-9 rounded-full bg-black/55 border border-white/25 flex items-center justify-center text-white opacity-90 group-hover:scale-110 transition-transform">
                          <Play className="h-4 w-4 fill-white ml-0.5" />
                        </span>
                      </div>
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/65 text-[9px] font-bold text-white flex items-center gap-0.5">
                        {isLikedOnly ? <Heart className="h-2.5 w-2.5 text-rose-400 fill-rose-400" /> : <Bookmark className="h-2.5 w-2.5 text-amber-400 fill-amber-400" />}
                      </span>
                      <div className="absolute inset-x-0 bottom-0 p-1.5 sm:p-2">
                        <p className="text-[10px] sm:text-[11px] font-semibold text-white line-clamp-2 leading-tight drop-shadow">
                          {saved.title}
                        </p>
                      </div>
                    </button>
                    <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (saved.vid) handleShareShort({ _vid: saved.vid, title: saved.title });
                          else onShareToChat?.(`🎬 ${saved.title}\n${saved.url}`);
                        }}
                        className="p-1 rounded-full bg-black/70 border border-white/15 text-indigo-300 hover:bg-indigo-500/40"
                        title="Share Reel"
                      >
                        <Share2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isLikedOnly) {
                            setLikedIds((prev) => { const n = new Set(prev); n.delete(saved.vid); return n; });
                            setLikedReels((list) => { const u = list.filter((x) => x.vid !== saved.vid); saveLikedReelsList(u); return u; });
                          } else {
                            handleRemoveFromCollection(saved.id, saved.vid);
                          }
                        }}
                        className="p-1 rounded-full bg-black/70 border border-white/15 text-rose-300 hover:bg-rose-500/40"
                        title="Remove"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    );
  }

    // ========== TAB 2: SAVED INSTAGRAM REELS VAULT ==========
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto px-3 sm:px-6 py-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button type="button" onClick={onBack} title="Back" className="p-2 rounded-xl hover:bg-white/10 shrink-0">
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-rose-500 via-pink-500 to-violet-600 flex items-center justify-center shadow-lg shrink-0">
            <Film className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold truncate">Saved Instagram Reels</h1>
            <p className="text-xs nx-text-muted truncate">Shared vault · Live Sync with partner · Share to Chat</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-2xl border border-[var(--nx-border)] nx-subtle p-1 gap-1">
            <button type="button" onClick={() => setSourceTab('shorts')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold nx-text-muted hover:text-[var(--nx-text)]">
              <Zap className="h-3.5 w-3.5" /> Shorts
            </button>
            <button type="button" onClick={() => setSourceTab('instagram')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold nx-accent-bg">
              <Film className="h-3.5 w-3.5" /> IG
            </button>
            <button type="button" onClick={() => setSourceTab('collections')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold nx-text-muted hover:text-[var(--nx-text)]">
              <Bookmark className="h-3.5 w-3.5" /> Saved
            </button>
          </div>
          <button type="button" onClick={() => setShowAdd((v) => !v)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl nx-accent-bg text-xs font-bold">
            <Plus className="h-4 w-4" /> Add Reel
          </button>
        </div>
      </div>

      {syncBanner && (
        <div className="rounded-2xl border border-pink-500/40 bg-pink-500/15 px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-2 font-semibold">
            <Radio className="h-4 w-4 text-pink-400 animate-pulse" />
            {syncBanner.syncedByName} synced a Reel with you!
          </span>
          <button type="button" onClick={() => { setSyncBanner(null); setActiveIgId(null); }} className="p-1 rounded-lg hover:bg-white/10"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-zinc-950/95 border border-white/20 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
          {toast}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddIg} className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-3">
          <input type="url" required value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="Paste Instagram Reel URL (https://www.instagram.com/reel/...)" className="w-full rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]" />
          <div className="flex flex-wrap gap-2">
            <input type="text" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Short title or note (optional)" className="flex-1 min-w-[160px] rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none" />
            <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none">
              {ADD_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50">{saving ? 'Saving…' : 'Save Reel'}</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {IG_CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-colors ${category === c.id ? 'nx-accent-bg border-transparent' : 'border-[var(--nx-border)] nx-subtle nx-text-muted'}`}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-xl border border-[var(--nx-border)] nx-subtle p-0.5 text-[11px]">
          {[{ id: 'smart', label: 'For You', icon: Sparkles }, { id: 'recent', label: 'New', icon: Clock }, { id: 'popular', label: 'Top', icon: Flame }].map((s) => (
            <button key={s.id} type="button" onClick={() => setSortMode(s.id)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${sortMode === s.id ? 'nx-accent-bg' : 'nx-text-muted'}`}>
              <s.icon className="h-3 w-3" /> {s.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs nx-text-muted">Loading saved Reels…</div>
      ) : displayedReels.length === 0 ? (
        <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-8 text-center space-y-2">
          <Film className="h-9 w-9 mx-auto text-pink-400/60" />
          <p className="text-sm font-semibold">No saved Instagram Reels yet</p>
          <p className="text-xs nx-text-muted">Click <strong>Add Reel</strong> above to paste a public Instagram Reel link.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-20">
          {displayedReels.map((reel) => (
            <div key={reel.id} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3 space-y-2.5 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{reel.title || 'Instagram Reel'}</p>
                  <p className="text-[11px] nx-text-muted truncate">{reel.category} · by {reel.addedByName || 'Nexus'}</p>
                </div>
                <button type="button" onClick={() => handleFavoriteIg(reel.id)} className="p-1.5 rounded-lg hover:bg-white/10">
                  <Star className={`h-4 w-4 ${reel.isFavorite ? 'text-amber-400 fill-amber-400' : 'nx-text-muted'}`} />
                </button>
              </div>
              <InstagramEmbedFrame url={reel.url} onInteract={() => handleWatchIg(reel.id)} />
              <div className="flex items-center justify-between gap-1 pt-1">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleLikeIg(reel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl nx-subtle text-xs font-semibold">
                    <Heart className="h-3.5 w-3.5 text-rose-400" /> {reel.likesCount || 0}
                  </button>
                  <span className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] nx-text-muted">
                    <Eye className="h-3.5 w-3.5" /> {reel.watchedCount || 0}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleSyncIg(reel)} className="p-1.5 rounded-xl nx-subtle hover:bg-pink-500/20" title="Live Sync"><Radio className="h-3.5 w-3.5 text-pink-400" /></button>
                  <button type="button" onClick={() => onShareToChat?.(`🎬 Reel: ${reel.title || 'Check this out'}\n${reel.url}`)} className="p-1.5 rounded-xl nx-subtle hover:bg-indigo-500/20" title="Share to Chat"><Share2 className="h-3.5 w-3.5 text-indigo-400" /></button>
                  <button type="button" onClick={() => handleDeleteIg(reel.id)} className="p-1.5 rounded-xl nx-subtle hover:bg-rose-500/20" title="Delete"><Trash2 className="h-3.5 w-3.5 text-rose-400" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
