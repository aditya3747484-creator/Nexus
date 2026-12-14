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
  Disc3,
  Gamepad2,
  Plus,
  Film
} from 'lucide-react';
import { getSocket } from '../utils/socket.js';
import { apiFetch } from '../api/client.js';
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

export default function HomePage({ currentUser, onNavigate }) {
  const [partner, setPartner] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [partnerStatus, setPartnerStatus] = useState(null);
  const [savingMood, setSavingMood] = useState(false);
  const [notePreview, setNotePreview] = useState('');
  const [upcomingDate, setUpcomingDate] = useState(null);
  const [serverOnline, setServerOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [myStories, setMyStories] = useState([]);
  const [partnerStories, setPartnerStories] = useState([]);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewerTarget, setViewerTarget] = useState(null);
  const [customMoodText, setCustomMoodText] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch('/api/messages/partner').catch(() => ({ partner: null })),
      apiFetch('/api/status/live').catch(() => ({ mine: null, partner: null })),
      apiFetch('/api/status/stories').catch(() => ({ mine: [], partner: [] }))
    ]).then(([pRes, lRes, sRes]) => {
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
        if (active) setServerOnline(false);
        return;
      }
      try {
        await apiFetch('/api/health', { timeoutMs: 5000 });
        if (active) setServerOnline(true);
      } catch {
        if (active) setServerOnline(false);
      }
    };

    checkHealth();
    const healthTimer = setInterval(() => {
      if (document.visibilityState === 'visible') checkHealth();
    }, 15000);

    const onBrowserOnline = () => checkHealth();
    const onBrowserOffline = () => setServerOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkHealth();
    };
    window.addEventListener('online', onBrowserOnline);
    window.addEventListener('offline', onBrowserOffline);
    document.addEventListener('visibilitychange', onVisible);

    const socket = getSocket();
    const onConnect = () => setServerOnline(true);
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

    return () => {
      active = false;
      clearInterval(healthTimer);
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
      id: 'music',
      label: 'Music',
      desc: 'Shared songs & queue',
      icon: Disc3
    },
    {
      id: 'jellyfin',
      label: 'Jellyfin',
      desc: 'Movies, shows & media',
      icon: Film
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
      id: 'settings',
      label: 'Settings',
      desc: 'Personalise Nexus',
      icon: Settings
    }
  ];

  return (
    <div className="flex-1 overflow-y-auto nx-bg">
      <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        {/* Left / Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Theme-Adaptive Welcome Banner */}
          <div className="relative overflow-hidden rounded-3xl nx-banner border p-6 sm:p-8 shadow-lg">
            <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[var(--nx-accent)] opacity-15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 left-10 h-36 w-36 rounded-full bg-[var(--nx-accent)] opacity-10 blur-2xl" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[11px] sm:text-xs font-medium tracking-wider uppercase nx-banner-sub">
                  Your little corner, together ♡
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
                    serverOnline
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      serverOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                    }`}
                  />
                  {serverOnline ? 'Server Online' : 'Offline Mode'}
                </span>
                <span className="text-xs italic nx-banner-sub">
                  Always together ♡
                </span>
              </div>
            </div>
          </div>

          {/* Live 24-Hour Status Strip on Home */}
          <div className="rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">24-Hour Status</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusCreator(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full nx-accent-bg text-xs font-medium shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Post Status
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl nx-subtle border border-[var(--nx-border)]">
                <button
                  type="button"
                  onClick={() => {
                    if (myStories.length > 0) setViewerTarget('mine');
                    else setShowStatusCreator(true);
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <div
                    className={`h-11 w-11 rounded-full p-0.5 shrink-0 ${
                      myStories.length > 0 ? 'nx-accent-bg' : 'bg-zinc-300 dark:bg-zinc-700'
                    }`}
                  >
                    <div className="h-full w-full rounded-full nx-card flex items-center justify-center overflow-hidden">
                      {currentUser.avatarUrl ? (
                        <img src={currentUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold nx-accent-text">
                          {(currentUser.displayName || currentUser.username || '?').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">My Status</div>
                    <div className="text-[11px] nx-text-muted truncate">
                      {myStories.length > 0
                        ? `${myStories.length} active · Tap to view`
                        : 'Tap to share photo or note'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setShowStatusCreator(true)}
                  aria-label="Add status"
                  className="p-2 rounded-xl nx-accent-pill shrink-0"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {partner && (
                <button
                  type="button"
                  disabled={partnerStories.length === 0}
                  onClick={() => setViewerTarget('partner')}
                  className="flex items-center gap-3 p-2.5 rounded-2xl nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] transition-colors text-left disabled:opacity-65"
                >
                  <div
                    className={`h-11 w-11 rounded-full p-0.5 shrink-0 ${
                      partnerStories.some((s) => !s.viewedByPartnerAt)
                        ? 'bg-gradient-to-tr from-emerald-400 via-teal-500 to-sky-500'
                        : partnerStories.length > 0
                        ? 'bg-zinc-400 dark:bg-zinc-600'
                        : 'bg-zinc-300 dark:bg-zinc-700'
                    }`}
                  >
                    <div className="h-full w-full rounded-full nx-card flex items-center justify-center overflow-hidden">
                      {partner.avatarUrl ? (
                        <img src={partner.avatarUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold nx-accent-text">
                          {(partner.displayName || partner.username || '?').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{partner.displayName}</div>
                    <div className="text-[11px] nx-text-muted truncate">
                      {partnerStories.length > 0
                        ? `${partnerStories.length} update${partnerStories.length > 1 ? 's' : ''} · Tap to view`
                        : 'No active 24h status'}
                    </div>
                  </div>
                </button>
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
        </div>

        {/* Right / Secondary Widgets Column */}
        <div className="lg:col-span-4 space-y-4">
          {/* Compact Shared Status & Mood Card */}
          <div className="rounded-3xl border nx-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 nx-accent-text" />
                <h3 className="text-sm font-semibold">Our Status</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('together')}
                className="inline-flex items-center gap-1 text-xs font-medium nx-accent-text hover:nx-accent-text"
              >
                Change
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-2xl nx-subtle border border-zinc-200/70 dark:border-violet-900/30">
              <div className="h-11 w-11 rounded-full nx-accent-bg flex items-center justify-center text-lg shrink-0 shadow-sm">
                {partnerStatus?.moodEmoji || '💜'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">
                  {partner ? partner.displayName : 'Together, always ♡'}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {partnerStatus?.moodLabel
                    ? `Feeling ${partnerStatus.moodLabel}`
                    : partner?.isOnline && !partner?.presenceHidden
                    ? 'Online right now'
                    : 'Connected in your private space'}
                </p>
              </div>
            </div>

            <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  <Smile className="h-3.5 w-3.5 nx-accent-text" />
                  Your Mood
                </span>
                {myStatus?.moodEmoji && (
                  <span className="text-[11px] nx-accent-text font-medium">
                    {myStatus.moodEmoji} {myStatus.moodLabel}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5">
                {QUICK_MOODS.map((m) => {
                  const selected = myStatus?.moodEmoji === m.emoji;
                  return (
                    <button
                      key={m.label}
                      type="button"
                      disabled={savingMood}
                      onClick={() => handleQuickMood(m.emoji, m.label)}
                      title={m.label}
                      className={`flex-1 py-1.5 rounded-xl text-lg transition-all ${
                        selected
                          ? 'nx-accent-pill ring-1 ring-[var(--nx-accent)] scale-105'
                          : 'nx-subtle hover:bg-[var(--nx-accent-soft)]'
                      }`}
                    >
                      {m.emoji}
                    </button>
                  );
                })}
              </div>
              <form onSubmit={handleCustomStatusSubmit} className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  maxLength={40}
                  value={customMoodText}
                  onChange={(e) => setCustomMoodText(e.target.value)}
                  placeholder="Set a custom status note..."
                  className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs outline-none focus:border-[var(--nx-accent)]"
                />
                <button
                  type="submit"
                  disabled={!customMoodText.trim() || savingMood}
                  className="px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-50"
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
