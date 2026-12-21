import { useEffect, useRef, useState } from 'react';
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
  Loader2,
  Home,
  Disc,
  Mic2,
  ArrowLeft,
  MoreVertical,
  SmilePlus,
  Send,
  Check
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { addToLocalQueue } from '../utils/musicQueue.js';
import { QUICK_REACT_EMOJIS, triggerEmojiBurst } from '../utils/emojiBurst.js';
import { recordActivity, getActiveUserId, getSyncStatusSummary, runSyncCycle } from '../utils/syncEngine.js';
import { getEssentialCache, setEssentialCache, getLocalModel } from '../utils/nexusLocalDb.js';
import { rankItemsWithProfile } from '../utils/recommender.js';
import { searchOfflineYouTube } from '../utils/offlineProvider.js';
import { getServerStatus } from '../utils/serverHealth.js';
import { loadDisguiseSettings } from '../utils/disguise.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from '../utils/e2ee.js';

const DISCOVERY_MOODS = [
  { label: 'Trending Hits', query: 'top trending songs 2026', grad: 'from-rose-500/35 to-amber-500/20' },
  { label: 'Romantic Vibes', query: 'hindi romantic lofi songs', grad: 'from-pink-500/35 to-fuchsia-500/20' },
  { label: 'Late Night Chill', query: 'late night chill lofi beats', grad: 'from-indigo-500/35 to-cyan-500/20' },
  { label: 'Bollywood Mix', query: 'latest bollywood hit songs', grad: 'from-orange-500/35 to-rose-500/20' },
  { label: 'Pop Anthems', query: 'english pop hits playlist', grad: 'from-emerald-500/35 to-teal-500/20' },
  { label: 'Workout Energy', query: 'gym workout phonk hype music', grad: 'from-amber-500/35 to-red-500/20' }
];

