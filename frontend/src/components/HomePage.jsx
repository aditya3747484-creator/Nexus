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
  Phone,
  Video,
  Disc3,
  Tv,
  Eye
} from 'lucide-react';
import { getSocket } from '../utils/socket.js';
import { apiFetch } from '../api/client.js';
import { APP_VERSION } from '../utils/appVersion.js';
import { subscribeServerStatus, checkServerHealthNow, getServerStatus } from '../utils/serverHealth.js';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';
import { HubBuzzerToggle } from './BuzzerOverlay.jsx';
import { nexcallManager } from '../utils/nexcallManager.js';
import MoodDropdown from './MoodDropdown.jsx';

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
  const [isSecondary, setIsSecondary] = useState(Boolean(getServerStatus().isSecondary));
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
      if (isPagesHost && !new URLSearchParams(window.location.search).has('stay')) {
        // On Cloudflare Pages: if Fedora wakes up and routing is not forced to secondary, redirect automatically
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
            if (d?.status === 'ok' && d?.secondaryRouting?.routingMode !== 'secondary') {
              window.location.replace(`https://fedora.tailb01a30.ts.net:8443${window.location.pathname}${window.location.search}`);
              return;
            }
          }
        } catch {
          // Fedora still unreachable — fall through to Secondary / Relay check
        } finally {
          clearTimeout(t);
        }
      }

      const st = getServerStatus();
      if (active) {
        setConnMode(st.mode);
        setIsSecondary(Boolean(st.isSecondary));
      }
    };

    const unsubHealth = subscribeServerStatus((st) => {
      if (active) {
        setConnMode(st.mode);
        setIsSecondary(Boolean(st.isSecondary));
      }
    });
    checkHealth();

    const onBrowserOnline = () => checkServerHealthNow().catch(() => {});
    const onBrowserOffline = () => setConnMode('offline');
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkServerHealthNow().catch(() => {});
    };
    window.addEventListener('online', onBrowserOnline);
    window.addEventListener('offline', onBrowserOffline);
    document.addEventListener('visibilitychange', onVisible);

    const socket = getSocket();
    if (socket.connected) setConnMode('online');
    const onConnect = () => {
      const st = getServerStatus();
      setConnMode(st.mode || 'online');
      setIsSecondary(Boolean(st.isSecondary));
    };
    const onDisconnect = (reason) => {
      if (reason === 'io client disconnect') return;
      const st = getServerStatus();
      setConnMode(st.mode);
      setIsSecondary(Boolean(st.isSecondary));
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
    socket.on('status:story_reacted', ({ storyId, partnerReaction, partnerReactedAt, viewedByPartnerAt }) => {
      const patch = (s) => (s.id === storyId ? { ...s, partnerReaction, partnerReactedAt, viewedByPartnerAt: viewedByPartnerAt || s.viewedByPartnerAt } : s);
      setMyStories((prev) => prev.map(patch));
      setPartnerStories((prev) => prev.map(patch));
    });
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

  const mediaShelf = [
    { id: 'nexai', label: 'NexAI', desc: 'Cloud AI', icon: Sparkles, grad: 'from-violet-500 to-fuchsia-500', badge: 'Cloud' },
    { id: 'music', label: 'NexTune', desc: 'Music sync', icon: Disc3, grad: 'from-rose-500 to-amber-500' },
    { id: 'nextube', label: 'Nextube', desc: 'Watch together', icon: Tv, grad: 'from-red-500 to-rose-600' },
    { id: 'jellyfin', label: 'Jellyfin', desc: newJellyfinItem ? `New: ${newJellyfinItem}` : 'Movies & TV', icon: Film, grad: 'from-indigo-500 to-blue-600', badge: newJellyfinItem ? 'New' : null },
    { id: 'games', label: 'Games', desc: 'Play together', icon: Gamepad2, grad: 'from-pink-500 to-purple-600' }
  ];

  const spaceRows = [
    ...(currentUser?.activityAllowed
      ? [{ id: 'activity', label: 'Partner Activity', desc: 'Live app status & Disguised mode indicator', icon: Eye, color: 'text-cyan-500 bg-cyan-500/10' }]
      : []),
    { id: 'together', label: 'Together', desc: 'Journey, journal & shared moments', icon: Heart, color: 'text-rose-500 bg-rose-500/10' },
    { id: 'plans', label: 'Plans & To-Do', desc: 'Trips, dates & future milestones', icon: Calendar, color: 'text-amber-500 bg-amber-500/10' },
    { id: 'collections', label: 'Collections', desc: 'Saved links, YouTube & favourite messages', icon: LayoutGrid, color: 'text-sky-500 bg-sky-500/10' },
    { id: 'calls', label: 'NexCall History', desc: 'Encrypted voice & video call logs', icon: Phone, color: 'text-emerald-500 bg-emerald-500/10' },
    { id: 'cloud-files', label: 'Cloud Files (B2)', desc: 'Account-wise 10 GB Backblaze B2 drive', icon: Cloud, color: 'text-sky-400 bg-sky-500/10' },
    { id: 'nextcloud', label: 'Nextcloud Drive', desc: 'Private cloud files & backups', icon: Cloud, color: 'text-cyan-500 bg-cyan-500/10' },
    { id: 'admin-chat', label: 'Admin Support', desc: 'Direct requests & system chat', icon: Shield, color: 'text-indigo-500 bg-indigo-500/10' },
    { id: 'settings', label: 'Settings & Privacy', desc: 'Themes, layouts, E2EE & disguise', icon: Settings, color: 'text-zinc-500 bg-zinc-500/10' }
  ];

  const hasUnreadAnn = announcements.some((a) => Number(a.id) > lastSeenAnnId);
  const unreadAnnCountLocal = announcements.filter((a) => Number(a.id) > lastSeenAnnId).length;
  const markAnnouncementsRead = () => {
    setHubTab('announcements');
    const maxId = announcements.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
    if (maxId > lastSeenAnnId) {
      setLastSeenAnnId(maxId);
      try { localStorage.setItem(`nexus_last_seen_ann_${currentUser.id}`, String(maxId)); } catch {}
      window.dispatchEvent(new CustomEvent('nexus:announcements-seen', { detail: { maxId } }));
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden nx-bg">
      <div className={`mx-auto p-3.5 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 ${
        layout === 'macos' || layout === 'minimal' || layout === 'pocket' ? 'pb-24 ' : ''
      }${
        layout === 'minimal'
          ? 'max-w-3xl'
          : layout === 'pocket'
            ? 'max-w-xl'
            : 'max-w-6xl'
      }`}>
        {/* 1. Editorial Header Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-2 border-b border-[var(--nx-border)]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                  connMode === 'online'
                    ? isSecondary
                      ? 'bg-violet-500/15 text-violet-400 border-violet-500/30'
                      : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25'
                    : connMode === 'relay'
                    ? 'bg-sky-500/10 text-sky-400 border-sky-500/25'
                    : 'bg-amber-500/10 text-amber-500 border-amber-500/25'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connMode === 'online'
                      ? isSecondary
                        ? 'bg-violet-400 animate-pulse'
                        : 'bg-emerald-500 animate-pulse'
                      : connMode === 'relay'
                        ? 'bg-sky-400 animate-pulse'
                        : 'bg-amber-500'
                  }`}
                />
                {connMode === 'online'
                  ? isSecondary
                    ? 'Fedora Secondary'
                    : 'Fedora Online'
                  : connMode === 'relay'
                    ? 'Cloud Relay'
                    : 'Offline'}
              </span>
              <span className="text-[11px] nx-text-muted font-medium">Nexus v{APP_VERSION}</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight leading-snug break-words">
              Welcome back, {currentUser.displayName || currentUser.username} ♡
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            {currentUser?.activityAllowed && (
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-400 text-xs font-semibold hover:bg-cyan-500/25 transition-colors"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Live Monitor</span>
              </button>
            )}
            <HubBuzzerToggle />
            <div className="grid grid-cols-2 sm:inline-flex flex-1 sm:flex-initial sm:w-auto items-center gap-1 p-1 rounded-2xl border border-[var(--nx-border)] nx-card">
              <button
                type="button"
                onClick={() => setHubTab('overview')}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  hubTab === 'overview' ? 'nx-accent-bg shadow-xs' : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Hub</span>
              </button>
              <button
                type="button"
                onClick={markAnnouncementsRead}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  hubTab === 'announcements' ? 'nx-accent-bg shadow-xs' : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                {hasUnreadAnn ? <AlertCircle className="h-3.5 w-3.5 text-rose-500 animate-pulse" /> : <Megaphone className="h-3.5 w-3.5" />}
                <span>Updates</span>
                {announcements.length > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${hasUnreadAnn ? 'bg-rose-500 text-white' : 'bg-black/15 dark:bg-white/15'}`}>
                    {hasUnreadAnn ? unreadAnnCountLocal : announcements.length}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Urgent / Pinned Announcement Ribbon */}
        {hubTab === 'overview' && announcements.length > 0 && (announcements[0].isPinned || announcements[0].priority === 'urgent' || Number(announcements[0].id) > lastSeenAnnId) && (
          <button
            type="button"
            onClick={markAnnouncementsRead}
            className="w-full text-left rounded-2xl border border-[var(--nx-accent)]/35 nx-card px-4 py-3 flex items-center justify-between gap-3 hover:border-[var(--nx-accent)] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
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
                  <article key={a.id} className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-4 space-y-2 min-w-0 overflow-hidden">
                    <div className="flex flex-wrap items-center gap-2">
                      {a.isPinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          <Pin className="h-2.5 w-2.5" />
                          PINNED
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        a.priority === 'urgent' ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        : a.priority === 'important' ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                        : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      }`}>
                        {a.priority || 'normal'}
                      </span>
                      <h3 className="text-sm font-bold break-words [overflow-wrap:anywhere]">{a.title}</h3>
                    </div>
                    <p className="text-xs sm:text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{a.body}</p>
                    <div className="text-[11px] nx-text-muted pt-1">
                      Posted by {a.authorName || a.authorUsername || 'Admin'} ·{' '}
                      {new Date(a.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* 2. Partner Spotlight & 24-Hour Stories Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
              {/* Partner Connect Hero */}
              <div className="lg:col-span-7 relative overflow-hidden rounded-2xl sm:rounded-3xl nx-banner border p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5 shadow-md">
                <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[var(--nx-accent)] opacity-15 blur-3xl" />
                <div className="relative z-10 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="h-14 w-14 rounded-2xl nx-accent-bg flex items-center justify-center text-2xl shrink-0 shadow-md">
                      {partnerStatus?.moodEmoji || '💜'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base sm:text-lg font-bold truncate">
                          {partner ? partner.displayName : 'Your Private Space'}
                        </h2>
                        {partner?.isOnline && !partner?.presenceHidden && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-semibold">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            Online
                          </span>
                        )}
                      </div>
                      <p className="text-xs nx-banner-sub truncate mt-0.5">
                        {partnerStatus?.moodLabel
                          ? `Feeling ${partnerStatus.moodLabel}`
                          : partner?.isOnline && !partner?.presenceHidden
                          ? 'Active right now · Ready to connect'
                          : 'Messages & calls sync automatically'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('chat')}
                    className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 rounded-2xl nx-accent-bg text-xs font-bold shadow-sm hover:opacity-95 transition-opacity"
                  >
                    <MessageSquare className="h-4 w-4" />
                    Open Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('calls')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl border border-white/15 hover:bg-white/10 text-xs font-medium transition-colors sm:order-4"
                  >
                    <Phone className="h-3.5 w-3.5 opacity-75 sm:hidden" />
                    Call Logs
                  </button>
                  {partner?.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => nexcallManager.startCall({ partner, callType: 'audio', conversationId: 'direct' })}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/25 text-xs font-semibold transition-colors sm:order-2"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Voice Call
                      </button>
                      <button
                        type="button"
                        onClick={() => nexcallManager.startCall({ partner, callType: 'video', conversationId: 'direct' })}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/25 text-xs font-semibold transition-colors sm:order-3"
                      >
                        <Video className="h-3.5 w-3.5" />
                        Video Call
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* 24-Hour Stories Strip */}
              <div className="lg:col-span-5 rounded-2xl sm:rounded-3xl border nx-card p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 nx-accent-text" />
                    <h2 className="text-sm font-semibold">24-Hour Stories</h2>
                    {partnerStories.some((s) => !s.viewedByPartnerAt) && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold animate-pulse">
                        NEW
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStatusCreator(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full nx-accent-pill text-[11px] font-semibold"
                  >
                    <Plus className="h-3 w-3" />
                    Post
                  </button>
                </div>

                <div data-no-tab-swipe="true" className="grid grid-cols-2 sm:flex items-center gap-3 sm:gap-6 pb-1">
                  {/* My Story */}
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 sm:shrink-0">
                    <div className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (myStories.length > 0) setViewerTarget('mine');
                          else setShowStatusCreator(true);
                        }}
                        className={`h-full w-full rounded-full p-[2.5px] transition-transform hover:scale-105 ${
                          myStories.length > 0 ? 'bg-gradient-to-tr from-indigo-500 via-violet-500 to-fuchsia-500' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      >
                        <div className="h-full w-full rounded-full p-[2px] nx-card flex items-center justify-center overflow-hidden">
                          <div className="h-full w-full rounded-full nx-subtle flex items-center justify-center overflow-hidden">
                            {currentUser.avatarUrl ? (
                              <img src={currentUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="text-sm font-bold nx-accent-text">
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
                        className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-full nx-accent-bg border-2 border-[var(--nx-surface)] flex items-center justify-center shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div>
                      <div className="text-xs font-semibold">Your Story</div>
                      <div className="text-[11px] nx-text-muted">{myStories.length > 0 ? `${myStories.length} active` : 'Tap to post'}</div>
                    </div>
                  </div>

                  {/* Partner Story */}
                  {partner && (
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 sm:shrink-0">
                      <button
                        type="button"
                        disabled={partnerStories.length === 0}
                        onClick={() => setViewerTarget('partner')}
                        className={`h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-full p-[2.5px] transition-transform hover:scale-105 disabled:opacity-60 ${
                          partnerStories.some((s) => !s.viewedByPartnerAt)
                            ? 'bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 ring-2 ring-rose-500/25'
                            : partnerStories.length > 0 ? 'bg-zinc-400 dark:bg-zinc-600' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      >
                        <div className="h-full w-full rounded-full p-[2px] nx-card flex items-center justify-center overflow-hidden">
                          <div className="h-full w-full rounded-full nx-subtle flex items-center justify-center overflow-hidden">
                            {partner.avatarUrl ? (
                              <img src={partner.avatarUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="text-sm font-bold nx-accent-text">
                                {(partner.displayName || partner.username || '?').slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <div className="min-w-0 max-w-[110px]">
                        <div className="text-xs font-semibold truncate">{partner.displayName}</div>
                        <div className="text-[11px] nx-text-muted">
                          {partnerStories.some((s) => !s.viewedByPartnerAt)
                            ? 'Unwatched!'
                            : partnerStories.length > 0 ? `${partnerStories.length} viewed` : 'No story'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Media, AI & Play Bento Showcase (Desktop only — lives in Phone Sidebar on mobile) */}
            <div className="hidden sm:block space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider nx-text-muted">
                  Media, AI &amp; Play
                </h2>
              </div>

              {/* Featured NexAI Card (Stacked full-width on Phone, horizontal on PC) */}
              <button
                type="button"
                onClick={() => onNavigate('nexai')}
                className="group w-full text-left rounded-2xl sm:rounded-3xl border nx-card-interactive p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:shadow-md transition-all"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl bg-gradient-to-tr from-cyan-500 via-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                    <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-bold leading-tight">NexAI · Cloud Assistant</span>
                      <span className="px-2 py-0.5 rounded-full nx-accent-pill text-[10px] font-bold">
                        Gemini &amp; Tools
                      </span>
                    </div>
                    <p className="text-xs nx-text-muted leading-relaxed">
                      Ask anything, play music &amp; videos, check server status, or start calls
                    </p>
                  </div>
                </div>
                <span className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl nx-accent-bg text-xs sm:text-[11px] font-semibold shrink-0">
                  Open NexAI
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>

              {/* 2x2 Mobile / 4-Col Desktop Media & Play Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {mediaShelf.filter((m) => m.id !== 'nexai').map((item) => {
                  const Icon = item.icon;
                  const hideOnMobile = item.id === 'music' || item.id === 'nextube';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className={`${hideOnMobile ? 'hidden sm:flex' : 'flex'} group text-left rounded-2xl border nx-card-interactive p-3.5 flex-col justify-between gap-2.5 hover:shadow-md transition-all`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className={`h-10 w-10 rounded-xl bg-gradient-to-tr ${item.grad} text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        {item.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-xs sm:text-sm font-bold leading-tight">{item.label}</div>
                        <div className="text-[11px] nx-text-muted leading-snug">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Two-Column Editorial Workspace: Grouped Space List + Live Vibe & Milestones */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
              {/* Left: Clean Grouped Directory (Desktop only — lives in Phone Sidebar on mobile) */}
              <div className={`hidden sm:block ${layout === 'split' ? 'lg:col-span-7 lg:order-2' : 'lg:col-span-7'} space-y-2.5`}>
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wider nx-text-muted">
                  Your Space &amp; Tools
                </h2>
                <div className="rounded-2xl sm:rounded-3xl border nx-card divide-y divide-[var(--nx-border)] overflow-hidden shadow-xs">
                  {spaceRows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => onNavigate(row.id)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${row.color}`}>
                            <Icon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{row.label}</div>
                            <div className="text-xs nx-text-muted truncate">{row.desc}</div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 nx-text-muted group-hover:translate-x-0.5 transition-transform shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Mood Setter + Unified Milestones & Notes */}
              <div className={`${layout === 'split' ? 'lg:col-span-5 lg:order-1' : 'lg:col-span-5'} space-y-5`}>
                {/* Mood & Vibe */}
                <div className="rounded-2xl sm:rounded-3xl border nx-card p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-sm font-bold">
                      <Smile className="h-4 w-4 text-fuchsia-500" />
                      Your Live Mood
                    </span>
                    {myStatus?.moodEmoji && (
                      <span className="px-2.5 py-0.5 rounded-full nx-accent-bg text-[11px] font-semibold">
                        {myStatus.moodEmoji} {myStatus.moodLabel}
                      </span>
                    )}
                  </div>
                  <MoodDropdown
                    valueEmoji={myStatus?.moodEmoji}
                    valueLabel={myStatus?.moodLabel}
                    disabled={savingMood}
                    onSelect={handleQuickMood}
                  />
                  <form onSubmit={handleCustomStatusSubmit} className="flex gap-2">
                    <input
                      type="text"
                      maxLength={40}
                      value={customMoodText}
                      onChange={(e) => setCustomMoodText(e.target.value)}
                      placeholder="Set a custom vibe..."
                      className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={!customMoodText.trim() || savingMood}
                      className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
                    >
                      Set
                    </button>
                  </form>
                </div>

                {/* Unified Upcoming Milestone & Floating Note Panel */}
                <div className="rounded-2xl sm:rounded-3xl border nx-card divide-y divide-[var(--nx-border)] overflow-hidden">
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Calendar className="h-3.5 w-3.5 text-pink-500" />
                        Upcoming Milestone
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('together')}
                        className="text-[11px] font-semibold nx-accent-text hover:underline"
                      >
                        Manage
                      </button>
                    </div>
                    {upcomingDate ? (
                      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-violet-600/15 to-pink-600/15 border border-pink-500/20 px-3.5 py-2.5">
                        <Heart className="h-5 w-5 text-pink-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{upcomingDate.title}</div>
                          <div className="text-[11px] nx-text-muted">
                            {upcomingDate.daysLeft === 0 ? 'Today!' : `in ${upcomingDate.daysLeft} day${upcomingDate.daysLeft === 1 ? '' : 's'}`}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate('together')}
                        className="w-full text-left rounded-2xl nx-subtle border border-dashed border-[var(--nx-border)] px-3.5 py-2.5 text-xs nx-text-muted hover:border-[var(--nx-accent)] transition-colors"
                      >
                        Add an anniversary or countdown date ♡
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <StickyNote className="h-3.5 w-3.5 text-violet-500" />
                        Floating Note
                      </span>
                      <button
                        type="button"
                        onClick={openFloatingNotes}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold nx-accent-text hover:underline"
                      >
                        Open Hub
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={openFloatingNotes}
                      className="w-full text-left rounded-2xl bg-gradient-to-br from-violet-500/10 to-indigo-500/10 border border-violet-500/20 px-3.5 py-2.5 text-xs italic line-clamp-2 hover:border-violet-500/40 transition-colors"
                    >
                      {notePreview || 'Tap to leave a quick sticky note... ♡'}
                    </button>
                  </div>
                </div>

                {/* Compact Mobile Sidebar Hint */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-mobile-sidebar'))}
                  className="sm:hidden w-full flex items-center justify-between gap-2 px-4 py-3 rounded-2xl border border-[var(--nx-border)] nx-card text-xs font-semibold hover:border-[var(--nx-accent)] transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4 nx-accent-text" />
                    <span>All Apps &amp; Tools</span>
                  </span>
                  <span className="text-[11px] nx-text-muted flex items-center gap-1">
                    Open menu
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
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
