import { useEffect, useState } from 'react';
import {
  MessageSquare,
  Heart,
  Calendar,
  LayoutGrid,
  Settings,
  Sparkles,
  ChevronRight,
  StickyNote,
  Smile,
  Zap,
  ArrowRight,
  Radio,
  Gamepad2,
  Plus,
  Film,
  Megaphone,
  Pin,
  Cloud,
  AlertCircle,
  Shield,
  Phone
} from 'lucide-react';
import { getSocket } from '../utils/socket.js';
import { apiFetch } from '../api/client.js';
import { APP_VERSION } from '../utils/appVersion.js';
import { subscribeServerStatus, checkServerHealthNow } from '../utils/serverHealth.js';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';

const QUICK_MOODS = [
  { emoji: '😊', label: 'Happy' },
  { emoji: '🥰', label: 'Loved' },
  { emoji: '☕', label: 'Chill' },
  { emoji: '😴', label: 'Tired' },
  { emoji: '💜', label: 'Missing you' }
];

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const next = new Date(today.getFullYear(), target.getMonth(), target.getDate());
  if (next < today) next.setFullYear(today.getFullYear() + 1);
  return Math.round((next - today) / (1000 * 60 * 60 * 24));
}

export default function HomePage({ currentUser, onNavigate, newJellyfinItem = null, layout = 'classic' }) {
  const [partner, setPartner] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [partnerStatus, setPartnerStatus] = useState(null);
  const [savingMood, setSavingMood] = useState(false);
  const [notePreview, setNotePreview] = useState('');
  const [upcomingDate, setUpcomingDate] = useState(null);
  const [connMode, setConnMode] = useState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'); // 'online' | 'relay' | 'offline'
  const [myStories, setMyStories] = useState([]);
  const [partnerStories, setPartnerStories] = useState([]);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewerTarget, setViewerTarget] = useState(null);
  const [customMoodText, setCustomMoodText] = useState('');
  const [hubTab, setHubTab] = useState('overview'); // 'overview' | 'announcements'
  const [announcements, setAnnouncements] = useState(() => {
    try {
      const raw = localStorage.getItem('nexus_cached_announcements');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [lastSeenAnnId, setLastSeenAnnId] = useState(() => {
    try {
      return Number(localStorage.getItem(`nexus_last_seen_ann_${currentUser.id}`) || 0);
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    Promise.all([
      apiFetch('/api/messages/partner').catch(() => ({ partner: null })),
      apiFetch('/api/status/live').catch(() => ({ mine: null, partner: null })),
      apiFetch('/api/status/stories').catch(() => ({ mine: [], partner: [] })),
      apiFetch('/api/sync/announcements').catch(() => null)
    ]).then(([pRes, lRes, sRes, annRes]) => {
      if (annRes && Array.isArray(annRes.announcements)) {
        setAnnouncements(annRes.announcements);
        try {
          localStorage.setItem('nexus_cached_announcements', JSON.stringify(annRes.announcements));
        } catch {}
      }
      setPartner(pRes.partner || null);
      setMyStatus(lRes.mine || null);
      setPartnerStatus(lRes.partner || null);
      setMyStories(sRes.mine || []);
      setPartnerStories(sRes.partner || []);

      const liveNote = lRes.partner?.floatingNote || lRes.mine?.floatingNote || '';
      if (liveNote) {
        setNotePreview(liveNote);
      } else {
        try {
          const raw = localStorage.getItem(`nexus_floating_scratch_${currentUser.id}`);
          const list = raw ? JSON.parse(raw) : [];
          if (list[0]?.text) setNotePreview(list[0].text);
        } catch {
          // Ignore
        }
      }
    });

    try {
      const rawDates = localStorage.getItem('nexus_important_dates');
      const dates = rawDates ? JSON.parse(rawDates) : [];
      if (Array.isArray(dates) && dates.length > 0) {
        const sorted = [...dates]
          .map((d) => ({ ...d, daysLeft: getDaysUntil(d.date) }))
          .filter((d) => d.daysLeft !== null)
          .sort((a, b) => a.daysLeft - b.daysLeft);
        if (sorted[0]) setUpcomingDate(sorted[0]);
      }
    } catch {
      // Ignore
    }
  }, [currentUser.id]);

  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (active) setConnMode('offline');
        return;
      }
      const isPagesHost = typeof window !== 'undefined' && window.location.hostname.endsWith('.pages.dev');
      if (!isPagesHost) {
        try {
          await apiFetch('/api/health', { timeoutMs: 5000 });
          if (active) setConnMode('online');
          return;
        } catch {
          // Fall through to relay check
        }
      } else if (!new URLSearchParams(window.location.search).has('stay')) {
        // On Cloudflare Pages: if Fedora wakes up and is reachable, redirect automatically
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3000);
        try {
          const r = await fetch('https://fedora.tailb01a30.ts.net:8443/api/health', {
            mode: 'cors',
            cache: 'no-store',
            signal: ctrl.signal
          });
          if (r.ok) {
            const d = await r.json().catch(() => null);
            if (d?.status === 'ok') {
              window.location.replace(`https://fedora.tailb01a30.ts.net:8443${window.location.pathname}${window.location.search}`);
              return;
            }
          }
        } catch {
          // Fedora still unreachable
        } finally {
          clearTimeout(t);
        }
      }

      const st = await checkServerHealthNow({ timeoutMs: 1800 });
      if (active) setConnMode(st.mode);
    };

    const unsubHealth = subscribeServerStatus((st) => {
      if (active) setConnMode(st.mode);
    });
    checkHealth();

    const onBrowserOnline = () => checkHealth();
    const onBrowserOffline = () => setConnMode('offline');
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkHealth();
    };
    window.addEventListener('online', onBrowserOnline);
    window.addEventListener('offline', onBrowserOffline);
    document.addEventListener('visibilitychange', onVisible);

    const socket = getSocket();
    if (socket.connected) setConnMode('online');
    const onConnect = () => setConnMode('online');
    const onDisconnect = () => {
      checkHealth();
    };
    const onPresence = ({ userId, isOnline, lastSeenAt }) => {
      setPartner((prev) => {
        if (!prev || prev.id !== userId) return prev;
        return {
          ...prev,
          isOnline,
          lastSeenAt: isOnline ? prev.lastSeenAt : lastSeenAt || new Date().toISOString()
        };
      });
    };
    const onLiveUpdated = ({ userId, status }) => {
      if (userId === currentUser.id) setMyStatus(status);
      else setPartnerStatus(status);
    };
    const onStoryCreated = ({ story }) => {
      if (story.userId === currentUser.id) {
        setMyStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      } else {
        setPartnerStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      }
    };
    const onStoryViewed = ({ storyId, viewedByPartnerAt }) => {
      setMyStories((prev) =>
        prev.map((s) => (s.id === storyId ? { ...s, viewedByPartnerAt } : s))
      );
    };
    const onStoryDeleted = ({ storyId, userId }) => {
      if (userId === currentUser.id) {
        setMyStories((prev) => prev.filter((s) => s.id !== storyId));
      } else {
        setPartnerStories((prev) => prev.filter((s) => s.id !== storyId));
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onDisconnect);
    socket.on('presence:update', onPresence);
    socket.on('status:live_updated', onLiveUpdated);
    socket.on('status:story_created', onStoryCreated);
    socket.on('status:story_viewed', onStoryViewed);
    socket.on('status:story_deleted', onStoryDeleted);
    const sortAnnouncements = (list) =>
      [...list].sort((a, b) => {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    const onAnnouncementCreated = ({ announcement }) => {
      if (!announcement) return;
      setAnnouncements((prev) => {
        const next = sortAnnouncements([announcement, ...prev.filter((a) => a.id !== announcement.id)]);
        try { localStorage.setItem('nexus_cached_announcements', JSON.stringify(next)); } catch {}
        return next;
      });
    };
    const onAnnouncementUpdated = ({ announcement }) => {
      if (!announcement) return;
      setAnnouncements((prev) => {
        const next = sortAnnouncements(prev.map((a) => (a.id === announcement.id ? announcement : a)));
        try { localStorage.setItem('nexus_cached_announcements', JSON.stringify(next)); } catch {}
        return next;
      });
    };
    const onAnnouncementDeleted = ({ id }) => {
      setAnnouncements((prev) => {
        const next = prev.filter((a) => Number(a.id) !== Number(id));
        try { localStorage.setItem('nexus_cached_announcements', JSON.stringify(next)); } catch {}
        return next;
      });
    };
    socket.on('system:announcement_created', onAnnouncementCreated);
    socket.on('system:announcement_updated', onAnnouncementUpdated);
    socket.on('system:announcement_deleted', onAnnouncementDeleted);

    return () => {
      active = false;
      unsubHealth();
      window.removeEventListener('online', onBrowserOnline);
      window.removeEventListener('offline', onBrowserOffline);
      document.removeEventListener('visibilitychange', onVisible);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onDisconnect);
      socket.off('presence:update', onPresence);
      socket.off('status:live_updated', onLiveUpdated);
      socket.off('status:story_created', onStoryCreated);
      socket.off('status:story_viewed', onStoryViewed);
      socket.off('status:story_deleted', onStoryDeleted);
      socket.off('system:announcement_created', onAnnouncementCreated);
      socket.off('system:announcement_updated', onAnnouncementUpdated);
      socket.off('system:announcement_deleted', onAnnouncementDeleted);
    };
  }, [currentUser.id]);

  const handleQuickMood = async (emoji, label) => {
    if (savingMood) return;
    setSavingMood(true);
    try {
      const res = await apiFetch('/api/status/mood', {
        method: 'PUT',
        body: JSON.stringify({ moodEmoji: emoji, moodLabel: label })
      });
      setMyStatus(res.status);
    } catch {
      // Ignore
    } finally {
      setSavingMood(false);
    }
  };

  const handlePublishStory = async (payload) => {
    const res = await apiFetch('/api/status/stories', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setMyStories((prev) => (prev.some((s) => s.id === res.story.id) ? prev : [...prev, res.story]));
  };

  const handleMarkStoryViewed = async (storyId) => {
    try {
      const res = await apiFetch(`/api/status/stories/${storyId}/view`, { method: 'POST' });
      setPartnerStories((prev) =>
        prev.map((s) => (s.id === storyId ? { ...s, viewedByPartnerAt: res.viewedByPartnerAt } : s))
      );
    } catch {
      // Ignore
    }
  };

  const handleDeleteStory = async (storyId) => {
    await apiFetch(`/api/status/stories/${storyId}`, { method: 'DELETE' });
    setMyStories((prev) => prev.filter((s) => s.id !== storyId));
  };

  const handleCustomStatusSubmit = async (e) => {
    e.preventDefault();
    const label = customMoodText.trim();
    if (!label || savingMood) return;
    await handleQuickMood(myStatus?.moodEmoji || '✨', label);
    setCustomMoodText('');
  };

  const openFloatingNotes = () => {
    window.dispatchEvent(new CustomEvent('nexus:open-notes'));
  };

  const navCards = [
    {
      id: 'chat',
      label: 'Chat',
      desc: 'Message & connect',
      icon: MessageSquare,
      badge: partner?.isOnline && !partner?.presenceHidden ? 'Online' : null
    },
    {
      id: 'calls',
      label: 'Calls',
      desc: 'NexCall voice & video logs',
      icon: Phone
    },
    {
      id: 'nexai',
      label: 'NexAI',
      desc: 'Cloud AI assistant',
      icon: Sparkles,
      badge: 'Cloud'
    },
    {
      id: 'jellyfin',
      label: 'Jellyfin',
      desc: newJellyfinItem ? `New: ${newJellyfinItem}` : 'Movies, shows & media',
      icon: Film,
      badge: newJellyfinItem ? 'New' : null
    },
    {
      id: 'nextcloud',
      label: 'Nextcloud',
      desc: 'Private cloud files',
      icon: Cloud
    },
    {
      id: 'games',
      label: 'Couple Games',
      desc: 'Play live together',
      icon: Gamepad2
    },
    {
      id: 'together',
      label: 'Together',
      desc: 'Share, remember, feel',
      icon: Heart
    },
    {
      id: 'plans',
      label: 'Plans',
      desc: 'Plan your journey',
      icon: Calendar
    },
    {
      id: 'collections',
      label: 'Collections',
      desc: 'Save & cherish',
      icon: LayoutGrid
    },
    {
      id: 'admin-chat',
      label: 'Admin Chat',
      desc: 'Requests & support',
      icon: Shield
    },
    {
      id: 'settings',
      label: 'Settings',
      desc: 'Personalise Nexus',
      icon: Settings
    }
  ];

  return (
    <div className="flex-1 overflow-y-auto nx-bg">
      <div className={`mx-auto p-4 sm:p-6 lg:p-8 ${
        layout === 'macos' || layout === 'minimal' || layout === 'pocket' ? 'pb-24 ' : ''
      }${
        layout === 'minimal'
          ? 'max-w-3xl grid grid-cols-1 gap-5'
          : layout === 'pocket'
            ? 'max-w-xl grid grid-cols-1 gap-4'
            : layout === 'bento' || layout === 'split'
              ? 'max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6'
              : 'max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6'
      }`}>
        {/* Left / Main Column */}
        <div className={`${
          layout === 'minimal' || layout === 'pocket'
            ? 'col-span-1'
            : layout === 'split'
              ? 'lg:col-span-7 order-2'
              : layout === 'righthand'
                ? 'lg:col-span-8 order-2'
                : layout === 'bento'
                  ? 'lg:col-span-7'
                  : 'lg:col-span-8'
        } space-y-6`}>
          {/* Theme-Adaptive Welcome Banner */}
          <div className="relative overflow-hidden rounded-3xl nx-banner border p-6 sm:p-8 shadow-lg">
            <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[var(--nx-accent)] opacity-15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 left-10 h-36 w-36 rounded-full bg-[var(--nx-accent)] opacity-10 blur-2xl" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[11px] sm:text-xs font-medium tracking-wider uppercase nx-banner-sub">
                  Your little corner, together ♡ · v{APP_VERSION}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Welcome back, {currentUser.displayName || currentUser.username} ♡
                </h1>
                <p className="text-xs sm:text-sm nx-banner-sub">
                  Another chapter together...
                </p>
              </div>
              <div className="flex sm:flex-col items-center sm:items-end gap-2 self-start sm:self-end">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                    connMode === 'online'
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                      : connMode === 'relay'
                      ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                      : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      connMode === 'online'
                        ? 'bg-emerald-500 animate-pulse'
                        : connMode === 'relay'
                        ? 'bg-sky-400 animate-pulse'
                        : 'bg-amber-500'
                    }`}
                  />
                  {connMode === 'online'
                    ? 'Server Online'
                    : connMode === 'relay'
                    ? 'Cloud Relay Online'
                    : 'Offline Mode'}
                </span>
                <span className="text-xs italic nx-banner-sub">
                  Always together ♡
                </span>
              </div>
            </div>
          </div>

          {/* Hub Sub-Tabs: Overview | Announcements */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 p-1 rounded-2xl border border-[var(--nx-border)] nx-card">
              <button
                type="button"
                onClick={() => setHubTab('overview')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  hubTab === 'overview'
                    ? 'nx-accent-bg shadow-sm'
                    : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Hub</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubTab('announcements');
                  const maxId = announcements.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
                  if (maxId > lastSeenAnnId) {
                    setLastSeenAnnId(maxId);
                    try {
                      localStorage.setItem(`nexus_last_seen_ann_${currentUser.id}`, String(maxId));
                    } catch {}
                    window.dispatchEvent(new CustomEvent('nexus:announcements-seen', { detail: { maxId } }));
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  hubTab === 'announcements'
                    ? 'nx-accent-bg shadow-sm'
                    : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                {announcements.some((a) => Number(a.id) > lastSeenAnnId) ? (
                  <AlertCircle className="h-3.5 w-3.5 text-rose-500 animate-pulse" />
                ) : (
                  <Megaphone className="h-3.5 w-3.5" />
                )}
                <span>Announcements</span>
                {announcements.length > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    announcements.some((a) => Number(a.id) > lastSeenAnnId)
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'bg-black/20'
                  }`}>
                    {announcements.some((a) => Number(a.id) > lastSeenAnnId)
                      ? `${announcements.filter((a) => Number(a.id) > lastSeenAnnId).length} NEW`
                      : announcements.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {hubTab === 'overview' && announcements.length > 0 && (announcements[0].isPinned || announcements[0].priority === 'urgent' || Number(announcements[0].id) > lastSeenAnnId) && (
            <button
              type="button"
              onClick={() => {
                setHubTab('announcements');
                const maxId = announcements.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
                if (maxId > lastSeenAnnId) {
                  setLastSeenAnnId(maxId);
                  try {
                    localStorage.setItem(`nexus_last_seen_ann_${currentUser.id}`, String(maxId));
                  } catch {}
                  window.dispatchEvent(new CustomEvent('nexus:announcements-seen', { detail: { maxId } }));
                }
              }}
              className="w-full text-left rounded-2xl border border-[var(--nx-accent)]/35 nx-card p-3.5 flex items-center justify-between gap-3 hover:border-[var(--nx-accent)] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-xl nx-accent-bg flex items-center justify-center shrink-0">
                  <Megaphone className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{announcements[0].title}</div>
                  <div className="text-[11px] nx-text-muted truncate">{announcements[0].body}</div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 nx-text-muted shrink-0" />
            </button>
          )}

          {hubTab === 'announcements' ? (
            <div className="rounded-3xl border nx-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 nx-accent-text" />
                  <h2 className="text-sm sm:text-base font-bold">Nexus Announcements</h2>
                </div>
                <span className="text-[11px] nx-text-muted">{announcements.length} total</span>
              </div>
              {announcements.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <Megaphone className="h-8 w-8 mx-auto nx-text-muted opacity-50" />
                  <p className="text-xs font-medium">No announcements yet</p>
                  <p className="text-[11px] nx-text-muted">Updates and notices from Admin will appear here for every pair account.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {announcements.map((a) => (
                    <article
                      key={a.id}
                      className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-4 space-y-2 min-w-0 overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {a.isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            <Pin className="h-2.5 w-2.5" />
                            PINNED
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            a.priority === 'urgent'
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                              : a.priority === 'important'
                              ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                              : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {a.priority || 'normal'}
                        </span>
                        <h3 className="text-sm font-bold break-words [overflow-wrap:anywhere]">{a.title}</h3>
                      </div>
                      <p className="text-xs sm:text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{a.body}</p>
                      <div className="text-[11px] nx-text-muted pt-1">
                        Posted by {a.authorName || a.authorUsername || 'Admin'} ·{' '}
                        {new Date(a.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>

          {/* Instagram-Style Circular 24-Hour Status Rings */}
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">24-Hour Stories</h2>
                {partnerStories.some((s) => !s.viewedByPartnerAt) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-amber-500 text-white text-[10px] font-bold shadow-sm animate-pulse">
                    NEW STORY
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowStatusCreator(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full nx-accent-bg text-xs font-medium shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Story
              </button>
            </div>

            <div className="flex items-center gap-6 sm:gap-8 overflow-x-auto pb-1 px-1">
              {/* My Story Ring */}
              <div className="flex flex-col items-center gap-2 shrink-0">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (myStories.length > 0) setViewerTarget('mine');
                      else setShowStatusCreator(true);
                    }}
                    className={`h-20 w-20 sm:h-24 sm:w-24 rounded-full p-[3px] transition-transform hover:scale-105 active:scale-95 ${
                      myStories.length > 0
                        ? 'bg-gradient-to-tr from-indigo-500 via-violet-500 to-fuchsia-500 shadow-md'
                        : 'bg-zinc-300 dark:bg-zinc-700'
                    }`}
                  >
                    <div className="h-full w-full rounded-full p-[3px] nx-card flex items-center justify-center overflow-hidden">
                      <div className="h-full w-full rounded-full nx-subtle flex items-center justify-center overflow-hidden">
                        {currentUser.avatarUrl ? (
                          <img src={currentUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-base sm:text-lg font-bold nx-accent-text">
                            {(currentUser.displayName || currentUser.username || '?').slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStatusCreator(true)}
                    aria-label="Add status"
                    className="absolute bottom-0 right-0 h-7 w-7 rounded-full nx-accent-bg border-2 border-[var(--nx-surface)] flex items-center justify-center shadow-md hover:scale-110 transition-transform"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <div className="text-center">
                  <div className="text-xs font-semibold">Your Story</div>
                  <div className="text-[10px] nx-text-muted">
                    {myStories.length > 0 ? `${myStories.length} active` : 'Tap to post'}
                  </div>
                </div>
              </div>

              {/* Partner Story Ring */}
              {partner && (
                <div className="flex flex-col items-center gap-2 shrink-0">
                  <div className="relative">
                    <button
                      type="button"
                      disabled={partnerStories.length === 0}
                      onClick={() => setViewerTarget('partner')}
                      className={`h-20 w-20 sm:h-24 sm:w-24 rounded-full p-[3.5px] transition-transform hover:scale-105 active:scale-95 disabled:opacity-60 ${
                        partnerStories.some((s) => !s.viewedByPartnerAt)
                          ? 'bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 shadow-lg shadow-rose-500/30 ring-4 ring-rose-500/20'
                          : partnerStories.length > 0
                          ? 'bg-zinc-400 dark:bg-zinc-600'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <div className="h-full w-full rounded-full p-[3px] nx-card flex items-center justify-center overflow-hidden">
                        <div className="h-full w-full rounded-full nx-subtle flex items-center justify-center overflow-hidden">
                          {partner.avatarUrl ? (
                            <img src={partner.avatarUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-base sm:text-lg font-bold nx-accent-text">
                              {(partner.displayName || partner.username || '?').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                    {partnerStories.some((s) => !s.viewedByPartnerAt) && (
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold shadow-md animate-bounce">
                        NEW
                      </span>
                    )}
                  </div>
                  <div className="text-center max-w-[96px]">
                    <div className="text-xs font-semibold truncate">{partner.displayName}</div>
                    <div className="text-[10px] nx-text-muted">
                      {partnerStories.some((s) => !s.viewedByPartnerAt)
                        ? 'Unwatched!'
                        : partnerStories.length > 0
                        ? `${partnerStories.length} viewed`
                        : 'No story'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Explore Nexus Navigation Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm sm:text-base font-semibold tracking-tight">
                  Explore Nexus
                </h2>
              </div>
              <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400">
                Your personal space, organised beautifully.
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              {navCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onNavigate(card.id)}
                    className="group relative text-left rounded-3xl border nx-card-interactive p-4 sm:p-5 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between gap-4 min-h-[136px] sm:min-h-[152px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="h-12 w-12 rounded-2xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Icon className="h-6 w-6" />
                      </div>
                      {card.badge && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-medium">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          {card.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm sm:text-base truncate">
                          {card.label}
                        </div>
                        <div className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                          {card.desc}
                        </div>
                      </div>
                      <span className="h-7 w-7 rounded-full nx-accent-pill flex items-center justify-center shrink-0 transition-colors">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* Floating Notes Preview Card */}
              <div className="rounded-3xl border nx-card p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-[136px] sm:min-h-[152px]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:nx-accent-text">
                    <StickyNote className="h-4 w-4" />
                    Floating Note
                  </span>
                </div>
                <div className="rounded-2xl bg-gradient-to-br from-violet-500/15 to-indigo-500/15 border border-violet-500/20 px-3 py-2.5 text-xs text-zinc-700 dark:text-violet-100 italic line-clamp-2">
                  {notePreview || 'Tap to leave a quick sticky note... ♡'}
                </div>
                <button
                  type="button"
                  onClick={openFloatingNotes}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full nx-accent-pill hover:opacity-90 text-xs font-medium transition-colors"
                >
                  View All Notes
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
            </>
          )}
        </div>

        {/* Right / Secondary Widgets Column */}
        <div className={`${
          layout === 'minimal' || layout === 'pocket'
            ? 'col-span-1'
            : layout === 'split'
              ? 'lg:col-span-5 order-1'
              : layout === 'righthand'
                ? 'lg:col-span-4 order-1'
                : layout === 'bento'
                  ? 'lg:col-span-5'
                  : 'lg:col-span-4'
        } space-y-4`}>
          {/* Compact Shared Status & Mood Card */}
          <div className="rounded-3xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/10 via-[var(--nx-surface)] to-indigo-500/10 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-7 w-7 rounded-xl bg-gradient-to-tr from-fuchsia-500 to-indigo-500 text-white flex items-center justify-center shadow-xs">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <h3 className="text-sm font-bold tracking-tight">Live Mood &amp; Vibe</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('together')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full nx-accent-pill text-[11px] font-semibold"
              >
                Together
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-gradient-to-r from-violet-500/15 via-fuchsia-500/10 to-rose-500/15 border border-fuchsia-500/25 shadow-inner">
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-fuchsia-500 to-violet-600 text-white flex items-center justify-center text-2xl shrink-0 shadow-md animate-pulse">
                {partnerStatus?.moodEmoji || '💜'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-bold truncate">
                    {partner ? partner.displayName : 'Together, always ♡'}
                  </p>
                  {partner?.isOnline && !partner?.presenceHidden && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                  )}
                </div>
                <p className="text-xs font-medium nx-accent-text truncate mt-0.5">
                  {partnerStatus?.moodLabel
                    ? `Feeling ${partnerStatus.moodLabel}`
                    : partner?.isOnline && !partner?.presenceHidden
                    ? 'Online right now'
                    : 'Connected in your private space'}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <Smile className="h-3.5 w-3.5 text-fuchsia-500" />
                  Set Your Mood
                </span>
                {myStatus?.moodEmoji && (
                  <span className="px-2.5 py-0.5 rounded-full nx-accent-bg text-[11px] font-semibold shadow-xs">
                    {myStatus.moodEmoji} {myStatus.moodLabel}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-6 gap-2">
                {QUICK_MOODS.map((m) => {
                  const selected = myStatus?.moodEmoji === m.emoji;
                  return (
                    <button
                      key={m.label}
                      type="button"
                      disabled={savingMood}
                      onClick={() => handleQuickMood(m.emoji, m.label)}
                      title={m.label}
                      className={`py-2 rounded-2xl text-xl transition-all ${
                        selected
                          ? 'nx-accent-bg ring-2 ring-fuchsia-400 scale-110 shadow-md'
                          : 'nx-subtle border border-[var(--nx-border)] hover:scale-105 hover:border-fuchsia-400/50'
                      }`}
                    >
                      {m.emoji}
                    </button>
                  );
                })}
              </div>
              <form onSubmit={handleCustomStatusSubmit} className="flex gap-2 pt-1">
                <input
                  type="text"
                  maxLength={40}
                  value={customMoodText}
                  onChange={(e) => setCustomMoodText(e.target.value)}
                  placeholder="Share a custom vibe or thought..."
                  className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-fuchsia-400"
                />
                <button
                  type="submit"
                  disabled={!customMoodText.trim() || savingMood}
                  className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50 shadow-xs"
                >
                  Set
                </button>
              </form>
            </div>
          </div>

          {/* Upcoming Important Dates */}
          <div className="rounded-3xl border nx-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-pink-500" />
                <h3 className="text-sm font-semibold">Upcoming</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('together')}
                className="inline-flex items-center gap-1 text-xs font-medium nx-accent-text hover:nx-accent-text"
              >
                See all
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {upcomingDate ? (
              <div className="rounded-2xl bg-gradient-to-r from-violet-600/20 to-pink-600/15 border border-violet-500/25 p-3.5 flex items-center gap-3">
                <Heart className="h-6 w-6 text-pink-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{upcomingDate.title}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-300">
                    {upcomingDate.daysLeft === 0
                      ? 'Today!'
                      : `in ${upcomingDate.daysLeft} day${upcomingDate.daysLeft === 1 ? '' : 's'}`}
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('together')}
                className="w-full text-left rounded-2xl nx-subtle border border-dashed border-zinc-300 dark:border-violet-800/60 p-3.5 hover:border-violet-500 transition-colors"
              >
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  Add an anniversary or special date ♡
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Keep track of important milestones together
                </p>
              </button>
            )}
          </div>

          {/* Quick Actions */}
          <div className="rounded-3xl border nx-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 mb-1">
              <Zap className="h-4 w-4 nx-accent-text" />
              <h3 className="text-sm font-semibold">Quick Actions</h3>
            </div>

            {[
              { label: 'Write a Note', action: openFloatingNotes },
              { label: 'Open Chat', action: () => onNavigate('chat') },
              { label: 'Add to Bucket List', action: () => onNavigate('plans') },
              { label: 'Browse Shared Media', action: () => onNavigate('collections') }
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl nx-subtle hover:bg-violet-500/15 text-xs font-medium transition-colors"
              >
                <span>{item.label}</span>
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {showStatusCreator && (
        <StatusCreatorModal
          onPublish={handlePublishStory}
          onClose={() => setShowStatusCreator(false)}
        />
      )}

      {viewerTarget && (
        <StatusViewerModal
          stories={viewerTarget === 'mine' ? myStories : partnerStories}
          authorName={partner?.displayName || 'Partner'}
          isMine={viewerTarget === 'mine'}
          onMarkViewed={handleMarkStoryViewed}
          onDeleteStory={handleDeleteStory}
          onClose={() => setViewerTarget(null)}
        />
      )}
    </div>
  );
}
