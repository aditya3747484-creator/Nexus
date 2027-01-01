import { useEffect, useState, useCallback } from 'react';
import {
  MessageSquare,
  Phone,
  Video,
  Images,
  Disc3,
  Tv,
  Film,
  Sparkles,
  Heart,
  Calendar,
  Cloud,
  Gamepad2,
  ShieldCheck,
  Settings,
  Plus,
  ChevronRight,
  Megaphone,
  Wifi,
  WifiOff,
  Compass
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getSocket } from '../utils/socket.js';
import { subscribeServerStatus, getServerStatus } from '../utils/serverHealth.js';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';
import { HubBuzzerToggle, ChatBuzzerButton } from './BuzzerOverlay.jsx';
import { nexcallManager } from '../utils/nexcallManager.js';
import { loadStudioPrefs, subscribeStudioPrefs } from '../utils/uiExperience.js';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Late night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}

function getDateLabel() {
  return new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export default function StudioHome({ currentUser, onNavigate }) {
  const [studioPrefs, setStudioPrefs] = useState(() => loadStudioPrefs());
  const [partner, setPartner] = useState(null);
  const [stories, setStories] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [serverOnline, setServerOnline] = useState(() => getServerStatus().online);
  const [showCreator, setShowCreator] = useState(false);
  const [viewerData, setViewerData] = useState(null);

  useEffect(() => subscribeStudioPrefs(setStudioPrefs), []);
  useEffect(() => subscribeServerStatus((s) => setServerOnline(Boolean(s?.online))), []);

  const loadData = useCallback(async () => {
    try {
      const [boot, st, ann] = await Promise.all([
        apiFetch('/api/messages/partner').catch(() => null),
        apiFetch('/api/status').catch(() => null),
        apiFetch('/api/space/announcements').catch(() => null)
      ]);
      if (boot?.partner) setPartner(boot.partner);
      if (Array.isArray(st?.statuses)) setStories(st.statuses);
      else if (Array.isArray(st?.stories)) setStories(st.stories);
      if (Array.isArray(ann?.announcements)) setAnnouncements(ann.announcements);
    } catch {
      // keep existing UI calm offline
    }
  }, []);

  useEffect(() => {
    loadData();
    const sock = getSocket();
    if (!sock) return undefined;
    const onPresence = (p) => {
      if (!p) return;
      setPartner((prev) => (prev && (!p.userId || p.userId === prev.id) ? { ...prev, online: Boolean(p.online), isOnline: Boolean(p.online) } : prev));
    };
    const onStatus = () => loadData();
    sock.on('presence:update', onPresence);
    sock.on('status:created', onStatus);
    sock.on('status:deleted', onStatus);
    return () => {
      sock.off('presence:update', onPresence);
      sock.off('status:created', onStatus);
      sock.off('status:deleted', onStatus);
    };
  }, [loadData]);

  const partnerOnline = Boolean(partner?.online || partner?.isOnline);
  const partnerName = partner?.displayName || partner?.username || 'Your Space';
  const myInitial = (currentUser?.displayName || currentUser?.username || 'N').slice(0, 2).toUpperCase();
  const partnerInitial = (partnerName || 'P').slice(0, 2).toUpperCase();
  const latestAnn = announcements[0] || null;

  const isEditorial = studioPrefs.preset === 'editorial';
  const isPulse = studioPrefs.preset === 'pulse';
  const isAurora = studioPrefs.preset === 'aurora';

  const quickApps = [
    { id: 'gallery', label: 'Gallery', sub: 'Photos & PDFs', icon: Images, tint: 'from-emerald-500/25 to-teal-500/10 text-emerald-400' },
    { id: 'music', label: 'NexTune', sub: 'Music stream', icon: Disc3, tint: 'from-violet-500/25 to-fuchsia-500/10 text-violet-400' },
    { id: 'nextube', label: 'Nextube', sub: 'Videos', icon: Tv, tint: 'from-rose-500/25 to-orange-500/10 text-rose-400' },
    { id: 'nexai', label: 'NexAI', sub: 'Assistant', icon: Sparkles, tint: 'from-sky-500/25 to-indigo-500/10 text-sky-400' },
    { id: 'reels', label: 'Reels', sub: 'Short clips', icon: Film, tint: 'from-pink-500/25 to-rose-500/10 text-pink-400' },
    { id: 'together', label: 'Together', sub: 'Shared hub', icon: Heart, tint: 'from-red-500/25 to-pink-500/10 text-red-400' },
    { id: 'journey', label: 'Journey', sub: 'Memories', icon: Calendar, tint: 'from-amber-500/25 to-orange-500/10 text-amber-400' },
    { id: 'cloud-files', label: 'Cloud Files', sub: '10 GB B2', icon: Cloud, tint: 'from-cyan-500/25 to-sky-500/10 text-cyan-400' },
    { id: 'games', label: 'Games', sub: 'Play now', icon: Gamepad2, tint: 'from-indigo-500/25 to-purple-500/10 text-indigo-400' },
    { id: 'jellyfin', label: 'Jellyfin', sub: 'Media server', icon: Compass, tint: 'from-blue-500/25 to-indigo-500/10 text-blue-400' }
  ];

  const myStories = stories.filter((s) => s.userId === currentUser?.id || s.user_id === currentUser?.id);
  const partnerStories = stories.filter((s) => s.userId !== currentUser?.id && s.user_id !== currentUser?.id);

  const handleCall = (video) => {
    try {
      if (partner?.id) {
        nexcallManager.startCall({ targetUserId: partner.id, video });
      }
      onNavigate('calls');
    } catch {
      onNavigate('calls');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 pt-4 pb-24 md:px-8 md:py-7">
      <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
        {/* Top Greeting Row */}
        <header className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-widest nx-text-muted">
              {getDateLabel()}
            </div>
            <h1 className={`text-2xl sm:text-3xl font-bold tracking-tight truncate mt-0.5 ${isEditorial ? 'font-serif font-semibold' : ''}`}>
              {getGreeting()}, {currentUser?.displayName || currentUser?.username}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                serverOnline
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
              }`}
            >
              {serverOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span className="hidden sm:inline">{serverOnline ? 'Connected' : 'Relay / Secondary'}</span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              aria-label="Open Settings"
              className="h-9 w-9 rounded-full border border-[var(--nx-border)] nx-card flex items-center justify-center hover:scale-105 transition-transform"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Bento Hero Grid: Partner Spotlight + Quick Chat/Call Actions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
          <div
            className={`lg:col-span-7 nx-card border p-5 sm:p-6 flex flex-col justify-between gap-5 relative overflow-hidden ${
              isAurora ? 'backdrop-blur-xl' : ''
            } ${isPulse ? 'ring-1 ring-cyan-400/20' : ''}`}
          >
            {isAurora && (
              <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-violet-500/20 blur-3xl" />
            )}
            <div className="flex items-center justify-between gap-3 relative z-10">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <div className="h-14 w-14 rounded-2xl nx-accent-bg flex items-center justify-center text-lg font-bold shadow-md">
                    {partnerInitial}
                  </div>
                  <span
                    className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[var(--nx-card)] ${
                      partnerOnline ? 'bg-emerald-400' : 'bg-zinc-500'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-lg font-bold truncate leading-tight">{partnerName}</div>
                  <div className="text-xs nx-text-muted mt-0.5 flex items-center gap-1.5">
                    <span>{partnerOnline ? 'Online now' : 'Away'}</span>
                    {partner?.mood ? <span>· {partner.mood}</span> : null}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-[11px] font-medium nx-text-muted hover:text-[var(--nx-text)] inline-flex items-center gap-0.5 shrink-0"
              >
                Activity <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 relative z-10">
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="py-2.5 px-3 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
              >
                <MessageSquare className="h-4 w-4" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => handleCall(false)}
                className="py-2.5 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[var(--nx-border-strong)] active:scale-[0.98]"
              >
                <Phone className="h-4 w-4" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => handleCall(true)}
                className="py-2.5 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[var(--nx-border-strong)] active:scale-[0.98]"
              >
                <Video className="h-4 w-4" />
                <span>Video</span>
              </button>
            </div>
          </div>

          {/* Right Card: 24-Hour Stories Strip (clean & uncluttered) */}
          <div className="lg:col-span-5 nx-card border p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider nx-text-muted">24-Hour Stories</h2>
              <button
                type="button"
                onClick={() => setShowCreator(true)}
                className="text-xs font-semibold text-[var(--nx-accent)] inline-flex items-center gap-1 hover:opacity-80"
              >
                <Plus className="h-3.5 w-3.5" /> Post
              </button>
            </div>
            <div className="flex items-center gap-3 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => (myStories.length ? setViewerData({ title: 'Your Story', items: myStories }) : setShowCreator(true))}
                className="flex flex-col items-center gap-1.5 shrink-0"
              >
                <span className={`relative h-14 w-14 rounded-full p-0.5 flex items-center justify-center ${
                  myStories.length ? 'bg-gradient-to-tr from-indigo-500 to-cyan-400' : 'border-2 border-dashed border-[var(--nx-border-strong)]'
                }`}>
                  <span className="h-full w-full rounded-full nx-surface flex items-center justify-center text-sm font-bold">
                    {myInitial}
                  </span>
                  {!myStories.length && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center">
                      <Plus className="h-3 w-3" />
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-medium">You</span>
              </button>

              {partner && (
                <button
                  type="button"
                  onClick={() => partnerStories.length && setViewerData({ title: partnerName, items: partnerStories })}
                  className={`flex flex-col items-center gap-1.5 shrink-0 ${partnerStories.length ? '' : 'opacity-65'}`}
                >
                  <span className={`h-14 w-14 rounded-full p-0.5 flex items-center justify-center ${
                    partnerStories.length ? 'bg-gradient-to-tr from-pink-500 to-amber-400' : 'border border-[var(--nx-border)]'
                  }`}>
                    <span className="h-full w-full rounded-full nx-surface flex items-center justify-center text-sm font-bold">
                      {partnerInitial}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium truncate max-w-[64px]">{partnerName}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Hub Buzzer Arm/Disarm Toggle */}
        <div className="flex items-center justify-end gap-2">
          <HubBuzzerToggle />
          <ChatBuzzerButton />
        </div>

        {/* Latest Announcement Pill (only shown when present) */}
        {latestAnn && (
          <div className="nx-card border px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Megaphone className="h-4 w-4 text-[var(--nx-accent)] shrink-0" />
              <span className="text-xs font-medium truncate">
                {latestAnn.title || latestAnn.body || 'New announcement'}
              </span>
            </div>
            <span className="text-[10px] nx-text-muted shrink-0 uppercase tracking-wider">Update</span>
          </div>
        )}

        {/* Redesigned Bento App Launcher Grid */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider nx-text-muted">Your Ecosystem</h2>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="text-xs font-medium nx-text-muted hover:text-[var(--nx-text)] inline-flex items-center gap-1"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Security
            </button>
          </div>

          <div className={`grid gap-2.5 sm:gap-3 ${
            isEditorial
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
          }`}>
            {quickApps.map((app) => {
              const Icon = app.icon;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onNavigate(app.id)}
                  className={`group text-left nx-card border p-3.5 sm:p-4 flex flex-col justify-between gap-3 hover:border-[var(--nx-border-strong)] active:scale-[0.98] transition-all ${
                    isEditorial ? 'min-h-[96px]' : 'min-h-[104px]'
                  }`}
                >
                  <div className={`h-10 w-10 rounded-xl bg-gradient-to-br ${app.tint} flex items-center justify-center group-hover:scale-105 transition-transform`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate leading-tight">{app.label}</div>
                    <div className="text-[11px] nx-text-muted truncate mt-0.5">{app.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {showCreator && (
        <StatusCreatorModal
          currentUser={currentUser}
          onClose={() => setShowCreator(false)}
          onCreated={() => {
            setShowCreator(false);
            loadData();
          }}
        />
      )}

      {viewerData && (
        <StatusViewerModal
          title={viewerData.title}
          items={viewerData.items}
          onClose={() => setViewerData(null)}
        />
      )}
    </div>
  );
}