function toPlayableTrack(item) {
  return {
    id: `nextune:${item.videoId}`,
    provider: 'nextune',
    sourceType: 'youtube',
    youtubeVideoId: item.videoId,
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
  disguisedMode = false,
  currentUser = null,
  currentTrack = null,
  isPlaying = false,
  onPlayTrack,
  onTogglePlay,
  listenTogether = false,
  onToggleListenTogether = null,
  onSyncPlayTrack = null
}) {
  const [section, setSection] = useState('home'); // 'home' | 'search' | 'artists' | 'albums' | 'liked' | 'playlists' | 'history'
  const [searchFilter, setSearchFilter] = useState('all'); // 'all' | 'songs' | 'artists' | 'albums'
  const [query, setQuery] = useState('');
  const [sendingSecret, setSendingSecret] = useState(false);
  const [secretSentNotice, setSecretSentNotice] = useState(false);
  const [secretMsgs, setSecretMsgs] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState([]);
  const [artistResults, setArtistResults] = useState([]);
  const [albumResults, setAlbumResults] = useState([]);

  const [selectedArtist, setSelectedArtist] = useState(null);
  const [artistTracks, setArtistTracks] = useState([]);
  const [loadingArtist, setLoadingArtist] = useState(false);

  const [selectedAlbum, setSelectedAlbum] = useState(null);
  const [albumTracks, setAlbumTracks] = useState([]);
  const [loadingAlbum, setLoadingAlbum] = useState(false);

  const [liked, setLiked] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [creatingPl, setCreatingPl] = useState(false);
  const [activePlaylistId, setActivePlaylistId] = useState(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState(null);
  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [reactPickerKey, setReactPickerKey] = useState(null);
  const [notice, setNotice] = useState('');
  const [localRecs, setLocalRecs] = useState([]);
  const [syncBadge, setSyncBadge] = useState(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (!openMenuKey && !reactPickerKey) return undefined;
    const closeMenu = () => { setOpenMenuKey(null); setReactPickerKey(null); };
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuKey, reactPickerKey]);

  useEffect(() => {
    if (section === 'search') {
      const t = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [section]);

  useEffect(() => {
    const refreshBadge = () => {
      getSyncStatusSummary().then((s) => setSyncBadge(s)).catch(() => {});
    };
    refreshBadge();
    window.addEventListener('nexus:sync-updated', refreshBadge);
    return () => window.removeEventListener('nexus:sync-updated', refreshBadge);
  }, []);

  const loadLocalRecs = async (snapshot = null) => {
    const uid = getActiveUserId();
    if (!uid) return;
    try {
      const model = await getLocalModel(uid);
      const poolItems = [
        ...(model?.nextuneRecs || []),
        ...(snapshot?.liked || liked),
        ...(snapshot?.history || history)
      ];
      const deduped = Array.from(
        new Map(poolItems.filter((x) => x?.videoId).map((x) => [x.videoId, x])).values()
      );
      if (deduped.length > 0) {
        setLocalRecs(rankItemsWithProfile(deduped, model?.profile).slice(0, 12));
      }
    } catch {
      // Ignore
    }
  };

  const loadLibrary = async () => {
    setLoadingLibrary(true);
    try {
      const data = await apiFetch('/api/nextune/library');
      const lib = {
        liked: data.liked || [],
        playlists: data.playlists || [],
        history: data.history || []
      };
      setLiked(lib.liked);
      setPlaylists(lib.playlists);
      setHistory(lib.history);
      setEssentialCache('nextune:library', lib).catch(() => {});
      loadLocalRecs(lib);
    } catch {
      const cached = await getEssentialCache('nextune:library').catch(() => null);
      if (cached) {
        setLiked(cached.liked || []);
        setPlaylists(cached.playlists || []);
        setHistory(cached.history || []);
        loadLocalRecs(cached);
      } else {
        loadLocalRecs();
      }
    } finally {
      setLoadingLibrary(false);
    }
  };

  useEffect(() => {
    loadLibrary();
  }, []);

  const runSearch = async (qText, typeOverride = searchFilter) => {
    const clean = String(qText || '').trim();
    if (!clean) return;
    setSection('search');
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearching(true);
    setSearchError('');
    const uid = getActiveUserId();
    if (uid) {
      recordActivity(uid, {
        provider: 'youtube_music',
        module: 'nextune',
        contentId: clean,
        activityType: 'search',
        title: clean
      }).catch(() => {});
    }
    try {
      if (!getServerStatus().online) throw new Error('offline');
      const data = await apiFetch(
        `/api/nextune/search?q=${encodeURIComponent(clean)}&type=${encodeURIComponent(typeOverride)}`
      );
      setResults(data.items || []);
      setArtistResults(data.artists || []);
      setAlbumResults(data.albums || []);
      if (!data.items?.length && !data.artists?.length && !data.albums?.length) {
        setSearchError('No results found. Try another song, artist, or album.');
      }
    } catch (err) {
      const directItems = await searchOfflineYouTube(clean, { isMusic: true }).catch(() => []);
      if (directItems.length > 0) {
        const model = uid ? await getLocalModel(uid).catch(() => null) : null;
        setResults(model?.profile ? rankItemsWithProfile(directItems, model.profile) : directItems);
        setArtistResults([]);
        setAlbumResults([]);
        return;
      }
      const qLow = clean.toLowerCase();
      const localPool = Array.from(
        new Map([...liked, ...history, ...localRecs].filter((x) => x?.videoId).map((x) => [x.videoId, x])).values()
      ).filter(
        (x) =>
          String(x.title || '').toLowerCase().includes(qLow) ||
          String(x.artist || '').toLowerCase().includes(qLow)
      );
      if (localPool.length > 0) {
        const model = uid ? await getLocalModel(uid).catch(() => null) : null;
        setResults(rankItemsWithProfile(localPool, model?.profile));
        setArtistResults([]);
        setAlbumResults([]);
      } else {
        setSearchError(err.message || 'Search failed (offline).');
      }
    } finally {
      setSearching(false);
    }
  };


  const secretChatPin = disguisedMode ? loadDisguiseSettings(currentUser?.id).secretChatPin : '';
  const trimmedQueryStart = query.trimStart();
  const isSecretMsgActive = Boolean(disguisedMode && secretChatPin && trimmedQueryStart.startsWith(secretChatPin));
  const secretMsgText = isSecretMsgActive ? trimmedQueryStart.slice(secretChatPin.length).trimStart() : '';

  useEffect(() => {
    if (!isSecretMsgActive || !currentUser?.id) {
      setSecretMsgs([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const [res, e2ee] = await Promise.all([
          apiFetch('/api/messages?limit=6'),
          loadE2eeState(currentUser.id).catch(() => ({ enabled: false, key: null }))
        ]);
        if (!active) return;
        const raw = res?.messages || [];
        const decoded = await Promise.all(
          raw.slice(-5).map(async (m) => {
            let text = m.body || '';
            if (isEncryptedPayload(text)) {
              try {
                const dec = await decryptText(text, e2ee?.key || null);
                text = typeof dec === 'string' ? dec : (dec?.text || '[Encrypted message]');
              } catch {
                text = '[Encrypted message]';
              }
            }
            return { id: m.id, senderId: m.senderId, text, createdAt: m.createdAt };
          })
        );
        if (active) setSecretMsgs(decoded);
      } catch {}
    })();
    return () => { active = false; };
  }, [isSecretMsgActive, currentUser?.id]);

  const handleSendSecretMessage = async () => {
    const cleanText = secretMsgText.trim();
    if (!cleanText || sendingSecret) return;
    setSendingSecret(true);
    try {
      let bodyToSend = cleanText;
      if (currentUser?.id) {
        try {
          const e2ee = await loadE2eeState(currentUser.id);
          if (e2ee?.enabled && e2ee?.key) {
            bodyToSend = await encryptText(cleanText, e2ee.key);
          }
        } catch {}
      }
      const clientMessageId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ body: bodyToSend, clientMessageId })
      });
      setQuery('');
      setSecretMsgs([]);
      setSecretSentNotice(true);
      setTimeout(() => setSecretSentNotice(false), 1800);
    } catch {
      // Fail silently in disguised mode
    } finally {
      setSendingSecret(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (isSecretMsgActive) {
      handleSendSecretMessage();
      return;
    }
    runSearch(query, searchFilter);
  };

  const openArtistDetail = async (artistObj) => {
    setSelectedArtist(artistObj);
    setSection('artists');
    setLoadingArtist(true);
    try {
      const data = await apiFetch(
        `/api/nextune/search?q=${encodeURIComponent(artistObj.name)}&type=songs`
      );
      setArtistTracks(data.items || []);
    } catch {
      setArtistTracks([]);
    } finally {
      setLoadingArtist(false);
    }
  };

  const openAlbumDetail = async (albumObj) => {
    setSelectedAlbum(albumObj);
    setSection('albums');
    setLoadingAlbum(true);
    try {
      const data = await apiFetch(
        `/api/nextune/album-tracks?listId=${encodeURIComponent(albumObj.listId)}`
      );
      setAlbumTracks(data.items || []);
    } catch {
      setAlbumTracks([]);
    } finally {
      setLoadingAlbum(false);
    }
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
    const uid = getActiveUserId();
    if (uid && item?.videoId) {
      recordActivity(uid, {
        provider: 'youtube_music',
        module: 'nextune',
        contentId: item.videoId,
        activityType: 'play',
        artist: item.artist,
        title: item.title,
        metadata: { thumbnailUrl: item.thumbnailUrl, durationText: item.durationText }
      })
        .then(() => loadLocalRecs())
        .catch(() => {});
    }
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
        setHistory((prev) =>
          [{ ...item, id: `local-${Date.now()}` }, ...prev.filter((h) => h.videoId !== item.videoId)].slice(
            0,
            40
          )
        );
      })
      .catch(() => {});
  };

  const likedIds = new Set(liked.map((t) => t.videoId));

  const toggleLike = async (item) => {
    const isLiked = likedIds.has(item.videoId);
    const uid = getActiveUserId();
    if (uid && item?.videoId) {
      recordActivity(uid, {
        provider: 'youtube_music',
        module: 'nextune',
        contentId: item.videoId,
        activityType: isLiked ? 'unlike' : 'like',
        artist: item.artist,
        title: item.title
      }).catch(() => {});
    }
    const nextLikedList = isLiked
      ? liked.filter((t) => t.videoId !== item.videoId)
      : [item, ...liked.filter((t) => t.videoId !== item.videoId)];
    setLiked(nextLikedList);
    setEssentialCache('nextune:library', { liked: nextLikedList, playlists, history }).catch(() => {});
    try {
      if (isLiked) {
        await apiFetch(`/api/nextune/liked/${encodeURIComponent(item.videoId)}`, { method: 'DELETE' });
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
      }
    } catch {
      // Offline: already persisted locally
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
    const uid = getActiveUserId();
    if (uid && item?.videoId) {
      recordActivity(uid, {
        provider: 'youtube_music',
        module: 'nextune',
        contentId: item.videoId,
        activityType: 'playlist_add',
        artist: item.artist,
        title: item.title
      }).catch(() => {});
    }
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
    const rowKey = `${item.videoId}-${item.id || ''}`;
    const active = currentTrack?.id === `nextune:${item.videoId}`;
    const isLiked = likedIds.has(item.videoId);
    const menuOpen = openMenuKey === rowKey;
    return (
      <div
        key={rowKey}
        onClick={() => handlePlayItem(item, list)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePlayItem(item, list);
          }
        }}
        className={`group relative flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl transition-colors cursor-pointer min-h-[56px] sm:min-h-[64px] ${
          active
            ? 'bg-emerald-500/15 border border-emerald-500/35'
            : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="h-11 w-11 sm:h-14 sm:w-14 rounded-xl shrink-0 overflow-hidden relative bg-zinc-800/60 shadow-sm">
            <img
              src={item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
              alt=""
              loading="lazy"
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
                <Play className="h-5 w-5 text-white ml-0.5 fill-current" />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className={`text-[13px] sm:text-[15px] font-semibold truncate flex items-center gap-1.5 ${active ? 'text-emerald-400' : ''}`}>
              <span className="truncate">{item.title}</span>
              {active && listenTogether && (
                <Radio className="h-3.5 w-3.5 text-rose-400 shrink-0 animate-pulse" />
              )}
            </div>
            <div className="text-[11px] sm:text-[13px] nx-text-muted truncate mt-0.5">
              {item.artist}
              {item.durationText ? ` • ${item.durationText}` : ''}
            </div>
          </div>
        </div>

        <div className="relative flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => toggleLike(item)}
            title={isLiked ? 'Remove from Liked' : 'Like song'}
            aria-label={isLiked ? 'Remove from Liked' : 'Like song'}
            className={`h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center transition-colors ${
              isLiked ? 'text-rose-500 bg-rose-500/10' : 'nx-text-muted hover:text-rose-400 hover:bg-white/5'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setOpenMenuKey(null);
              setReactPickerKey((cur) => (cur === rowKey ? null : rowKey));
            }}
            title="React with emoji burst"
            aria-label="React with emoji burst"
            className={`h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center transition-colors ${
              reactPickerKey === rowKey
                ? 'nx-accent-bg'
                : 'nx-text-muted hover:text-rose-400 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <SmilePlus className="h-4 w-4" />
          </button>

          {reactPickerKey === rowKey && (
            <div className="absolute right-10 top-11 z-40 flex items-center gap-1 rounded-full border border-[var(--nx-border)] nx-card shadow-2xl px-2 py-1.5 animate-modal-in">
              {QUICK_REACT_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setReactPickerKey(null);
                    triggerEmojiBurst(em, { broadcast: true, source: 'nextune' });
                  }}
                  className="h-7 w-7 rounded-full text-base flex items-center justify-center hover:scale-125 transition-transform"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setReactPickerKey(null);
              setOpenMenuKey((cur) => (cur === rowKey ? null : rowKey));
            }}
            title="Song options"
            aria-label="Song options"
            className={`h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center transition-colors ${
              menuOpen
                ? 'nx-accent-bg'
                : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 z-40 w-48 rounded-2xl border border-[var(--nx-border)] nx-card shadow-2xl p-1.5 space-y-0.5 animate-modal-in">
              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  handlePlayItem(item, list);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10 text-left"
              >
                {active && isPlaying ? <Pause className="h-4 w-4 text-emerald-400" /> : <Play className="h-4 w-4 text-emerald-400" />}
                <span>{active && isPlaying ? 'Pause' : 'Play now'}</span>
              </button>

              {onSyncPlayTrack && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    const track = toPlayableTrack(item);
                    const queue = (list || [item]).map(toPlayableTrack);
                    onSyncPlayTrack(track, queue);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10 text-left"
                >
                  <Radio className={`h-4 w-4 ${active && listenTogether ? 'text-rose-500 animate-pulse' : 'text-sky-400'}`} />
                  <span>{active && listenTogether ? 'Synced with partner' : 'Sync with partner'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  const track = toPlayableTrack(item);
                  addToLocalQueue(track);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10 text-left"
              >
                <Plus className="h-4 w-4 text-violet-400" />
                <span>Add to queue</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  setPlaylistPickerTrack(item);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10 text-left"
              >
                <Plus className="h-4 w-4 nx-text-muted" />
                <span>Add to playlist</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const derivedArtists = artistResults.length > 0
    ? artistResults
    : Array.from(
        new Map(
          [...history, ...liked]
            .filter((t) => t.artist && t.artist !== 'YouTube Music')
            .map((t) => [t.artist, { channelId: t.artist, name: t.artist, avatarUrl: t.thumbnailUrl, subtitle: 'From your listening' }])
        ).values()
      ).slice(0, 12);

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || null;
  const quickPicks = localRecs.length > 0 ? localRecs : history;

  return (
    <div className="flex-1 w-full max-w-full overflow-y-auto overflow-x-hidden pb-28">
      {/* 1. YT MUSIC-STYLE COMPACT STICKY HEADER */}
      {section !== 'search' ? (
        <div className="sticky top-0 z-30 nx-bg/95 backdrop-blur-md border-b border-[var(--nx-border)]">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-white shadow flex items-center justify-center shrink-0">
                <Disc className="h-4 w-4" />
              </div>
              <span className="text-lg sm:text-xl font-extrabold tracking-tight truncate">NexTune</span>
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

            <div className="flex items-center gap-2">
              {onToggleListenTogether && (
                <button
                  type="button"
                  onClick={onToggleListenTogether}
                  title={listenTogether ? 'Sync ON (tap to turn off)' : 'Sync OFF (tap to sync with partner)'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 ${
                    listenTogether
                      ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-sm'
                      : 'nx-subtle border border-[var(--nx-border)] nx-text-muted'
                  }`}
                >
                  <Radio className={`h-3.5 w-3.5 ${listenTogether ? 'animate-pulse' : ''}`} />
                  <span>{listenTogether ? 'Sync ON' : 'Sync'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSection('search')}
                aria-label="Search NexTune"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold transition-colors"
              >
                <Search className="h-4 w-4" />
                <span className="hidden sm:inline">Search</span>
              </button>
            </div>
          </div>

          {/* Accessible Horizontal Nav Chips */}
          <div data-no-tab-swipe="true" className="max-w-6xl mx-auto px-3 sm:px-6 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'artists', label: 'Artists', icon: Mic2 },
              { id: 'albums', label: 'Albums', icon: Disc },
              { id: 'playlists', label: `Playlists (${playlists.length})`, icon: ListMusic },
              { id: 'liked', label: `Liked (${liked.length})`, icon: Heart },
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
                    setSelectedArtist(null);
                    setSelectedAlbum(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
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
          </div>
        </div>
      ) : (
        /* FOCUSED SEARCH-ONLY TOP BAR */
        <div className="sticky top-0 z-30 nx-bg/95 backdrop-blur-md border-b border-[var(--nx-border)]">
          <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2.5 space-y-2.5">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSection('home')}
                aria-label="Back to NexTune Home"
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
                  placeholder="Search songs, artists, albums..."
                  className="w-full rounded-full border border-[var(--nx-border)] bg-black/20 dark:bg-black/40 pl-4 pr-9 py-2.5 text-sm outline-none focus:border-[var(--nx-accent)]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 nx-text-muted hover:text-[var(--nx-text)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {isSecretMsgActive ? (
                <button
                  type="submit"
                  disabled={sendingSecret || !secretMsgText.trim()}
                  aria-label="Send"
                  className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-full bg-emerald-500 text-black text-xs font-bold shadow-md disabled:opacity-45 shrink-0"
                >
                  {sendingSecret ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span>Send</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  aria-label="Search"
                  className="p-2.5 rounded-full nx-accent-bg text-white shadow-md disabled:opacity-50 shrink-0"
                >
                  {secretSentNotice ? <Check className="h-4 w-4 text-emerald-300" /> : searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </button>
              )}
            </form>

            {isSecretMsgActive && (
              <div className="rounded-2xl border border-emerald-500/30 bg-black/50 px-3 py-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  <span>Hidden Message Ready</span>
                  <span>Clear search bar to hide</span>
                </div>
                {secretMsgs.length > 0 && (
                  <div className="max-h-28 overflow-y-auto space-y-1 pt-1 border-t border-white/10">
                    {secretMsgs.map((m) => (
                      <div key={m.id} className={`flex ${m.senderId === currentUser?.id ? 'justify-end' : 'justify-start'}`}>
                        <span className={`px-2.5 py-1 rounded-xl max-w-[85%] break-words text-[11px] ${
                          m.senderId === currentUser?.id
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-white/10 text-slate-200'
                        }`}>
                          {typeof m.text === 'string' ? (m.text || '[Attachment]') : (m.text?.text || '[Attachment]')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'All' },
                { id: 'songs', label: 'Songs' },
                { id: 'artists', label: 'Artists' },
                { id: 'albums', label: 'Albums & Playlists' }
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSearchFilter(f.id);
                    if (query.trim()) runSearch(query, f.id);
                  }}
                  className={`px-3.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    searchFilter === f.id
                      ? 'bg-[var(--nx-text)] text-[var(--nx-bg)]'
                      : 'nx-subtle border border-[var(--nx-border)] nx-text-muted'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 space-y-6">
        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-400">
            {notice}
          </div>
        )}

        {/* HOME SECTION (YT Music style) */}
        {section === 'home' && (
          <div className="space-y-7">
            {/* Horizontal Moods & Vibes Strip */}
            <div className="space-y-2.5">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-rose-400" />
                <span>Moods &amp; Mixes</span>
              </h2>
              <div className="flex sm:grid sm:grid-cols-3 lg:grid-cols-6 gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {DISCOVERY_MOODS.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => {
                      setQuery(m.query);
                      runSearch(m.query, 'all');
                    }}
                    className={`min-w-[126px] sm:min-w-0 p-3 sm:p-3.5 rounded-2xl border border-[var(--nx-border)] bg-gradient-to-br ${m.grad} text-left hover:scale-[1.02] transition-transform shrink-0`}
                  >
                    <div className="text-xs sm:text-sm font-bold">{m.label}</div>
                    <div className="text-[11px] nx-text-muted mt-0.5">Tap to play</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Picks */}
            {quickPicks.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-extrabold tracking-tight">Quick Picks</h2>
                  <button
                    type="button"
                    onClick={() => handlePlayItem(quickPicks[0], quickPicks)}
                    className="px-3.5 py-1.5 rounded-full border border-[var(--nx-border)] nx-subtle text-xs font-bold hover:border-[var(--nx-accent)] inline-flex items-center gap-1.5"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Play all</span>
                  </button>
                </div>
                <div className="space-y-1">
                  {quickPicks.slice(0, 8).map((item) => renderSongRow(item, quickPicks))}
                </div>
              </div>
            )}

            {/* Listen Again (Horizontal Cards) */}
            {history.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-extrabold tracking-tight">Listen Again</h2>
                  <button
                    type="button"
                    onClick={() => setSection('history')}
                    className="text-xs font-semibold nx-accent-text hover:underline"
                  >
                    See all
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                  {history.slice(0, 10).map((item) => {
                    const active = currentTrack?.id === `nextune:${item.videoId}`;
                    return (
                      <button
                        key={`la-${item.videoId}`}
                        type="button"
                        onClick={() => handlePlayItem(item, history)}
                        className="w-28 sm:w-36 shrink-0 text-left group space-y-1.5"
                      >
                        <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-zinc-800/60 border border-[var(--nx-border)]">
                          <img
                            src={item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                            <span className="h-10 w-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                              {active && isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className={`text-xs font-bold line-clamp-2 leading-snug ${active ? 'text-emerald-400' : ''}`}>{item.title}</div>
                          <div className="text-[11px] nx-text-muted truncate mt-0.5">{item.artist}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Library Shortcuts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSection('liked')}
                className="p-4 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-left flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold">Liked Songs</div>
                  <div className="text-xs nx-text-muted mt-0.5">{liked.length} saved tracks</div>
                </div>
                <div className="h-11 w-11 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
                  <Heart className="h-5 w-5 fill-current" />
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSection('playlists')}
                className="p-4 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-left flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold">Your Playlists</div>
                  <div className="text-xs nx-text-muted mt-0.5">{playlists.length} playlists</div>
                </div>
                <div className="h-11 w-11 rounded-2xl nx-accent-pill flex items-center justify-center">
                  <ListMusic className="h-5 w-5" />
                </div>
              </button>
            </div>
          </div>
        )}

        {/* SEARCH SECTION */}
        {section === 'search' && (
          <div className="space-y-5">
            {searching && (
              <div className="py-16 flex items-center justify-center gap-2 text-xs nx-text-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Searching YouTube Music...</span>
              </div>
            )}
            {!searching && searchError && (
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card py-10 text-center text-xs text-amber-400">
                {searchError}
              </div>
            )}
            {!searching && !searchError && results.length === 0 && artistResults.length === 0 && albumResults.length === 0 && (
              <div className="py-16 text-center space-y-2">
                <Music2 className="h-10 w-10 mx-auto nx-text-muted opacity-60" />
                <p className="text-xs nx-text-muted">
                  Search any song, artist, or album above to start streaming.
                </p>
              </div>
            )}

            {!searching && artistResults.length > 0 && (searchFilter === 'all' || searchFilter === 'artists') && (
              <div className="space-y-2.5">
                <h2 className="text-base font-extrabold">Artists</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {artistResults.slice(0, 8).map((ar) => (
                    <button
                      key={ar.channelId}
                      type="button"
                      onClick={() => openArtistDetail(ar)}
                      className="p-3.5 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-center space-y-2"
                    >
                      <div className="h-16 w-16 rounded-full mx-auto overflow-hidden bg-zinc-800/60 flex items-center justify-center">
                        {ar.avatarUrl ? (
                          <img src={ar.avatarUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Mic2 className="h-6 w-6 nx-text-muted" />
                        )}
                      </div>
                      <div className="text-xs font-bold truncate">{ar.name}</div>
                      <div className="text-[11px] nx-text-muted truncate">{ar.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!searching && albumResults.length > 0 && (searchFilter === 'all' || searchFilter === 'albums') && (
              <div className="space-y-2.5">
                <h2 className="text-base font-extrabold">Albums &amp; Playlists</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {albumResults.slice(0, 8).map((al) => (
                    <button
                      key={al.listId}
                      type="button"
                      onClick={() => openAlbumDetail(al)}
                      className="p-3 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-left space-y-2"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800/60 flex items-center justify-center">
                        {al.coverUrl ? (
                          <img src={al.coverUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Disc className="h-8 w-8 nx-text-muted" />
                        )}
                      </div>
                      <div className="text-xs font-bold truncate">{al.title}</div>
                      <div className="text-[11px] nx-text-muted truncate">
                        {al.artist} • {al.trackCountText}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!searching && results.length > 0 && (searchFilter === 'all' || searchFilter === 'songs') && (
              <div className="space-y-2">
                <h2 className="text-base font-extrabold">Songs ({results.length})</h2>
                <div className="space-y-1">{results.map((item) => renderSongRow(item, results))}</div>
              </div>
            )}
          </div>
        )}

        {/* ARTISTS SECTION */}
        {section === 'artists' && (
          <div className="space-y-4">
            {selectedArtist ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedArtist(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold nx-accent-text hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Artists</span>
                </button>
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-full overflow-hidden bg-zinc-800/60 shrink-0 flex items-center justify-center">
                    {selectedArtist.avatarUrl ? (
                      <img src={selectedArtist.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Mic2 className="h-7 w-7 nx-text-muted" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-rose-400">Artist</div>
                    <h2 className="text-lg sm:text-xl font-extrabold truncate">{selectedArtist.name}</h2>
                    <div className="text-xs nx-text-muted">{selectedArtist.subtitle}</div>
                  </div>
                </div>
                {loadingArtist ? (
                  <div className="py-8 text-center text-xs nx-text-muted">Loading artist tracks...</div>
                ) : artistTracks.length === 0 ? (
                  <div className="py-8 text-center text-xs nx-text-muted">No tracks found for this artist.</div>
                ) : (
                  <div className="space-y-1">
                    {artistTracks.map((item) => renderSongRow(item, artistTracks))}
                  </div>
                )}
              </>
            ) : (
              <>
                <h2 className="text-base font-extrabold">Artists</h2>
                {derivedArtists.length === 0 ? (
                  <div className="py-10 text-center text-xs nx-text-muted">
                    Search for an artist or play songs to see artists here.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {derivedArtists.map((ar) => (
                      <button
                        key={ar.channelId}
                        type="button"
                        onClick={() => openArtistDetail(ar)}
                        className="p-3.5 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-center space-y-2"
                      >
                        <div className="h-16 w-16 rounded-full mx-auto overflow-hidden bg-zinc-800/60 flex items-center justify-center">
                          {ar.avatarUrl ? (
                            <img src={ar.avatarUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Mic2 className="h-6 w-6 nx-text-muted" />
                          )}
                        </div>
                        <div className="text-xs font-bold truncate">{ar.name}</div>
                        <div className="text-[11px] nx-text-muted truncate">{ar.subtitle}</div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ALBUMS SECTION */}
        {section === 'albums' && (
          <div className="space-y-4">
            {selectedAlbum ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedAlbum(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold nx-accent-text hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Albums</span>
                </button>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="h-20 w-20 rounded-2xl overflow-hidden bg-zinc-800/60 shrink-0 flex items-center justify-center">
                      {selectedAlbum.coverUrl ? (
                        <img src={selectedAlbum.coverUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Disc className="h-8 w-8 nx-text-muted" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider font-bold text-rose-400">Album / Playlist</div>
                      <h2 className="text-lg font-extrabold truncate">{selectedAlbum.title}</h2>
                      <div className="text-xs nx-text-muted">{selectedAlbum.artist}</div>
                    </div>
                  </div>
                  {albumTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handlePlayItem(albumTracks[0], albumTracks)}
                      className="px-4 py-2 rounded-full nx-accent-bg text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Play All</span>
                    </button>
                  )}
                </div>
                {loadingAlbum ? (
                  <div className="py-8 text-center text-xs nx-text-muted">Loading album tracks...</div>
                ) : albumTracks.length === 0 ? (
                  <div className="py-8 text-center text-xs nx-text-muted">No tracks found in this album.</div>
                ) : (
                  <div className="space-y-1">
                    {albumTracks.map((item) => renderSongRow(item, albumTracks))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold">Albums &amp; Curated Playlists</h2>
                  <button
                    type="button"
                    onClick={() => runSearch(query.trim() || 'top music albums 2026', 'albums')}
                    className="text-xs font-semibold nx-accent-text hover:underline"
                  >
                    Discover Albums
                  </button>
                </div>
                {albumResults.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <Disc className="h-10 w-10 mx-auto nx-text-muted opacity-60" />
                    <p className="text-xs nx-text-muted">
                      Search for an album or tap Discover Albums above to browse full tracklists.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {albumResults.map((al) => (
                      <button
                        key={al.listId}
                        type="button"
                        onClick={() => openAlbumDetail(al)}
                        className="p-3 rounded-2xl border border-[var(--nx-border)] nx-card-interactive text-left space-y-2"
                      >
                        <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800/60 flex items-center justify-center">
                          {al.coverUrl ? (
                            <img src={al.coverUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Disc className="h-8 w-8 nx-text-muted" />
                          )}
                        </div>
                        <div className="text-xs font-bold truncate">{al.title}</div>
                        <div className="text-[11px] nx-text-muted truncate">
                          {al.artist} • {al.trackCountText}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* LIKED SONGS */}
        {section === 'liked' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">Liked Songs ({liked.length})</h2>
              {liked.length > 0 && (
                <button
                  type="button"
                  onClick={() => handlePlayItem(liked[0], liked)}
                  className="px-3.5 py-1.5 rounded-full nx-accent-bg text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play all</span>
                </button>
              )}
            </div>
            {loadingLibrary ? (
              <div className="py-8 text-center text-xs nx-text-muted">Loading...</div>
            ) : liked.length === 0 ? (
              <div className="py-10 text-center text-xs nx-text-muted">
                Tap the heart on any NexTune song to save it here.
              </div>
            ) : (
              <div className="space-y-1">{liked.map((item) => renderSongRow(item, liked))}</div>
            )}
          </div>
        )}

        {/* PLAYLISTS */}
        {section === 'playlists' && (
          <div className="space-y-4">
            {activePlaylist ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActivePlaylistId(null)}
                      className="text-xs font-semibold nx-accent-text hover:underline mb-1"
                    >
                      ← All NexTune Playlists
                    </button>
                    <h2 className="text-lg font-extrabold">{activePlaylist.name}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiFetch('/api/music/playlists/import-from-nextune', {
                            method: 'POST',
                            body: JSON.stringify({ nextunePlaylistId: activePlaylist.id })
                          });
                          setNotice(`Added "${activePlaylist.name}" (${res.importedCount || 0} tracks) to Original Player!`);
                          setTimeout(() => setNotice(''), 3000);
                        } catch (err) {
                          setNotice(err.message || 'Could not copy playlist.');
                          setTimeout(() => setNotice(''), 3000);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold"
                      title="Copy this playlist to Original Player"
                    >
                      <Music2 className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Add to Original Player</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePlaylist(activePlaylist.id)}
                      className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10"
                      title="Delete playlist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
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
                    className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3.5 py-2.5 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={creatingPl || !newPlaylistName.trim()}
                    className="px-4 py-2.5 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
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

        {/* RECENTLY PLAYED */}
        {section === 'history' && (
          <div className="space-y-3">
            <h2 className="text-base font-extrabold">Recently Played in NexTune</h2>
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs nx-text-muted">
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
