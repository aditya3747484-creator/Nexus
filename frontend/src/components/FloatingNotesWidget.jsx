import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from '../utils/socket.js';
import {
  Heart,
  Pin,
  Plus,
  Trash2,
  X,
  Clock,
  Send,
  Pencil,
  Check,
  Music,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Disc3,
  StickyNote,
  Bell,
  ExternalLink,
  MessageSquare,
  Volume2,
  VolumeX,
  Upload,
  Eye,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { HubBuzzerToggle, ChatBuzzerButton } from './BuzzerOverlay.jsx';
import { getLocalQueue, removeFromLocalQueue, clearLocalQueue, subscribeLocalQueue } from '../utils/musicQueue.js';
import { resolveApiUrl } from '../utils/serverConfig.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from '../utils/e2ee.js';
import AddToPlaylistMenu from './AddToPlaylistMenu.jsx';
import { triggerEmojiBurst } from '../utils/emojiBurst.js';
import HubMascotAvatar, { HUB_EMOTIONS, HubSkinScreenFX, getHubSkinMeta, loadHubSkin, pickRandomEmotion } from './HubMascotSkins.jsx';

const EXPIRY_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
  { label: '12h', minutes: 720 },
  { label: 'Keep', minutes: null }
];

const NOTE_TAGS = ['Quick', 'Idea', 'Date', 'Reminder'];

function getScratchKey(userId) {
  return `nexus_floating_scratch_${userId}`;
}

function formatNoteTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function CatHubMascot({ playingWithBall = false, musicPlaying = false, anchorRef }) {
  const [gaze, setGaze] = useState({ x: 0, y: 0, tilt: 0 });
  const [action, setAction] = useState('idle'); // 'idle' | 'wave' | 'purr' | 'stretch'

  // Eyes & subtle head tilt follow the user's mouse cursor across the screen
  useEffect(() => {
    const onMove = (e) => {
      const el = anchorRef?.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 180);
      const nx = (dx / dist) * reach;
      const ny = (dy / dist) * reach;
      setGaze({
        x: nx * 1.45,
        y: ny * 1.05,
        tilt: nx * 6.5
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [anchorRef]);

  // Cycle cute autonomous actions while staying in place
  useEffect(() => {
    if (playingWithBall) {
      setAction('idle');
      return;
    }
    const sequence = ['idle', 'wave', 'idle', 'purr', 'idle', 'stretch'];
    let idx = 0;
    const timer = setInterval(() => {
      idx = (idx + 1) % sequence.length;
      setAction(sequence[idx]);
    }, 4200);
    return () => clearInterval(timer);
  }, [playingWithBall]);

  const isWaving = !playingWithBall && action === 'wave';
  const isPurring = !playingWithBall && action === 'purr';
  const isStretching = !playingWithBall && action === 'stretch';

  return (
    <span
      className={`relative inline-flex items-end justify-center select-none ${
        playingWithBall ? 'nx-cat-playing' : ''
      } ${isStretching ? 'nx-cat-stretch' : ''}`}
      style={{ width: 66, height: 62 }}
    >
      {/* Soft grounded shadow beneath the floating cat */}
      <span
        className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-10 h-2.5 rounded-full bg-black/35 blur-[3px]"
        aria-hidden="true"
      />

      {/* Tiny floating hearts while purring */}
      {isPurring && (
        <>
          <span className="nx-cat-purr-heart pointer-events-none absolute -top-1 left-3 text-[11px] text-rose-400 drop-shadow">♥</span>
          <span className="nx-cat-purr-heart delay-1 pointer-events-none absolute top-1 right-2 text-[9px] text-pink-300 drop-shadow">♥</span>
        </>
      )}

      {/* Subtle musical note when music is playing */}
      {musicPlaying && !playingWithBall && (
        <span className="nx-cat-purr-heart pointer-events-none absolute -top-1.5 right-3 text-[11px] text-emerald-300 drop-shadow">♪</span>
      )}

      <svg
        width="64"
        height="58"
        viewBox="0 0 64 58"
        fill="none"
        aria-hidden="true"
        className="overflow-visible drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
      >
        <defs>
          <linearGradient id="nxCatFur" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffaf3" />
            <stop offset="65%" stopColor="#fde6c4" />
            <stop offset="100%" stopColor="#f8c98a" />
          </linearGradient>
          <linearGradient id="nxCatStripe" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <radialGradient id="nxRedBallGrad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ff7b7b" />
            <stop offset="55%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#991b1b" />
          </radialGradient>
        </defs>

        {/* Swaying tail */}
        <path
          className="nx-cat-tail"
          d="M17 44 C5 42, 4 27, 11 22"
          stroke="url(#nxCatStripe)"
          strokeWidth="5.2"
          strokeLinecap="round"
        />

        {/* Body group with gentle breathing / stretch */}
        <g className="nx-cat-body-group">
          <ellipse cx="31" cy="42.5" rx="14.5" ry="11.2" fill="url(#nxCatFur)" stroke="#d97706" strokeWidth="1.5" />
          {/* Warm tabby patch */}
          <path d="M21 37 C23.5 34, 28 35, 27.5 40 C25 41.8, 21 41, 21 37Z" fill="#f59e0b" opacity="0.55" />
          {/* Soft cream belly */}
          <ellipse cx="31.5" cy="45" rx="7.8" ry="6.2" fill="#fffdf9" opacity="0.92" />

          {/* Glowing collar */}
          <path d="M20.5 34.5 Q31 39 41.5 34.5" stroke={musicPlaying ? '#10b981' : '#0ea5e9'} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="31" cy="37.6" r="2.6" fill={musicPlaying ? '#34d399' : '#38bdf8'} stroke="#ffffff" strokeWidth="0.9" />

          {/* Left paw */}
          <ellipse cx="24" cy="51.2" rx="4.2" ry="2.7" fill="#fffaf3" stroke="#d97706" strokeWidth="1.2" />

          {/* Right paw (waves in 'wave', bats ball in 'playingWithBall') */}
          <g className={playingWithBall ? 'nx-cat-paw-bat' : isWaving ? 'nx-cat-paw-wave' : ''}>
            <ellipse
              cx={playingWithBall ? 41.5 : 38}
              cy={playingWithBall ? 46.5 : 51.2}
              rx="4.2"
              ry="2.7"
              fill="#fffaf3"
              stroke="#d97706"
              strokeWidth="1.2"
            />
            {(playingWithBall || isWaving) && (
              <circle cx={playingWithBall ? 41.5 : 38} cy={playingWithBall ? 46.5 : 51.2} r="1.15" fill="#fda4af" />
            )}
          </g>
        </g>

        {/* Head group with cursor-tracking subtle tilt */}
        <g className="nx-cat-head-motion">
          <g
            style={{
              transform: `rotate(${playingWithBall ? 0 : gaze.tilt}deg)`,
              transformOrigin: '31px 32px',
              transition: 'transform 140ms ease-out'
            }}
          >
            {/* Left ear */}
            <g className="nx-cat-ear-l">
              <path d="M18.5 22 L15 7.5 L27.5 16 Z" fill="url(#nxCatFur)" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M18.8 19.2 L16.9 10.8 L24.6 16 Z" fill="#fda4af" />
            </g>
            {/* Right ear */}
            <g className="nx-cat-ear-r">
              <path d="M43.5 22 L47 7.5 L34.5 16 Z" fill="url(#nxCatFur)" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M43.2 19.2 L45.1 10.8 L37.4 16 Z" fill="#fda4af" />
            </g>

            {/* Head */}
            <ellipse cx="31" cy="24.5" rx="14.5" ry="11.8" fill="url(#nxCatFur)" stroke="#d97706" strokeWidth="1.5" />

            {/* Forehead tabby stripes */}
            <path d="M27.2 14.3 L28.2 17.8 M31 13.4 L31 17.3 M34.8 14.3 L33.8 17.8" stroke="url(#nxCatStripe)" strokeWidth="1.8" strokeLinecap="round" opacity="0.88" />

            {/* Cheek blush */}
            <ellipse cx="21.5" cy="27.5" rx="2.7" ry="1.5" fill="#fb7185" opacity="0.5" />
            <ellipse cx="40.5" cy="27.5" rx="2.7" ry="1.5" fill="#fb7185" opacity="0.5" />

            {/* Eyes: happy ^ ^ when purring, cursor-tracking pupils otherwise */}
            {isPurring ? (
              <>
                <path d="M22.2 24.5 Q25 21.6 27.8 24.5" stroke="#1e1b4b" strokeWidth="2.1" strokeLinecap="round" fill="none" />
                <path d="M34.2 24.5 Q37 21.6 39.8 24.5" stroke="#1e1b4b" strokeWidth="2.1" strokeLinecap="round" fill="none" />
              </>
            ) : (
              <>
                {/* Left eye sclera */}
                <ellipse className="nx-cat-eye" cx="25" cy="24.2" rx="3.1" ry="3.4" fill="#ffffff" stroke="#d97706" strokeWidth="0.6" />
                {/* Right eye sclera */}
                <ellipse className="nx-cat-eye" cx="37" cy="24.2" rx="3.1" ry="3.4" fill="#ffffff" stroke="#d97706" strokeWidth="0.6" />
                {/* Left cursor-tracking pupil */}
                <g
                  style={{
                    transform: `translate(${gaze.x}px, ${gaze.y}px)`,
                    transition: 'transform 85ms ease-out'
                  }}
                >
                  <circle cx="25" cy="24.2" r="2.05" fill="#0f172a" />
                  <circle cx="25.7" cy="23.4" r="0.72" fill="#ffffff" />
                </g>
                {/* Right cursor-tracking pupil */}
                <g
                  style={{
                    transform: `translate(${gaze.x}px, ${gaze.y}px)`,
                    transition: 'transform 85ms ease-out'
                  }}
                >
                  <circle cx="37" cy="24.2" r="2.05" fill="#0f172a" />
                  <circle cx="37.7" cy="23.4" r="0.72" fill="#ffffff" />
                </g>
              </>
            )}

            {/* Tiny pink nose & cute cat mouth */}
            <path d="M29.6 27 L32.4 27 L31 28.6 Z" fill="#f43f5e" />
            <path d="M28.2 29.6 Q29.6 31.1 31 29.6 Q32.4 31.1 33.8 29.6" stroke="#78350f" strokeWidth="1.25" strokeLinecap="round" fill="none" />

            {/* Whiskers */}
            <path d="M17.5 25.8 L11.5 24.8 M17.7 28.1 L12 28.9" stroke="#b45309" strokeWidth="1.1" strokeLinecap="round" opacity="0.78" />
            <path d="M44.5 25.8 L50.5 24.8 M44.3 28.1 L50 28.9" stroke="#b45309" strokeWidth="1.1" strokeLinecap="round" opacity="0.78" />
          </g>
        </g>
      </svg>

      {/* Bouncing red yarn ball when there is a notification */}
      {playingWithBall && (
        <span className="nx-cat-ball-wrap absolute -right-4 bottom-0.5 pointer-events-none">
          <svg width="20" height="20" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="nx-cat-ball-spin drop-shadow-[0_3px_8px_rgba(239,68,68,0.75)]">
            <defs>
              <radialGradient id="nxRedBallGradStandalone" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#ff7b7b" />
                <stop offset="55%" stopColor="#ef4444" />
                <stop offset="100%" stopColor="#991b1b" />
              </radialGradient>
            </defs>
            <circle cx="9" cy="9" r="7.5" fill="url(#nxRedBallGradStandalone)" />
            <path d="M3 8.5 Q9 4 15 9.5" stroke="#fecaca" strokeWidth="1.1" strokeLinecap="round" opacity="0.75" />
            <path d="M5 13.5 Q9 7 14 4" stroke="#7f1d1d" strokeWidth="1.05" strokeLinecap="round" opacity="0.55" />
            <circle cx="6.2" cy="5.8" r="1.5" fill="#ffffff" opacity="0.78" />
          </svg>
        </span>
      )}
    </span>
  );
}

export default function FloatingNotesWidget({
  currentUser,
  currentTrack,
  isPlaying,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onPlayTrack,
  activeMusicPlayer = 'original',
  onOpenMusic,
  onOpenChat,
  activeTab = 'home',
  onOpenPlans
}) {
  const isInChatTab = activeTab === 'chat';
  const isInReelsTab = activeTab === 'reels';
  const [hubNotifications, setHubNotifications] = useState([]);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const lastSeenNotifKey = `nexus_hub_seen_notif_${currentUser?.id || 'me'}`;

  useEffect(() => {
    let active = true;
    const syncAlerts = (list, { announce = false } = {}) => {
      if (!active || !Array.isArray(list)) return;
      setHubNotifications(list);
      let seenId = '';
      try { seenId = localStorage.getItem(lastSeenNotifKey) || ''; } catch {}
      if (!seenId) {
        setUnreadAlertsCount(Math.min(list.length, 99));
      } else {
        const idx = list.findIndex((n) => n.id === seenId);
        const slice = idx === -1 ? list : list.slice(0, idx);
        setUnreadAlertsCount(Math.min(slice.length, 99));
      }
      if (announce && list[0] && list[0].text) {
        const kindLabel = list[0].kind === 'journey' ? 'Journey' : list[0].kind === 'journal' ? 'Journal' : list[0].kind === 'todo' ? 'To-Do' : list[0].kind === 'reminder' ? 'Reminder' : 'Plan';
        try {
          window.dispatchEvent(new CustomEvent('nexus:hub-speech', { detail: { text: `🔔 ${kindLabel}: ${list[0].text}` } }));
        } catch {}
      }
    };

    apiFetch('/api/space/planner')
      .then((res) => syncAlerts(res?.planner?.notifications || []))
      .catch(() => {
        try {
          const cached = JSON.parse(localStorage.getItem('nexus_planner_cache_v1') || 'null');
          if (cached?.notifications) syncAlerts(cached.notifications);
        } catch {}
      });

    const sock = getSocket();
    const onPlannerUpdated = (payload) => {
      if (payload?.planner?.notifications) {
        syncAlerts(payload.planner.notifications, { announce: true });
      }
    };
    const onLocalPlannerUpdated = (e) => {
      if (e?.detail?.planner?.notifications) {
        syncAlerts(e.detail.planner.notifications, { announce: Boolean(e?.detail?.notif) });
      }
    };
    const onJournalCreated = (payload) => {
      const entry = payload?.entry;
      if (!entry?.title) return;
      const item = {
        id: `journal-${entry.id || Date.now()}`,
        kind: 'journal',
        text: `Journal: ${entry.title}`,
        byName: entry.author_name || 'Journal',
        byId: entry.author_id || null,
        createdAt: entry.created_at || new Date().toISOString()
      };
      setHubNotifications((prev) => {
        const next = [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 50);
        syncAlerts(next, { announce: true });
        return next;
      });
    };

    apiFetch('/api/space/journal')
      .then((res) => {
        const entries = Array.isArray(res?.entries) ? res.entries.slice(0, 6) : [];
        if (!entries.length) return;
        const jItems = entries.map((entry) => ({
          id: `journal-${entry.id}`,
          kind: 'journal',
          text: `Journal: ${entry.title || 'New entry'}`,
          byName: entry.author_name || 'Journal',
          byId: entry.author_id || null,
          createdAt: entry.created_at || new Date().toISOString()
        }));
        setHubNotifications((prev) => {
          const merged = [...prev];
          for (const ji of jItems) {
            if (!merged.some((x) => x.id === ji.id)) merged.push(ji);
          }
          merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
          return merged.slice(0, 50);
        });
      })
      .catch(() => {});

    sock?.on('planner:updated', onPlannerUpdated);
    const onJourneyUpdated = (payload) => {
      if (payload?.updatedBy === currentUser?.id) return;
      const list = Array.isArray(payload?.journeys) ? payload.journeys : [];
      const first = list[0];
      const item = {
        id: `journey-${payload?.updatedAt || Date.now()}`,
        kind: 'journey',
        text: first?.name ? `Journey updated: ${first.name}` : 'Journey updated!',
        byName: 'Partner',
        byId: payload?.updatedBy || null,
        createdAt: payload?.updatedAt || new Date().toISOString()
      };
      setHubNotifications((prev) => {
        const next = [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 50);
        syncAlerts(next, { announce: true });
        return next;
      });
    };

    sock?.on('space:journal_created', onJournalCreated);
    sock?.on('journey:updated', onJourneyUpdated);
    window.addEventListener('nexus:planner-updated', onLocalPlannerUpdated);
    return () => {
      active = false;
      sock?.off('planner:updated', onPlannerUpdated);
      sock?.off('space:journal_created', onJournalCreated);
      sock?.off('journey:updated', onJourneyUpdated);
      window.removeEventListener('nexus:planner-updated', onLocalPlannerUpdated);
    };
  }, [currentUser?.id, lastSeenNotifKey]);

  const markAlertsRead = () => {
    const newestId = hubNotifications[0]?.id || '';
    try { if (newestId) localStorage.setItem(lastSeenNotifKey, newestId); } catch {}
    setUnreadAlertsCount(0);
  };
  const [open, setOpen] = useState(false);
  const [hubSkinId, setHubSkinId] = useState(() => loadHubSkin(currentUser?.id));
  const [skinBurst, setSkinBurst] = useState(false);
  const skinBurstTimerRef = useRef(null);

  useEffect(() => {
    setHubSkinId(loadHubSkin(currentUser?.id));
    const onSkinChange = (e) => {
      if (e?.detail?.skinId) setHubSkinId(e.detail.skinId);
      else setHubSkinId(loadHubSkin(currentUser?.id));
      setSkinBurst(true);
      if (skinBurstTimerRef.current) clearTimeout(skinBurstTimerRef.current);
      skinBurstTimerRef.current = setTimeout(() => setSkinBurst(false), 2400);
    };
    const onSkinAction = () => {
      setSkinBurst(true);
      if (skinBurstTimerRef.current) clearTimeout(skinBurstTimerRef.current);
      skinBurstTimerRef.current = setTimeout(() => setSkinBurst(false), 2400);
    };
    window.addEventListener('nexus:hub-skin-changed', onSkinChange);
    window.addEventListener('nexus:hub-skin-action', onSkinAction);
    return () => {
      window.removeEventListener('nexus:hub-skin-changed', onSkinChange);
      window.removeEventListener('nexus:hub-skin-action', onSkinAction);
      if (skinBurstTimerRef.current) clearTimeout(skinBurstTimerRef.current);
    };
  }, [currentUser?.id]);

  const [screenFxSkin, setScreenFxSkin] = useState(null);
  const [skinAngry, setSkinAngry] = useState(false);
  const [skinSpeech, setSkinSpeech] = useState('');
  const [skinEmotion, setSkinEmotion] = useState('happy');
  const emotionTimerRef = useRef(null);
  const pokeCountRef = useRef(0);
  const pokeResetRef = useRef(null);
  const speechTimerRef = useRef(null);
  const speechLockUntilRef = useRef(0);
  const angryTimerRef = useRef(null);
  const lastUltimateUnreadRef = useRef(0);

  const activeSkinMeta = getHubSkinMeta(hubSkinId);

  const showTempSpeech = useCallback((msg, ms = 2400, { priority = false } = {}) => {
    if (!priority && Date.now() < speechLockUntilRef.current) return;
    if (priority) speechLockUntilRef.current = Date.now() + ms;
    setSkinSpeech(msg);
    if (speechTimerRef.current) clearTimeout(speechTimerRef.current);
    speechTimerRef.current = setTimeout(() => setSkinSpeech(''), ms);
  }, []);

  const triggerUltimateFX = useCallback((targetSkinId, msg) => {
    const meta = getHubSkinMeta(targetSkinId);
    setSkinAngry(true);
    setScreenFxSkin(targetSkinId);
    showTempSpeech(msg || meta.angryLines[0], 2400);
    if (angryTimerRef.current) clearTimeout(angryTimerRef.current);
    angryTimerRef.current = setTimeout(() => setSkinAngry(false), 2600);
  }, [showTempSpeech]);

  const handlePokeMascot = useCallback((e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const meta = getHubSkinMeta(hubSkinId);
    pokeCountRef.current += 1;
    const count = pokeCountRef.current;
    if (pokeResetRef.current) clearTimeout(pokeResetRef.current);
    pokeResetRef.current = setTimeout(() => { pokeCountRef.current = 0; }, 4500);

    if (count >= 4) {
      pokeCountRef.current = 0;
      triggerUltimateFX(hubSkinId, meta.pokeLines[3]);
    } else {
      const idx = Math.min(count - 1, 2);
      setSkinAngry(count === 3);
      showTempSpeech(meta.pokeLines[idx], 2000);
      setSkinBurst(true);
      if (skinBurstTimerRef.current) clearTimeout(skinBurstTimerRef.current);
      skinBurstTimerRef.current = setTimeout(() => setSkinBurst(false), 1200);
      if (count === 3) {
        if (angryTimerRef.current) clearTimeout(angryTimerRef.current);
        angryTimerRef.current = setTimeout(() => setSkinAngry(false), 2200);
      }
    }
  }, [hubSkinId, showTempSpeech, triggerUltimateFX]);

  // Listen for manual ultimate test trigger from Settings
  useEffect(() => {
    const onUltimate = (e) => {
      const target = e?.detail?.skinId || hubSkinId;
      triggerUltimateFX(target);
    };
    window.addEventListener('nexus:hub-skin-ultimate', onUltimate);
    return () => window.removeEventListener('nexus:hub-skin-ultimate', onUltimate);
  }, [hubSkinId, triggerUltimateFX]);

  // Clean up timers on unmount
  useEffect(() => () => {
    if (pokeResetRef.current) clearTimeout(pokeResetRef.current);
    if (speechTimerRef.current) clearTimeout(speechTimerRef.current);
    if (angryTimerRef.current) clearTimeout(angryTimerRef.current);
    if (emotionTimerRef.current) clearTimeout(emotionTimerRef.current);
  }, []);

  const [hubTab, setHubTab] = useState('chat'); // 'chat' | 'music' | 'alerts' | 'activity' | 'notes' | 'sounds'
  const [pos, setPos] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_floating_btn_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return parsed;
        }
      }
    } catch {
      // Ignore
    }
    return null;
  });
  const btnRef = useRef(null);
  const dragRef = useRef({ active: false, moved: false, suppressClick: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const openedAtRef = useRef(0);
  const [partner, setPartner] = useState(null);
  const [myLiveNote, setMyLiveNote] = useState('');
  const [partnerLiveNote, setPartnerLiveNote] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [noteExpiry, setNoteExpiry] = useState(240);
  const [savingLive, setSavingLive] = useState(false);

  const [scratchNotes, setScratchNotes] = useState(() => {
    try {
      const raw = localStorage.getItem(getScratchKey(currentUser.id));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [newTitle, setNewTitle] = useState('');
  const [newScratch, setNewScratch] = useState('');
  const [newTag, setNewTag] = useState('Quick');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [quickTracks, setQuickTracks] = useState([]);
  const [musicToast, setMusicToast] = useState('');
  const [hubQueue, setHubQueue] = useState(() => getLocalQueue());
  useEffect(() => subscribeLocalQueue(setHubQueue), []);
  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatBodies, setChatBodies] = useState({});
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const customLinesKey = `nexus_missnat_lines_${currentUser?.id || 'default'}`;
  const [customLines, setCustomLines] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(`nexus_missnat_lines_${currentUser?.id || 'default'}`) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });
  const [customLineInput, setCustomLineInput] = useState('');
  const [customLineStatus, setCustomLineStatus] = useState('');
  const customLinesRef = useRef(customLines);
  useEffect(() => {
    customLinesRef.current = customLines;
    try {
      localStorage.setItem(customLinesKey, JSON.stringify(customLines));
    } catch {}
  }, [customLines, customLinesKey]);

  const sendMissNatSpeech = useCallback(async (text) => {
    if (!text) return;
    setCustomLineStatus('Sending...');
    try {
      const res = await apiFetch('/api/buzzer/say', {
        method: 'POST',
        body: JSON.stringify({ text })
      });
      if (res?.deliveredToPartner) {
        setCustomLineStatus('Sent to her miss Nat! ✓');
      } else {
        setCustomLineStatus('No partner account found.');
      }
      setTimeout(() => setCustomLineStatus(''), 3000);
    } catch (err) {
      setCustomLineStatus(err?.message || 'Could not send message.');
      setTimeout(() => setCustomLineStatus(''), 4000);
    }
  }, []);

  const handleAddCustomLine = useCallback((e) => {
    e?.preventDefault?.();
    const cleaned = customLineInput.trim();
    if (!cleaned) return;
    setCustomLines((prev) => [{ id: `${Date.now()}`, text: cleaned }, ...prev].slice(0, 50));
    setCustomLineInput('');
    sendMissNatSpeech(cleaned);
  }, [customLineInput, sendMissNatSpeech]);

  const handleSayCustomLine = useCallback((text) => {
    if (!text) return;
    sendMissNatSpeech(text);
  }, [sendMissNatSpeech]);

  const handleDeleteCustomLine = useCallback((id) => {
    setCustomLines((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Unpredictable autonomous emotion engine (switches every 9–22 seconds)
  useEffect(() => {
    let alive = true;
    const scheduleNext = () => {
      const delay = 9000 + Math.floor(Math.random() * 13000);
      emotionTimerRef.current = setTimeout(() => {
        if (!alive) return;
        setSkinEmotion((prev) => {
          const next = pickRandomEmotion(prev);
          if (!open && unreadChatCount === 0) {
            const meta = HUB_EMOTIONS[next] || HUB_EMOTIONS.happy;
            const line = meta.lines[Math.floor(Math.random() * meta.lines.length)];
            showTempSpeech(`${meta.emoji} ${line}`, 3600);
            // Never fire full-screen attack FX while user is inside Chat
            if (next === 'furious' && !isInChatTab && Math.random() < 0.45) {
              triggerUltimateFX(hubSkinId, `${meta.emoji} ${line}`);
            }
          }
          return next;
        });
        scheduleNext();
      }, delay);
    };
    scheduleNext();
    return () => {
      alive = false;
      if (emotionTimerRef.current) clearTimeout(emotionTimerRef.current);
    };
  }, [hubSkinId, open, unreadChatCount, isInChatTab, showTempSpeech, triggerUltimateFX]);

  // Clear unread chat notifications immediately whenever user enters Chat
  useEffect(() => {
    if (isInChatTab) {
      setUnreadChatCount(0);
      lastUltimateUnreadRef.current = 0;
      setScreenFxSkin(null);
    }
  }, [isInChatTab]);

  // Auto-react when unread notifications arrive (never inside Chat!)
  useEffect(() => {
    if (isInChatTab || unreadChatCount <= 0) {
      if (unreadChatCount <= 0) lastUltimateUnreadRef.current = 0;
      return;
    }
    if (unreadChatCount > 3 && unreadChatCount !== lastUltimateUnreadRef.current) {
      lastUltimateUnreadRef.current = unreadChatCount;
      const meta = getHubSkinMeta(hubSkinId);
      triggerUltimateFX(hubSkinId, `${unreadChatCount} msgs! ${meta.angryLines[2]}`);
    } else if (unreadChatCount <= 3) {
      const meta = getHubSkinMeta(hubSkinId);
      const line = meta.chatLines[(unreadChatCount - 1) % meta.chatLines.length];
      showTempSpeech(line, 3200);
    }
  }, [unreadChatCount, hubSkinId, isInChatTab, triggerUltimateFX, showTempSpeech]);
  const [hasNewPartnerNote, setHasNewPartnerNote] = useState(false);
  const [partnerNoteToast, setPartnerNoteToast] = useState('');
  const partnerNoteTimerRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;
  const hubTabRef = useRef(hubTab);
  hubTabRef.current = hubTab;
  const chatScrollRef = useRef(null);
  const [soundClips, setSoundClips] = useState([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [showAddSound, setShowAddSound] = useState(false);
  const [newSoundName, setNewSoundName] = useState('');
  const [newSoundEmoji, setNewSoundEmoji] = useState('🔊');
  const [newSoundFile, setNewSoundFile] = useState(null);
  const [savingSound, setSavingSound] = useState(false);
  const [soundError, setSoundError] = useState('');
  const [playingSoundId, setPlayingSoundId] = useState(null);
  const [soundsMuted, setSoundsMuted] = useState(() => {
    try {
      return localStorage.getItem('nexus_soundboard_muted') === 'true';
    } catch {
      return false;
    }
  });
  const soundAudioRef = useRef(null);
  const [activityPartner, setActivityPartner] = useState(null);
  const [activityLive, setActivityLive] = useState(null);
  const [activityHistory, setActivityHistory] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const loadHubActivity = useCallback(async ({ silent = false } = {}) => {
    if (!currentUser?.activityAllowed) return;
    if (!silent) setActivityLoading(true);
    try {
      const res = await apiFetch('/api/activity/partner');
      setActivityPartner(res.partner || null);
      setActivityLive(res.live || null);
      setActivityHistory(res.history || []);
    } catch {
      // Ignore transient errors
    } finally {
      if (!silent) setActivityLoading(false);
    }
  }, [currentUser?.activityAllowed]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/messages/partner').catch(() => ({ partner: null })),
      apiFetch('/api/status/live').catch(() => ({ mine: null, partner: null }))
    ]).then(([pRes, lRes]) => {
      setPartner(pRes.partner || null);
      setMyLiveNote(lRes.mine?.floatingNote || '');
      setNoteInput(lRes.mine?.floatingNote || '');
      const pNote = lRes.partner?.floatingNote || '';
      const pUpdated = lRes.partner?.updatedAt || '';
      setPartnerLiveNote(pNote);
      try {
        const lastSeen = localStorage.getItem(`nexus_seen_partner_note_${currentUser.id}`) || '';
        if (pNote && pUpdated && pUpdated !== lastSeen) {
          setHasNewPartnerNote(true);
        }
      } catch {}
    });

    const socket = getSocket();
    const onLiveUpdated = ({ userId, status }) => {
      if (userId === currentUser.id) {
        setMyLiveNote(status?.floatingNote || '');
      } else {
        const nextNote = status?.floatingNote || '';
        setPartnerLiveNote(nextNote);
        if (nextNote && (!openRef.current || hubTabRef.current !== 'notes')) {
          setHasNewPartnerNote(true);
          setPartnerNoteToast(nextNote);
          if (partnerNoteTimerRef.current) clearTimeout(partnerNoteTimerRef.current);
          partnerNoteTimerRef.current = setTimeout(() => setPartnerNoteToast(''), 6000);
        }
      }
    };
    const onNewMsg = (msg) => {
      if (msg?.senderId === currentUser.id) return;
      setChatMsgs((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-15)));
      setUnreadChatCount((c) => c + 1);
    };
    socket.on('status:live_updated', onLiveUpdated);
    const onMissNatSay = (payload) => {
      if (payload?.text) {
        showTempSpeech(`💌 ${payload.text}`, 12000, { priority: true });
      }
    };
    const checkPendingSpeech = () => {
      apiFetch('/api/buzzer/say/pending')
        .then((res) => {
          if (res?.message?.text) {
            showTempSpeech(`💌 ${res.message.text}`, 12000, { priority: true });
          }
        })
        .catch(() => {});
    };
    checkPendingSpeech();
    window.addEventListener('focus', checkPendingSpeech);
    socket.on('missnat:say', onMissNatSay);
    socket.on('message:new', onNewMsg);

    const syncVisibilityPresence = () => {
      if (!socket.connected) return;
      if (document.visibilityState === 'hidden') {
        socket.emit('presence:away');
      } else {
        socket.emit('presence:active');
      }
    };
    const handlePageHide = () => {
      if (socket.connected) socket.emit('presence:away');
    };

    document.addEventListener('visibilitychange', syncVisibilityPresence);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('focus', syncVisibilityPresence);

    return () => {
      document.removeEventListener('visibilitychange', syncVisibilityPresence);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('focus', syncVisibilityPresence);
      window.removeEventListener('focus', checkPendingSpeech);
      socket.off('status:live_updated', onLiveUpdated);
      socket.off('missnat:say', onMissNatSay);
      socket.off('message:new', onNewMsg);
    };
  }, [currentUser.id]);

  useEffect(() => {
    if (!open || hubTab !== 'music') return;
    if (activeMusicPlayer === 'nextune') {
      apiFetch('/api/nextune/library')
        .then((res) => {
          const combined = [...(res.liked || []), ...(res.history || [])];
          const seen = new Set();
          const list = [];
          for (const item of combined) {
            if (!item.videoId || seen.has(item.videoId)) continue;
            seen.add(item.videoId);
            list.push({
              id: `nextune:${item.videoId}`,
              provider: 'nextune',
              sourceType: 'youtube',
              youtubeVideoId: item.videoId,
              youtubeId: item.videoId,
              videoId: item.videoId,
              title: item.title,
              artist: item.artist,
              coverUrl: item.thumbnailUrl
            });
            if (list.length >= 12) break;
          }
          setQuickTracks(list);
        })
        .catch(() => {});
    } else {
      apiFetch('/api/music/tracks')
        .then((res) => setQuickTracks((res.tracks || []).slice(0, 12)))
        .catch(() => {});
    }
  }, [open, hubTab, activeMusicPlayer]);

  useEffect(() => {
    if (open && hubTab === 'notes') {
      setHasNewPartnerNote(false);
      setPartnerNoteToast('');
      try {
        localStorage.setItem(`nexus_seen_partner_note_${currentUser.id}`, new Date().toISOString());
      } catch {}
    }
  }, [open, hubTab, currentUser.id]);

  useEffect(() => {
    if (!open || hubTab !== 'chat') return;
    setUnreadChatCount(0);
    apiFetch('/api/messages?limit=15')
      .then((res) => {
        setChatMsgs((res.messages || []).slice(-15));
        setTimeout(() => {
          chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight });
        }, 40);
      })
      .catch(() => {});
  }, [open, hubTab]);

  useEffect(() => {
    if (chatMsgs.length === 0) return;
    let cancelled = false;
    (async () => {
      const e2ee = await loadE2eeState(currentUser.id).catch(() => ({ key: null, enabled: false }));
      const nextMap = {};
      for (const m of chatMsgs) {
        if (!m.body || m.isDeleted) continue;
        if (isEncryptedPayload(m.body)) {
          if (e2ee.key) {
            const dec = await decryptText(m.body, e2ee.key);
            nextMap[m.id] = typeof dec === 'string' ? dec : (dec?.text || 'Encrypted message');
          } else {
            nextMap[m.id] = 'Encrypted message';
          }
        } else {
          nextMap[m.id] = m.body;
        }
      }
      if (!cancelled) setChatBodies(nextMap);
    })();
    return () => {
      cancelled = true;
    };
  }, [chatMsgs, currentUser.id]);

  const loadSoundClips = useCallback(() => {
    setLoadingSounds(true);
    setSoundError('');
    apiFetch('/api/soundboard')
      .then((res) => setSoundClips(res.clips || []))
      .catch((err) => setSoundError(err?.message || 'Could not load soundboard.'))
      .finally(() => setLoadingSounds(false));
  }, []);

  useEffect(() => {
    if (!open || hubTab !== 'sounds') return;
    loadSoundClips();
  }, [open, hubTab, loadSoundClips]);

  useEffect(() => {
    if (!open || hubTab !== 'activity' || !currentUser?.activityAllowed) return undefined;
    loadHubActivity({ silent: false });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadHubActivity({ silent: true });
    }, 4000);
    const sock = getSocket();
    const onAct = (entry) => {
      if (!entry) return;
      setActivityLive(entry);
      setActivityPartner((prev) => (prev && prev.id === entry.userId ? { ...prev, isOnline: true } : prev));
      setActivityHistory((prev) => {
        const top = prev[0];
        if (top && top.tab === entry.tab && (top.detail || '') === (entry.detail || '') && Boolean(top.disguised) === Boolean(entry.disguised)) {
          return prev;
        }
        return [{ id: `live-${Date.now()}`, tab: entry.tab, detail: entry.detail, disguised: entry.disguised, created_at: entry.updatedAt || new Date().toISOString() }, ...prev].slice(0, 20);
      });
    };
    const onPres = ({ userId, isOnline }) => {
      setActivityPartner((prev) => (prev && prev.id === userId ? { ...prev, isOnline } : prev));
    };
    sock.on('activity:update', onAct);
    sock.on('presence:update', onPres);
    return () => {
      clearInterval(timer);
      sock.off('activity:update', onAct);
      sock.off('presence:update', onPres);
    };
  }, [open, hubTab, currentUser?.activityAllowed, loadHubActivity]);

  const handlePlaySoundPad = async (clip) => {
    if (!clip?.id) return;
    setPlayingSoundId(clip.id);
    setSoundError('');
    setTimeout(() => setPlayingSoundId((cur) => (cur === clip.id ? null : cur)), 1400);
    triggerEmojiBurst(clip.emoji || '🔊', { broadcast: false, source: 'soundboard' });
    try {
      getSocket()?.emit('soundboard:play', {
        clipId: clip.id,
        name: clip.name,
        emoji: clip.emoji || '🔊'
      });
    } catch {}
    try {
      if (soundAudioRef.current) {
        soundAudioRef.current.pause();
      }
      const resp = await fetch(resolveApiUrl(`/api/soundboard/${clip.id}/audio`), { credentials: 'include' });
      if (!resp.ok) throw new Error('Audio unavailable');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const audio = new Audio(objUrl);
      soundAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(objUrl);
      await audio.play();
    } catch (err) {
      setSoundError(err?.message || 'Could not play sound.');
    }
  };

  const handleSoundFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSoundError('');
    if (file.size > 4 * 1024 * 1024) {
      setSoundError('Audio file must be under 4MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewSoundFile({
        mimeType: file.type || 'audio/mpeg',
        audioBase64: String(reader.result || '')
      });
      if (!newSoundName.trim()) {
        setNewSoundName(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateSound = async (e) => {
    e.preventDefault();
    if (!newSoundName.trim() || !newSoundFile?.audioBase64 || savingSound) return;
    setSavingSound(true);
    setSoundError('');
    try {
      const res = await apiFetch('/api/soundboard', {
        method: 'POST',
        body: JSON.stringify({
          name: newSoundName.trim(),
          emoji: newSoundEmoji.trim() || '🔊',
          mimeType: newSoundFile.mimeType,
          audioBase64: newSoundFile.audioBase64
        })
      });
      if (res?.clip) {
        setSoundClips((prev) => [res.clip, ...prev]);
      }
      setNewSoundName('');
      setNewSoundEmoji('🔊');
      setNewSoundFile(null);
      setShowAddSound(false);
    } catch (err) {
      setSoundError(err?.message || 'Could not save sound.');
    } finally {
      setSavingSound(false);
    }
  };

  const handleUpdateSoundEmoji = async (clip) => {
    const nextEmoji = window.prompt(`Set emoji for "${clip.name}"`, clip.emoji || '🔊');
    if (!nextEmoji || !nextEmoji.trim()) return;
    try {
      const res = await apiFetch(`/api/soundboard/${clip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ emoji: nextEmoji.trim().slice(0, 16) })
      });
      if (res?.clip) {
        setSoundClips((prev) => prev.map((c) => (c.id === clip.id ? res.clip : c)));
      }
    } catch {}
  };

  const handleDeleteSound = async (clipId) => {
    try {
      await apiFetch(`/api/soundboard/${clipId}`, { method: 'DELETE' });
      setSoundClips((prev) => prev.filter((c) => c.id !== clipId));
    } catch {}
  };

  const toggleSoundsMuted = () => {
    const next = !soundsMuted;
    setSoundsMuted(next);
    try { localStorage.setItem('nexus_soundboard_muted', String(next)); } catch {}
  };

  const handleSendHubChat = async (e) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    try {
      const e2ee = await loadE2eeState(currentUser.id).catch(() => ({ key: null, enabled: false }));
      const bodyToSend = e2ee.enabled && e2ee.key ? await encryptText(text, e2ee.key) : text;
      const res = await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ body: bodyToSend })
      });
      if (res?.message) {
        setChatMsgs((prev) => [...prev, res.message].slice(-15));
        setChatDraft('');
        setTimeout(() => {
          chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: 'smooth' });
        }, 40);
      }
    } catch {
      // Ignore transient error
    } finally {
      setSendingChat(false);
    }
  };

  const clampPosition = (x, y) => {
    const el = btnRef.current;
    const w = el?.offsetWidth || 60;
    const h = el?.offsetHeight || 40;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(64, y), maxY)
    };
  };

  useEffect(() => {
    setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    const onResize = () => {
      setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    };
    const onOpenNotes = () => {
      setHubTab('notes');
      setOpen(true);
    };
    const onHubSpeech = (e) => {
      if (e?.detail?.text) {
        showTempSpeech(e.detail.text, 4200);
      }
    };
    const onGlobalKey = (e) => {
      if (e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    // Native non-passive touch drag guard for mobile Chrome / Android WebView
    const elTouch = btnRef.current;
    let tActive = false, tMoved = false, tSX = 0, tSY = 0, tOX = 0, tOY = 0, tLast = null;
    const onTS = (ev) => {
      if (!elTouch || ev.touches.length !== 1) return;
      const t = ev.touches[0];
      const r = elTouch.getBoundingClientRect();
      tActive = true; tMoved = false;
      tSX = t.clientX; tSY = t.clientY;
      tOX = r.left; tOY = r.top;
      tLast = { x: r.left, y: r.top };
      elTouch.style.transition = 'none';
      elTouch.style.willChange = 'transform';
    };
    const onTM = (ev) => {
      if (!tActive || ev.touches.length !== 1) return;
      const t = ev.touches[0];
      const dx = t.clientX - tSX;
      const dy = t.clientY - tSY;
      if (!tMoved && Math.hypot(dx, dy) > 5) tMoved = true;
      if (!tMoved) return;
      ev.preventDefault();
      const next = clampPosition(tOX + dx, tOY + dy);
      tLast = next;
      elTouch.style.transform = `translate3d(${next.x - tOX}px, ${next.y - tOY}px, 0)`;
    };
    const onTE = () => {
      if (!tActive) return;
      tActive = false;
      if (tMoved && tLast) {
        if (elTouch) {
          elTouch.style.left = `${tLast.x}px`;
          elTouch.style.top = `${tLast.y}px`;
          elTouch.style.right = 'auto';
          elTouch.style.bottom = 'auto';
          elTouch.style.transform = '';
          elTouch.style.transition = '';
          elTouch.style.willChange = '';
        }
        dragRef.current.suppressClick = true;
        setPos(tLast);
        try { localStorage.setItem('nexus_floating_btn_pos', JSON.stringify(tLast)); } catch {}
      } else if (elTouch) {
        elTouch.style.transform = '';
        elTouch.style.transition = '';
        elTouch.style.willChange = '';
      }
    };
    elTouch?.addEventListener('touchstart', onTS, { passive: true });
    elTouch?.addEventListener('touchmove', onTM, { passive: false });
    elTouch?.addEventListener('touchend', onTE);
    elTouch?.addEventListener('touchcancel', onTE);

    window.addEventListener('resize', onResize);
    window.addEventListener('nexus:open-notes', onOpenNotes);
    window.addEventListener('nexus:hub-speech', onHubSpeech);
    window.addEventListener('keydown', onGlobalKey);
    return () => {
      elTouch?.removeEventListener('touchstart', onTS);
      elTouch?.removeEventListener('touchmove', onTM);
      elTouch?.removeEventListener('touchend', onTE);
      elTouch?.removeEventListener('touchcancel', onTE);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('nexus:open-notes', onOpenNotes);
      window.removeEventListener('nexus:hub-speech', onHubSpeech);
      window.removeEventListener('keydown', onGlobalKey);
    };
  }, []);

  const handlePointerDown = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    const el = btnRef.current;
    const rect = el?.getBoundingClientRect();
    const origX = pos ? pos.x : rect ? rect.left : window.innerWidth - 90;
    const origY = pos ? pos.y : rect ? rect.top : 56;
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      lastPos: { x: origX, y: origY },
      rafId: null
    };
    if (el) {
      el.style.transition = 'none';
      el.style.willChange = 'transform';
    }
    // Window listeners ensure drag NEVER drops even when finger/mouse moves fast
    const onWinMove = (ev) => handlePointerMove(ev);
    const onWinUp = () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      handlePointerUp();
    };
    window.addEventListener('pointermove', onWinMove, { passive: false });
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
  };

  const handlePointerMove = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 5) {
      d.moved = true;
    }
    if (!d.moved) return;
    if (e.cancelable) e.preventDefault();
    const next = clampPosition(d.origX + dx, d.origY + dy);
    d.lastPos = next;
    const tx = next.x - d.origX;
    const ty = next.y - d.origY;
    // GPU-only direct DOM transform: ZERO React re-renders while dragging!
    if (d.rafId) return;
    d.rafId = requestAnimationFrame(() => {
      d.rafId = null;
      if (btnRef.current) {
        btnRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
    });
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (!d.active) return;
    if (d.rafId) {
      cancelAnimationFrame(d.rafId);
      d.rafId = null;
    }
    const wasMoved = d.moved;
    const finalPos = d.lastPos;
    const pid = d.pointerId;
    d.active = false;
    d.suppressClick = wasMoved;
    const el = btnRef.current;
    if (el) {
      try { el.releasePointerCapture?.(pid); } catch {}
      el.style.transform = '';
      el.style.transition = '';
      el.style.willChange = '';
    }
    if (wasMoved && finalPos) {
      setPos(finalPos);
      try {
        localStorage.setItem('nexus_floating_btn_pos', JSON.stringify(finalPos));
      } catch {}
    }
  };

  const handleBtnClick = () => {
    if (dragRef.current.suppressClick) {
      dragRef.current.suppressClick = false;
      return;
    }
    setOpen((prev) => {
      const next = !prev;
      if (next) openedAtRef.current = Date.now();
      return next;
    });
  };

  const persistScratch = (next) => {
    setScratchNotes(next);
    localStorage.setItem(getScratchKey(currentUser.id), JSON.stringify(next));
  };

  const handleSaveLiveNote = async (e) => {
    e.preventDefault();
    if (!noteInput.trim() || savingLive) return;
    setSavingLive(true);
    try {
      const res = await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({
          floatingNote: noteInput.trim(),
          expiresInMinutes: noteExpiry
        })
      });
      setMyLiveNote(res.status?.floatingNote || '');
    } finally {
      setSavingLive(false);
    }
  };

  const handleClearLiveNote = async () => {
    setSavingLive(true);
    try {
      await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({ floatingNote: '', expiresInMinutes: null })
      });
      setMyLiveNote('');
      setNoteInput('');
    } finally {
      setSavingLive(false);
    }
  };

  const handleAddScratch = (e) => {
    e?.preventDefault();
    if (!newScratch.trim()) return;
    const item = {
      id: `note-${Date.now()}`,
      title: newTitle.trim(),
      tag: newTag,
      text: newScratch.trim(),
      pinned: false,
      createdAt: Date.now()
    };
    persistScratch([item, ...scratchNotes]);
    setNewTitle('');
    setNewScratch('');
  };

  const togglePinScratch = (id) => {
    const next = scratchNotes
      .map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
    persistScratch(next);
  };

  const deleteScratch = (id) => {
    persistScratch(scratchNotes.filter((n) => n.id !== id));
  };

  const saveEditScratch = (id) => {
    if (!editText.trim()) return;
    persistScratch(
      scratchNotes.map((n) => (n.id === id ? { ...n, text: editText.trim() } : n))
    );
    setEditingId(null);
    setEditText('');
  };

  return (
    <>
      <HubSkinScreenFX skinId={(isInChatTab || isInReelsTab) ? null : screenFxSkin} onDone={() => setScreenFxSkin(null)} />
      {/* Global Draggable Floating Cat (no button box — click to open Cat Hub, drag to move anywhere) */}
      <div
        ref={btnRef}
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleBtnClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleBtnClick();
          }
        }}
        data-draggable="true"
        style={pos ? { left: `${pos.x}px`, top: `${pos.y}px`, touchAction: "none" } : { touchAction: "none" }}
        title={`${activeSkinMeta.name} · Click to open ${activeSkinMeta.hubTitle} · Drag to move anywhere`}
        aria-label={`${activeSkinMeta.name} — Open ${activeSkinMeta.hubTitle} (Notes, Music & Quick Chat)`}
        className={`group fixed z-50 touch-none select-none cursor-grab active:cursor-grabbing bg-transparent border-0 p-0 outline-none md:hover:scale-105 ${
          pos ? '' : 'bottom-20 right-3 md:bottom-5 md:right-6'
        }`}
      >
        <HubMascotAvatar
          skinId={hubSkinId}
          playingWithBall={!isInReelsTab && ((!isInChatTab && unreadChatCount > 0) || hasNewPartnerNote)}
          musicPlaying={!isInReelsTab && isPlaying}
          burstActive={!isInReelsTab && skinBurst}
          angry={!isInReelsTab && skinAngry}
          emotion={isInReelsTab ? 'idle' : skinEmotion}
          unreadCount={isInChatTab ? 0 : unreadChatCount}
          speechText={isInReelsTab ? '' : skinSpeech}
          pointToChat={!isInChatTab && !isInReelsTab && unreadChatCount > 0 && !open}
          anchorRef={btnRef}
        />
        <button
          type="button"
          onClick={handlePokeMascot}
          onPointerDown={(e) => e.stopPropagation()}
          title={`Poke ${activeSkinMeta.name} (tap 4x to make mad!)`}
          aria-label={`Poke ${activeSkinMeta.name}`}
          className="absolute -bottom-1 -left-2 h-6 w-6 rounded-full bg-zinc-900/90 border border-white/25 text-[11px] flex items-center justify-center shadow-lg hover:scale-110 active:scale-95 transition-transform"
        >
          ⚡
        </button>
        <span className="pointer-events-none absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded-full bg-black/70 text-[9px] font-semibold tracking-wide text-amber-200 opacity-0 group-hover:opacity-100 transition-opacity duration-200 backdrop-blur-xs">
          {activeSkinMeta.name}
        </span>
        {!isInChatTab && unreadChatCount > 0 ? (
          <span className={`pointer-events-none absolute -top-1 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-lg ring-2 ring-white/85 ${isInReelsTab ? "" : "animate-bounce"}`}>
            {unreadChatCount > 9 ? '9+' : unreadChatCount}
          </span>
        ) : hasNewPartnerNote ? (
          <span className={`pointer-events-none absolute -top-1.5 -right-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 text-[9px] font-extrabold uppercase tracking-wide shadow-lg ring-1 ring-white/80 ${isInReelsTab ? "" : "animate-bounce"}`}>
            Note
          </span>
        ) : null}
      </div>

      {partnerNoteToast && !open && (
        <button
          type="button"
          onClick={() => {
            setHubTab('notes');
            setOpen(true);
            setPartnerNoteToast('');
            setHasNewPartnerNote(false);
          }}
          className="fixed bottom-36 right-3 md:bottom-20 md:right-5 z-50 max-w-[260px] text-left rounded-2xl border border-amber-400/40 nx-surface px-3.5 py-2.5 shadow-2xl animate-modal-in flex items-start gap-2"
        >
          <StickyNote className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
              New Note from {partner?.displayName || 'Partner'}
            </div>
            <div className="text-xs font-medium truncate">{partnerNoteToast}</div>
          </div>
        </button>
      )}

      {open && (
        <div
          onClick={() => {
            if (Date.now() - openedAtRef.current < 350) return;
            setOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-end p-3 sm:p-5 pt-16 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ color: "var(--nx-text)" }} className="w-full max-w-md rounded-3xl nx-surface border border-[var(--nx-border)] shadow-2xl overflow-hidden animate-modal-in flex flex-col max-h-[84vh]"
          >
            {/* Header + Tabs (exact order: Chat, Music, Alerts, Live View, Notes, Sounds) */}
            <div className="px-3.5 py-2.5 border-b border-[var(--nx-border)] flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Nexus Hub sections"
                className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar"
                onKeyDown={(e) => {
                  const order = currentUser?.activityAllowed
                    ? ['chat', 'music', 'alerts', 'activity', 'notes', 'sounds']
                    : ['chat', 'music', 'alerts', 'notes', 'sounds'];
                  const curIdx = Math.max(0, order.indexOf(hubTab));
                  let nextIdx = curIdx;
                  if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % order.length;
                  else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + order.length) % order.length;
                  else if (e.key === 'Home') nextIdx = 0;
                  else if (e.key === 'End') nextIdx = order.length - 1;
                  else return;
                  e.preventDefault();
                  const nextTab = order[nextIdx];
                  setHubTab(nextTab);
                  if (nextTab === 'alerts') markAlertsRead();
                  e.currentTarget.querySelector(`[data-hub-tab="${nextTab}"]`)?.focus();
                }}
              >
                <button
                  type="button"
                  role="tab"
                  data-hub-tab="chat"
                  aria-selected={hubTab === 'chat'}
                  aria-label={unreadChatCount > 0 ? `Chat, ${unreadChatCount} unread` : 'Chat'}
                  tabIndex={hubTab === 'chat' ? 0 : -1}
                  onClick={() => setHubTab('chat')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hubTab === 'chat'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chat</span>
                  {unreadChatCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                      {unreadChatCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  data-hub-tab="music"
                  aria-selected={hubTab === 'music'}
                  aria-label={isPlaying ? 'Music, currently playing' : 'Music'}
                  tabIndex={hubTab === 'music' ? 0 : -1}
                  onClick={() => setHubTab('music')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hubTab === 'music'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Music className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Music</span>
                  {isPlaying && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  role="tab"
                  data-hub-tab="alerts"
                  aria-selected={hubTab === 'alerts'}
                  aria-label={unreadAlertsCount > 0 ? `Alerts, ${unreadAlertsCount} unread` : 'Alerts'}
                  tabIndex={hubTab === 'alerts' ? 0 : -1}
                  onClick={() => {
                    setHubTab('alerts');
                    markAlertsRead();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hubTab === 'alerts'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Alerts</span>
                  {unreadAlertsCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-zinc-950 text-[10px] font-bold">
                      {unreadAlertsCount}
                    </span>
                  )}
                </button>

                {currentUser?.activityAllowed && (
                  <button
                    type="button"
                    role="tab"
                    data-hub-tab="activity"
                    aria-selected={hubTab === 'activity'}
                    aria-label="Live View"
                    tabIndex={hubTab === 'activity' ? 0 : -1}
                    onClick={() => setHubTab('activity')}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      hubTab === 'activity'
                        ? 'nx-accent-bg'
                        : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Live View</span>
                  </button>
                )}

                <button
                  type="button"
                  role="tab"
                  data-hub-tab="notes"
                  aria-selected={hubTab === 'notes'}
                  aria-label={hasNewPartnerNote ? 'Notes, new partner note' : 'Notes'}
                  tabIndex={hubTab === 'notes' ? 0 : -1}
                  onClick={() => setHubTab('notes')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hubTab === 'notes'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Notes</span>
                  {hasNewPartnerNote && <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  role="tab"
                  data-hub-tab="sounds"
                  aria-selected={hubTab === 'sounds'}
                  aria-label="Sounds"
                  tabIndex={hubTab === 'sounds' ? 0 : -1}
                  onClick={() => setHubTab('sounds')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-xl text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hubTab === 'sounds'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sounds</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={`Close ${activeSkinMeta.name} ${activeSkinMeta.hubTitle}`}
                className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Partner Buzzer Strip (inside miss Nat) */}
            <div className="px-3 py-2 border-b border-[var(--nx-border)] flex items-center justify-between gap-2 bg-black/[0.02] dark:bg-white/[0.02] shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider nx-text-muted">Buzzer</span>
              <div className="flex items-center gap-1.5">
                <HubBuzzerToggle />
                <ChatBuzzerButton />
              </div>
            </div>

            {/* Body */}
            {hubTab === 'notes' && (
              <div className="p-4 space-y-4 overflow-y-auto" style={{ color: 'var(--nx-text)' }}>
                {/* Custom miss Nat Screen Messages */}
                <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      <Heart className="h-3.5 w-3.5 text-rose-500 fill-rose-500" />
                      miss Nat Messages ({customLines.length})
                    </span>
                    <span className="text-[10px] nx-text-muted">{customLineStatus || "Shows on her screen"}</span>
                  </div>
                  <form onSubmit={handleAddCustomLine} className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={120}
                      value={customLineInput}
                      onChange={(e) => setCustomLineInput(e.target.value)}
                      placeholder="Write a message for miss Nat to say..."
                      className="flex-1 rounded-xl border border-[var(--nx-border)] bg-transparent px-3 py-2 text-xs text-[var(--nx-text)] outline-none placeholder:text-[var(--nx-text-muted)] focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={!customLineInput.trim()}
                      className="px-3 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-40 shrink-0"
                      title="Save & say now"
                    >
                      Say
                    </button>
                  </form>
                  {customLines.length > 0 && (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                      {customLines.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--nx-border)] nx-card px-2.5 py-1.5 text-xs"
                        >
                          <span className="min-w-0 flex-1 truncate text-[var(--nx-text)]">{item.text}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSayCustomLine(item.text)}
                              className="px-2 py-0.5 rounded-lg nx-accent-pill text-[10px] font-semibold hover:opacity-85"
                              title="Show on screen now"
                            >
                              Say
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomLine(item.id)}
                              className="p-1 rounded-lg nx-text-muted hover:text-rose-500"
                              title="Delete message"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Shared Live Busy Note */}
                <div className="rounded-2xl border border-[var(--nx-border)] bg-black/[0.02] dark:bg-white/[0.03] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Live Busy Note (Shared)
                    </span>
                    {myLiveNote && (
                      <button
                        type="button"
                        onClick={handleClearLiveNote}
                        className="text-[11px] text-rose-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {partnerLiveNote && (
                    <div className="rounded-xl border border-[var(--nx-border)] nx-card px-3 py-2 text-xs">
                      <span className="font-semibold nx-accent-text">
                        {partner?.displayName || 'Partner'}:
                      </span>{' '}
                      {partnerLiveNote}
                    </div>
                  )}

                  <form onSubmit={handleSaveLiveNote} className="space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={140}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Quick status note for your partner..."
                        className="flex-1 rounded-xl border border-[var(--nx-border)] bg-transparent px-3 py-2 text-xs text-[var(--nx-text)] outline-none placeholder:text-[var(--nx-text-muted)] focus:border-[var(--nx-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={savingLive || !noteInput.trim()}
                        className="px-3 py-2 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-50"
                        title="Share live note"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3 nx-text-muted" />
                      {EXPIRY_OPTIONS.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setNoteExpiry(opt.minutes)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                            noteExpiry === opt.minutes
                              ? 'nx-accent-bg border-transparent'
                              : 'border-[var(--nx-border)] nx-text-muted'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </form>
                </div>

                {/* Personal Rich Note Pad */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Personal Notes ({scratchNotes.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {NOTE_TAGS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setNewTag(tag)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors ${
                            newTag === tag
                              ? 'nx-accent-bg'
                              : 'border border-[var(--nx-border)] nx-text-muted'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddScratch}
                    className="rounded-2xl border border-[var(--nx-border)] p-3 space-y-2 bg-black/[0.02] dark:bg-white/[0.02]"
                  >
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Title (optional)"
                      className="w-full bg-transparent text-xs font-semibold text-[var(--nx-text)] outline-none placeholder:text-[var(--nx-text-muted)]"
                    />
                    <textarea
                      rows={3}
                      value={newScratch}
                      onChange={(e) => setNewScratch(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          handleAddScratch(e);
                        }
                      }}
                      placeholder="Write a note, reminder, or thought... (Ctrl+Enter to save)"
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[var(--nx-text)] outline-none placeholder:text-[var(--nx-text-muted)]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newScratch.trim()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Save Note
                      </button>
                    </div>
                  </form>

                  {scratchNotes.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-4">
                      No personal notes yet. Jot anything down above!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {scratchNotes.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-2xl border p-3 text-xs space-y-1.5 ${
                            n.pinned
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                              : 'border-[var(--nx-border)] nx-card'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {n.tag && (
                                <span className="px-1.5 py-0.5 rounded-md nx-accent-pill text-[10px] font-medium shrink-0">
                                  {n.tag}
                                </span>
                              )}
                              {n.title && <span className="font-semibold truncate">{n.title}</span>}
                            </div>
                            <span className="text-[10px] nx-text-muted shrink-0">
                              {formatNoteTime(n.createdAt)}
                            </span>
                          </div>

                          {editingId === n.id ? (
                            <div className="space-y-2 pt-1">
                              <textarea
                                rows={3}
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                className="w-full rounded-xl border border-[var(--nx-border)] bg-transparent px-2.5 py-1.5 text-xs outline-none resize-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2.5 py-1 rounded-lg border border-[var(--nx-border)] text-[11px]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEditScratch(n.id)}
                                  className="px-2.5 py-1 rounded-lg nx-accent-bg text-[11px] font-medium inline-flex items-center gap-1"
                                >
                                  <Check className="h-3 w-3" /> Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <p className="flex-1 whitespace-pre-wrap break-words leading-relaxed">
                                {n.text}
                              </p>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => togglePinScratch(n.id)}
                                  className={`p-1 rounded-lg ${
                                    n.pinned ? 'nx-accent-text' : 'nx-text-muted hover:text-[var(--nx-text)]'
                                  }`}
                                  title="Pin note"
                                >
                                  <Pin className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(n.id);
                                    setEditText(n.text);
                                  }}
                                  className="p-1 rounded-lg nx-text-muted hover:text-[var(--nx-text)]"
                                  title="Edit note"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteScratch(n.id)}
                                  className="p-1 rounded-lg nx-text-muted hover:text-rose-500"
                                  title="Delete note"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'music' && (
              /* Music Mini-Hub Tab */
              <div className="p-4 space-y-4 overflow-y-auto">
                {musicToast && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-500">
                    {musicToast}
                  </div>
                )}

                {currentTrack ? (
                  <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-xl nx-accent-bg flex items-center justify-center shrink-0 overflow-hidden">
                        {currentTrack.coverUrl ? (
                          <img src={currentTrack.coverUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Disc3 className={`h-6 w-6 ${isPlaying ? 'animate-spin' : ''}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{currentTrack.title}</div>
                        <div className="text-xs nx-text-muted truncate">{currentTrack.artist}</div>
                      </div>
                      <AddToPlaylistMenu
                        track={currentTrack}
                        onAdded={(plName) => setMusicToast(`Added to "${plName}"`)}
                      />
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={onPrevTrack}
                        className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
                        aria-label="Previous track"
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={onTogglePlay}
                        className="h-10 w-10 rounded-full nx-accent-bg flex items-center justify-center shadow"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={onNextTrack}
                        className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
                        aria-label="Next track"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[var(--nx-border)] p-4 text-center space-y-1">
                    <p className="text-xs font-medium">Nothing playing right now</p>
                    <p className="text-[11px] nx-text-muted">Pick a song below to start listening while you chat.</p>
                  </div>
                )}

                {/* Live Up Next Queue (synced with NexTune) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Up Next Queue ({hubQueue.length})
                    </span>
                    {hubQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => { clearLocalQueue(); setMusicToast('Queue cleared'); }}
                        className="text-[11px] text-rose-400 hover:underline font-semibold"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {hubQueue.length === 0 ? (
                    <p className="text-[11px] nx-text-muted rounded-xl border border-dashed border-[var(--nx-border)] px-3 py-2.5 text-center">
                      Queue is empty — tap <b>⋮ → Add to queue</b> in NexTune to line up songs!
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {hubQueue.map((q, idx) => (
                        <div key={q.queueId} className="flex items-center gap-2 rounded-xl border border-[var(--nx-border)] nx-card px-2.5 py-2">
                          <span className="text-[10px] font-bold nx-text-muted w-4 shrink-0">{idx + 1}</span>
                          <div className="h-8 w-8 rounded-lg bg-violet-500/20 overflow-hidden shrink-0 flex items-center justify-center">
                            {q.coverUrl ? <img src={q.coverUrl} alt="" className="w-full h-full object-cover" /> : <Music className="h-3.5 w-3.5 text-violet-400" />}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onPlayTrack?.(q.rawTrack || q, hubQueue.map((x) => x.rawTrack || x));
                              removeFromLocalQueue(q.queueId);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="text-xs font-semibold truncate">{q.title}</div>
                            <div className="text-[10px] nx-text-muted truncate">{q.artist}</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromLocalQueue(q.queueId)}
                            className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-400 shrink-0"
                            aria-label="Remove from queue"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Quick Play Library
                    </span>
                    {onOpenMusic && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenMusic();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] nx-accent-text hover:underline"
                      >
                        Open Music <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {quickTracks.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-4">
                      No tracks in shared library yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {quickTracks.map((t) => {
                        const active = currentTrack?.id === t.id;
                        return (
                          <div
                            key={t.id}
                            className={`flex items-center justify-between gap-2 p-2 rounded-xl border text-xs ${
                              active ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]' : 'border-[var(--nx-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (active) onTogglePlay?.();
                                else onPlayTrack?.(t, quickTracks);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <span className="h-8 w-8 rounded-lg nx-accent-bg flex items-center justify-center shrink-0">
                                {active && isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
                              </span>
                              <div className="min-w-0">
                                <div className="font-medium truncate">{t.title}</div>
                                <div className="text-[10px] nx-text-muted truncate">{t.artist}</div>
                              </div>
                            </button>
                            <AddToPlaylistMenu
                              track={t}
                              onAdded={(plName) => setMusicToast(`Added to "${plName}"`)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'alerts' && (
              <div className="p-4 space-y-3 overflow-y-auto max-h-[60vh]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold">Updates &amp; Notifications</div>
                    <div className="text-[10px] nx-text-muted">Calendar, To-Do List &amp; Reminder activity</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {hubNotifications.length > 0 && (
                      <button
                        type="button"
                        onClick={markAlertsRead}
                        className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.04] text-[10px] font-medium hover:bg-white/10"
                      >
                        Mark read
                      </button>
                    )}
                    {onOpenPlans && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenPlans();
                        }}
                        className="px-2.5 py-1 rounded-lg nx-accent-bg text-[10px] font-semibold"
                      >
                        Open Plans
                      </button>
                    )}
                  </div>
                </div>

                {hubNotifications.length === 0 ? (
                  <div className="py-10 text-center text-xs nx-text-muted">
                    No updates yet. Any new To-Do, Reminder, or Calendar mark will appear here live!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {hubNotifications.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                            {n.kind === 'todo' ? 'To-Do' : n.kind === 'reminder' ? 'Reminder' : 'Calendar'}
                            {n.byName ? ` • ${n.byName}` : ''}
                          </span>
                          {n.createdAt && (
                            <span className="text-[9px] nx-text-muted">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                        <div className="text-xs leading-snug">{n.text}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {hubTab === 'activity' && currentUser?.activityAllowed && (
              <div className="p-4 space-y-3 overflow-y-auto max-h-[60vh]">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{activityPartner?.displayName || activityPartner?.username || 'Partner'} Live Monitor</span>
                    </div>
                    <div className="text-[11px] nx-text-muted">
                      {activityPartner?.isOnline ? 'Online · auto-checking every 4s' : 'Offline · auto-checking every 4s'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={activityLoading}
                    onClick={() => loadHubActivity({ silent: false })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-[11px] font-semibold hover:border-[var(--nx-accent)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${activityLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className={`rounded-2xl border p-3.5 space-y-1 ${
                  activityLive?.disguised
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[var(--nx-border)] nx-subtle'
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold opacity-75">
                      {activityLive?.disguised ? 'Stealth Status' : 'Currently In'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      activityPartner?.isOnline ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-500/20 text-zinc-400'
                    }`}>
                      {activityPartner?.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="text-sm font-bold">
                    {activityLive?.disguised ? 'In Disguised Mode' : (activityLive?.tab ? `In ${activityLive.tab}` : 'No live session yet')}
                  </div>
                  {activityLive?.detail && !activityLive?.disguised && (
                    <div className="text-xs nx-text-muted truncate">{activityLive.detail}</div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider nx-text-muted">Recent Activity</div>
                  {activityHistory.length === 0 ? (
                    <p className="text-xs nx-text-muted py-3 text-center">No recent activity recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[var(--nx-border)] max-h-44 overflow-y-auto text-xs">
                      {activityHistory.map((item) => (
                        <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${item.disguised ? 'text-amber-300' : ''}`}>
                              {item.disguised ? 'In Disguised Mode' : item.tab}
                            </div>
                            {item.detail && !item.disguised && (
                              <div className="text-[11px] nx-text-muted truncate">{item.detail}</div>
                            )}
                          </div>
                          <span className="text-[10px] nx-text-muted shrink-0">
                            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'chat' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="px-4 py-2 border-b border-[var(--nx-border)] flex items-center justify-between">
                  <span className="text-[11px] font-medium nx-text-muted">
                    Quick Chat with {partner?.displayName || 'Partner'}
                  </span>
                  {onOpenChat && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenChat();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold nx-accent-text hover:underline"
                    >
                      Full Chat <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[48vh]">
                  {chatMsgs.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-6">No recent messages.</p>
                  ) : (
                    chatMsgs.map((m) => {
                      const mine = m.senderId === currentUser.id;
                      const bodyText = m.isDeleted
                        ? 'Message deleted'
                        : chatBodies[m.id] || (m.attachments?.length ? '📎 Attachment' : '...');
                      return (
                        <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs ${
                              mine ? 'nx-accent-bg' : 'nx-subtle border border-[var(--nx-border)]'
                            }`}
                          >
                            <div className="whitespace-pre-wrap break-words">{bodyText}</div>
                          </div>
                          <span className="text-[9px] nx-text-muted mt-0.5 px-1">
                            {formatNoteTime(m.createdAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSendHubChat}
                  className="p-3 border-t border-[var(--nx-border)] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder="Quick reply..."
                    className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={!chatDraft.trim() || sendingChat}
                    className="p-2 rounded-xl nx-accent-bg disabled:opacity-50"
                    aria-label="Send quick reply"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}

            {hubTab === 'sounds' && (
              <div className="p-4 space-y-3.5 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold">Discord-Style Soundboard</div>
                    <div className="text-[11px] nx-text-muted">Tap a pad to play &amp; burst for both of you</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleSoundsMuted}
                      title={soundsMuted ? 'Unmute incoming sounds' : 'Mute incoming sounds'}
                      className={`p-2 rounded-xl border text-xs transition-colors ${
                        soundsMuted
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                          : 'border-[var(--nx-border)] nx-subtle nx-text-muted'
                      }`}
                    >
                      {soundsMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddSound((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold shadow-sm"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Sound</span>
                    </button>
                  </div>
                </div>

                {showAddSound && (
                  <form
                    onSubmit={handleCreateSound}
                    className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newSoundEmoji}
                        onChange={(e) => setNewSoundEmoji(e.target.value)}
                        maxLength={8}
                        aria-label="Sound emoji"
                        className="w-12 text-center text-lg rounded-xl border border-[var(--nx-border)] bg-black/20 py-1.5 outline-none"
                      />
                      <input
                        type="text"
                        value={newSoundName}
                        onChange={(e) => setNewSoundName(e.target.value)}
                        placeholder="Sound name (e.g. Vine Boom)"
                        className="flex-1 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {['🔊', '🎉', '💀', '😭', '🔥', '💖', '👏', '🚨', '🎺', '🥁', '😂', '✨'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setNewSoundEmoji(em)}
                          className={`h-7 w-7 rounded-lg text-sm flex items-center justify-center border transition-all ${
                            newSoundEmoji === em
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent)]/20 scale-105'
                              : 'border-[var(--nx-border)] hover:bg-black/10 dark:hover:bg-white/10'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--nx-border-strong)] py-2.5 px-3 text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
                      <Upload className="h-3.5 w-3.5 nx-accent-text" />
                      <span className="truncate">
                        {newSoundFile ? 'Audio selected — ready to save' : 'Choose audio file (MP3, WAV, OGG, M4A)'}
                      </span>
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={handleSoundFileChange}
                        className="hidden"
                      />
                    </label>

                    {soundError && <div className="text-[11px] text-rose-400">{soundError}</div>}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddSound(false)}
                        className="px-3 py-1.5 rounded-xl text-xs nx-text-muted"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!newSoundName.trim() || !newSoundFile?.audioBase64 || savingSound}
                        className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-40"
                      >
                        {savingSound ? 'Saving...' : 'Save Pad'}
                      </button>
                    </div>
                  </form>
                )}

                {soundError && !showAddSound && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-400 flex items-center justify-between gap-2">
                    <span>{soundError}</span>
                    <button type="button" onClick={loadSoundClips} className="underline font-semibold">Retry</button>
                  </div>
                )}

                {loadingSounds ? (
                  <div className="py-8 text-center text-xs nx-text-muted">Loading soundboard...</div>
                ) : soundClips.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--nx-border)] py-8 px-4 text-center space-y-1.5">
                    <div className="text-2xl">🎛️</div>
                    <div className="text-xs font-semibold">No sounds added yet</div>
                    <p className="text-[11px] nx-text-muted">
                      Tap &ldquo;Add Sound&rdquo; to upload clips and assign custom emojis.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {soundClips.map((clip) => {
                      const active = playingSoundId === clip.id;
                      return (
                        <div
                          key={clip.id}
                          onClick={() => handlePlaySoundPad(clip)}
                          className={`group relative rounded-2xl border p-3 text-center cursor-pointer transition-all select-none ${
                            active
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent)]/20 scale-[0.97] shadow-lg'
                              : 'border-[var(--nx-border)] nx-card-interactive'
                          }`}
                        >
                          <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleUpdateSoundEmoji(clip)}
                              title="Change emoji"
                              className="p-1 rounded-lg hover:bg-black/15 dark:hover:bg-white/15 nx-text-muted"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSound(clip.id)}
                              title="Delete sound"
                              className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          <div className={`text-2xl mb-1 transition-transform ${active ? 'scale-125' : ''}`}>
                            {clip.emoji || '🔊'}
                          </div>
                          <div className="text-xs font-bold truncate">{clip.name}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
