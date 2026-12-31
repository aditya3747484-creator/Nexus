import { resolveAuthMediaUrl, getSecondaryConfig } from '../utils/serverConfig.js';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { getSocket } from '../utils/socket.js';
import {
  Send,
  Smile,
  Reply,
  Pencil,
  Trash2,
  X,
  Check,
  CheckCheck,
  ChevronUp,
  ChevronDown,
  Wifi,
  WifiOff,
  ImagePlus,
  Mic,
  Search,
  Palette,
  Plus,
  Camera,
  Lock,
  Unlock,
  CalendarClock,
  Maximize2,
  Pin,
  ShieldCheck,
  Paperclip,
  FileText,
  Download,
  FolderOpen,
  MoreVertical,
  Phone,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Play,
  Clock,
  Star,
  Copy,
  ArrowLeft,
  Disc3,
  Volume2,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { nexcallManager } from '../utils/nexcallManager.js';
import { ChatBuzzerButton } from './BuzzerOverlay.jsx';
import { resolveApiUrl } from '../utils/serverConfig.js';
import EmojiPicker from './EmojiPicker.jsx';
import ChatEffects from './ChatEffects.jsx';
import SnapshotModal from './SnapshotModal.jsx';
import { ChatLockScreen, ChatLockSettingsModal, getChatLockStorageKey } from './ChatLockModal.jsx';
import ScheduleModal from './ScheduleModal.jsx';
import E2eeModal from './E2eeModal.jsx';
import MediaDocsModal from './MediaDocsModal.jsx';
import { resolveEffectiveStatus } from '../utils/presenceStatuses.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from '../utils/e2ee.js';
import { triggerEmojiBurst } from '../utils/emojiBurst.js';
import { extractYouTubeFromText } from '../utils/youtube.js';
import {
  ensureRelaySession,
  loadCachedRelaySession,
  submitToRelay,
  pullPendingFromRelay,
  ackRelayDelivery,
  connectRelayWebSocket,
  generateClientUuid,
  getOrCreateDeviceId
} from '../utils/relayClient.js';
import { saveRelayMessages, getRelayMessages, nextClientSeq } from '../utils/relayDb.js';
import { getServerStatus, subscribeServerStatus, markServerOfflineMaybe, checkServerHealthNow } from '../utils/serverHealth.js';

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥'];

const CHAT_THEMES = {
  default: {
    name: 'Classic',
    bgClass: 'chat-theme-default',
    sentBubble: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-indigo-600 to-violet-600 text-white',
    avatarRing: 'ring-indigo-500/35',
    accentDot: 'bg-indigo-500',
    swatch: 'from-indigo-500 via-violet-500 to-slate-900'
  },
  aurora: {
    name: 'Aurora',
    bgClass: 'chat-theme-aurora',
    sentBubble: 'bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-emerald-500 to-indigo-600 text-white',
    avatarRing: 'ring-emerald-400/45',
    accentDot: 'bg-emerald-400',
    swatch: 'from-emerald-400 via-sky-500 to-violet-600'
  },
  sunset: {
    name: 'Sunset',
    bgClass: 'chat-theme-sunset',
    sentBubble: 'bg-gradient-to-br from-orange-500 via-rose-500 to-pink-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-orange-500 to-rose-600 text-white',
    avatarRing: 'ring-orange-400/45',
    accentDot: 'bg-orange-500',
    swatch: 'from-amber-400 via-orange-500 to-rose-600'
  },
  lavender: {
    name: 'Lavender',
    bgClass: 'chat-theme-lavender',
    sentBubble: 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-violet-500 to-fuchsia-600 text-white',
    avatarRing: 'ring-violet-400/45',
    accentDot: 'bg-violet-500',
    swatch: 'from-violet-400 via-purple-500 to-fuchsia-500'
  },
  whatsapp: {
    name: 'WhatsApp',
    bgClass: 'chat-theme-whatsapp',
    sentBubble: 'bg-[#d9fdd3] dark:bg-[#005c4b] text-zinc-900 dark:text-zinc-50 shadow-sm',
    sendBtn: 'bg-[#00a884] text-white',
    avatarRing: 'ring-emerald-500/40',
    accentDot: 'bg-[#00a884]',
    swatch: 'from-emerald-400 via-teal-600 to-slate-900'
  },
  midnight: {
    name: 'Midnight',
    bgClass: 'chat-theme-midnight',
    sentBubble: 'bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-sky-500 to-blue-700 text-white',
    avatarRing: 'ring-sky-400/45',
    accentDot: 'bg-sky-500',
    swatch: 'from-sky-400 via-blue-600 to-slate-950'
  },
  rose: {
    name: 'Rose',
    bgClass: 'chat-theme-rose',
    sentBubble: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-rose-500 to-pink-600 text-white',
    avatarRing: 'ring-rose-400/45',
    accentDot: 'bg-rose-500',
    swatch: 'from-rose-400 via-pink-500 to-rose-950'
  },
  ocean: {
    name: 'Ocean',
    bgClass: 'chat-theme-ocean',
    sentBubble: 'bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-teal-500 to-cyan-600 text-white',
    avatarRing: 'ring-teal-400/45',
    accentDot: 'bg-teal-500',
    swatch: 'from-teal-400 via-cyan-500 to-slate-900'
  },
  obsidian: {
    name: 'Dark Night',
    bgClass: 'chat-theme-obsidian',
    sentBubble: 'bg-gradient-to-br from-indigo-600 to-purple-700 text-white shadow-sm',
    sendBtn: 'bg-gradient-to-tr from-indigo-600 to-purple-700 text-white',
    avatarRing: 'ring-indigo-400/50',
    accentDot: 'bg-zinc-900 ring-1 ring-indigo-400',
    swatch: 'from-indigo-700 via-purple-800 to-black'
  }
};

const CHAT_EFFECTS = [
  { id: 'none', label: 'None' },
  { id: 'snow', label: 'Falling Snow' },
  { id: 'rain', label: 'Light Rain' },
  { id: 'hearts', label: 'Floating Hearts' },
  { id: 'starlight', label: 'Starlight' }
];

function getInitials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?';
}

function formatTime(iso, withSeconds = false) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {})
  });
}

function formatLastSeen(iso, nowMs = Date.now()) {
  if (!iso) return 'Offline';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Offline';
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 45) return `Last seen just now (${formatTime(iso, true)})`;
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return `Last seen ${mins}m ago (${formatTime(iso)})`;
  }
  const today = new Date(nowMs);
  if (date.toDateString() === today.toDateString()) {
    return `Last seen today at ${formatTime(iso, true)}`;
  }
  const yesterday = new Date(nowMs - 86400000);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Last seen yesterday at ${formatTime(iso)}`;
  }
  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${formatTime(iso)}`;
}

function formatDateLabel(iso) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDuration(sec = 0) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore autoplay restrictions
  }
}

function compressPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (file.type === 'image/gif') {
        const base64 = String(reader.result).split(',')[1];
        resolve({ mimeType: 'image/gif', dataBase64: base64, previewUrl: reader.result });
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          mimeType: 'image/jpeg',
          dataBase64: dataUrl.split(',')[1],
          previewUrl: dataUrl
        });
      };
      img.onerror = () => reject(new Error('Could not process image.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readDocumentFile(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error(`"${file.name}" is over the 5 MB limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      resolve({
        fileName: file.name || 'document',
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataBase64: base64
      });
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

const URL_REGEX = /((?:https?:\/\/|www\.)[^\s<]+)/gi;

function renderMessageText(text, isMine, isWhatsappTheme) {
  if (!text) return null;
  const parts = [];
  let lastIndex = 0;
  let match;
  URL_REGEX.lastIndex = 0;

  while ((match = URL_REGEX.exec(text)) !== null) {
    const start = match.index;
    let rawUrl = match[0];
    let trailing = '';

    while (/[.,)!?\]]$/.test(rawUrl)) {
      trailing = rawUrl.slice(-1) + trailing;
      rawUrl = rawUrl.slice(0, -1);
    }

    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }

    const href = rawUrl.toLowerCase().startsWith('http') ? rawUrl : `https://${rawUrl}`;
    let isSafe = false;
    try {
      const parsed = new URL(href);
      isSafe = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      isSafe = false;
    }

    if (isSafe) {
      parts.push(
        <a
          key={`${start}-${rawUrl}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline underline-offset-2 break-all ${
            isMine && !isWhatsappTheme
              ? 'text-white/95 hover:text-white decoration-white/70'
              : 'text-indigo-600 dark:text-sky-400 hover:opacity-80'
          }`}
        >
          {rawUrl}
        </a>
      );
    } else {
      parts.push(rawUrl);
    }

    if (trailing) parts.push(trailing);
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export default function ChatView({ currentUser, embedded = false, floatingBanner = null, onExpandChat = null, onBack = null, onOpenCalls = null }) {
  const [partner, setPartner] = useState(null);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);

  const [draft, setDraft] = useState('');
  const [ntQuick, setNtQuick] = useState({ open: false, source: 'nextube', loading: false, query: '', items: [], error: '', playingId: null });
  const [pendingPhotos, setPendingPhotos] = useState([]);
  const [pendingDocs, setPendingDocs] = useState([]);
  const [showMediaDocs, setShowMediaDocs] = useState(false);
  const [myPresence, setMyPresence] = useState({ key: 'active', emoji: '🟢', label: 'Active Now' });
  const [myPrivacy, setMyPrivacy] = useState(null);
  const [statusPopupOpen, setStatusPopupOpen] = useState(false);
  const [swipeState, setSwipeState] = useState({ msgId: null, offset: 0 });
  const swipeRef = useRef({ msgId: null, startX: 0, startY: 0, axis: null, triggered: false, offset: 0 });
  const suppressClickRef = useRef(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMsg, setEditingMsg] = useState(null);
  const [selectedMsgId, setSelectedMsgId] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), selectedMsgId ? 1000 : 10000);
    return () => clearInterval(timer);
  }, [selectedMsgId]);
  const [showEmojis, setShowEmojis] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null);
  const [doubleTapHeartMsgId, setDoubleTapHeartMsgId] = useState(null);
  const lastTapRef = useRef({ msgId: null, at: 0 });
  const doubleTapTimerRef = useRef(null);


  const [openMsgMenuId, setOpenMsgMenuId] = useState(null);
  const [favouriteMsgIds, setFavouriteMsgIds] = useState(() => new Set());
  const [showThemes, setShowThemes] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [chatThemeKey, setChatThemeKey] = useState(() => {
    return localStorage.getItem('nexus_chat_theme') || 'default';
  });
  const [chatEffect, setChatEffect] = useState(() => {
    return localStorage.getItem('nexus_chat_effect') || 'none';
  });
  const [customWallpaper, setCustomWallpaper] = useState(() => {
    return localStorage.getItem('nexus_chat_custom_wallpaper') || '';
  });
  const wallpaperInputRef = useRef(null);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [showPinMenu, setShowPinMenu] = useState(false);
  const [showSoundboard, setShowSoundboard] = useState(false);
  const [soundClips, setSoundClips] = useState([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [playingSoundId, setPlayingSoundId] = useState(null);
  const [soundError, setSoundError] = useState('');
  const chatSoundAudioRef = useRef(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const DISAPPEAR_OPTIONS = [
    { label: 'Off', seconds: 0 },
    { label: '30s', seconds: 30 },
    { label: '5m', seconds: 300 },
    { label: '1h', seconds: 3600 },
    { label: '24h', seconds: 86400 },
    { label: '7d', seconds: 604800 }
  ];
  const [disappearSeconds, setDisappearSeconds] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(`nexus_disappear_sec_${currentUser.id}`));
      return [0, 30, 300, 3600, 86400, 604800].includes(saved) ? saved : 0;
    } catch {
      return 0;
    }
  });
  const setDisappearTimer = (sec) => {
    setDisappearSeconds(sec);
    try {
      localStorage.setItem(`nexus_disappear_sec_${currentUser.id}`, String(sec));
    } catch {}
  };
  const formatRemaining = (iso) => {
    if (!iso) return '';
    const ms = new Date(iso).getTime() - Date.now();
    if (ms <= 0) return 'expiring';
    const s = Math.ceil(ms / 1000);
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.ceil(s / 60)}m`;
    if (s < 86400) return `${Math.ceil(s / 3600)}h`;
    return `${Math.ceil(s / 86400)}d`;
  };
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setMessages((prev) =>
        prev.some((m) => !m.isDeleted && m.expiresAt && new Date(m.expiresAt).getTime() <= now)
          ? prev.map((m) =>
              !m.isDeleted && m.expiresAt && new Date(m.expiresAt).getTime() <= now
                ? { ...m, isDeleted: true, body: '', attachments: [] }
                : m
            )
          : prev
      );
    }, 5000);
    return () => clearInterval(t);
  }, []);
  const [scheduledMessages, setScheduledMessages] = useState([]);
  const [showLockSettings, setShowLockSettings] = useState(false);
  const [showE2eeModal, setShowE2eeModal] = useState(false);
  const [e2eeState, setE2eeState] = useState({ key: null, enabled: false, fingerprint: '' });
  const [decryptedMap, setDecryptedMap] = useState({});
  const decryptedCacheRef = useRef({});
  const plaintextByClientIdRef = useRef(new Map());
  const unlockSessionKey = `nexus_chat_unlocked_${currentUser.id}`;
  const [hasChatLock, setHasChatLock] = useState(() =>
    Boolean(localStorage.getItem(getChatLockStorageKey(currentUser.id)))
  );
  const [isChatLocked, setIsChatLocked] = useState(() =>
    Boolean(localStorage.getItem(getChatLockStorageKey(currentUser.id))) &&
    sessionStorage.getItem(`nexus_chat_unlocked_${currentUser.id}`) !== '1'
  );
  const hasChatLockRef = useRef(hasChatLock);
  hasChatLockRef.current = hasChatLock;
  const [lightboxUrl, setLightboxUrl] = useState('');
  const [activeYtItem, setActiveYtItem] = useState(null);
  const [sending, setSending] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [relaySession, setRelaySession] = useState(null);
  const [relayStatus, setRelayStatus] = useState('idle'); // 'idle' | 'relay_active' | 'relay_unavailable'
  const [relayWsConnected, setRelayWsConnected] = useState(false);
  const [voicePlaybackRate, setVoicePlaybackRate] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('nexus_voice_speed') || '1');
      return [1, 1.5, 2].includes(saved) ? saved : 1;
    } catch {
      return 1;
    }
  });
  const cycleVoiceSpeed = useCallback((e) => {
    e.stopPropagation();
    setVoicePlaybackRate((prev) => {
      const next = prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1;
      try { localStorage.setItem('nexus_voice_speed', String(next)); } catch {}
      return next;
    });
  }, []);
  const [outbox, setOutbox] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`nexus_outbox_${currentUser.id}`) || '[]');
    } catch {
      return [];
    }
  });
  const outboxSyncingRef = useRef(false);
  const [error, setError] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [serverStatus, setServerStatus] = useState(() => getServerStatus());
  const [socketEpoch, setSocketEpoch] = useState(0);
  const [callLogs, setCallLogs] = useState(() => nexcallManager.getCachedCallHistory());
  const [showCallLogsModal, setShowCallLogsModal] = useState(false);

  useEffect(() => {
    let active = true;
    const loadCalls = () => {
      nexcallManager.fetchCallHistory().then((list) => {
        if (active) setCallLogs(list);
      }).catch(() => {});
    };
    loadCalls();
    const onSignal = (ev) => {
      if (ev?.detail?.type === 'call:ended') loadCalls();
    };
    window.addEventListener('nexus:call-history-updated', loadCalls);
    window.addEventListener('nexus:call-signal', onSignal);
    return () => {
      active = false;
      window.removeEventListener('nexus:call-history-updated', loadCalls);
      window.removeEventListener('nexus:call-signal', onSignal);
    };
  }, []);

  const timelineItems = useMemo(() => {
    const msgItems = messages.map((m) => ({
      _kind: 'message',
      _key: `m-${m.id}`,
      createdAt: m.createdAt,
      msg: m
    }));
    const oldestMsgMs = messages.length > 0
      ? Math.min(...messages.map((m) => new Date(m.createdAt).getTime() || Date.now()))
      : 0;
    const callItems = callLogs
      .filter((c) => {
        if (!c?.startedAt) return false;
        const ts = new Date(c.startedAt).getTime();
        return messages.length === 0 || ts >= oldestMsgMs - 6 * 3600 * 1000;
      })
      .map((c) => ({
        _kind: 'call',
        _key: `c-${c.callId}`,
        createdAt: c.startedAt,
        call: c
      }));
    return [...msgItems, ...callItems].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [messages, callLogs]);

  const [showScrollDown, setShowScrollDown] = useState(false);
  const [unreadWhileAway, setUnreadWhileAway] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);

  // Voice note state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordSecondsRef = useRef(0);

  // Search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const socketRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);
  const bottomRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const docInputRef = useRef(null);

  const theme = CHAT_THEMES[chatThemeKey] || CHAT_THEMES.default;

  const selectTheme = (key) => {
    setChatThemeKey(key);
    localStorage.setItem('nexus_chat_theme', key);
    apiFetch('/api/account/preferences', { method: 'PUT', body: JSON.stringify({ chatTheme: key }) }).catch(() => {});
    if (customWallpaper) {
      localStorage.removeItem('nexus_chat_custom_wallpaper');
      setCustomWallpaper('');
    }
    setShowThemes(false);
  };

  const selectEffect = (effectId) => {
    setChatEffect(effectId);
    localStorage.setItem('nexus_chat_effect', effectId);
    setShowThemes(false);
  };

  const handleWallpaperUpload = async (file) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      const dataUrl = `data:${compressed.mimeType};base64,${compressed.dataBase64}`;
      localStorage.setItem('nexus_chat_custom_wallpaper', dataUrl);
      setCustomWallpaper(dataUrl);
      setShowThemes(false);
    } catch {
      setError('Could not load wallpaper image.');
    }
  };

  const clearCustomWallpaper = () => {
    localStorage.removeItem('nexus_chat_custom_wallpaper');
    setCustomWallpaper('');
  };

  useEffect(() => {
    loadE2eeState(currentUser.id).then(setE2eeState);
  }, [currentUser.id]);

  useEffect(() => {
    decryptedCacheRef.current = {};
    setDecryptedMap({});
  }, [e2eeState.key]);

  useEffect(() => {
    let cancelled = false;
    async function decryptAll() {
      const cache = decryptedCacheRef.current;
      const additions = {};
      let hasNew = false;
      for (const m of messages) {
        if (m.body && isEncryptedPayload(m.body) && !cache[m.id]) {
          const cachedPlain = m.clientMessageId ? plaintextByClientIdRef.current.get(m.clientMessageId) : null;
          const res = cachedPlain !== undefined && cachedPlain !== null
            ? { text: cachedPlain, locked: false }
            : await decryptText(m.body, e2eeState.key);
          additions[m.id] = res;
          if (!res.locked) cache[m.id] = res;
          hasNew = true;
        }
        if (m.replyTo?.body && isEncryptedPayload(m.replyTo.body) && !cache[`reply:${m.id}`]) {
          const res = await decryptText(m.replyTo.body, e2eeState.key);
          additions[`reply:${m.id}`] = res;
          if (!res.locked) cache[`reply:${m.id}`] = res;
          hasNew = true;
        }
      }
      if (!cancelled && hasNew) {
        setDecryptedMap((prev) => ({ ...prev, ...additions }));
      }
    }
    decryptAll();
    return () => {
      cancelled = true;
    };
  }, [messages, e2eeState.key]);

  const getDisplayBody = (msg) => {
    if (!msg?.body) return '';
    if (msg.clientMessageId && plaintextByClientIdRef.current.has(msg.clientMessageId)) {
      return plaintextByClientIdRef.current.get(msg.clientMessageId);
    }
    if (decryptedMap[msg.id]?.text !== undefined) {
      return decryptedMap[msg.id].text;
    }
    if (isEncryptedPayload(msg.body)) {
      return 'Decrypting…';
    }
    return msg.body;
  };

  const getReplyDisplayBody = (msg) => {
    if (!msg?.replyTo?.body) return '';
    if (decryptedMap[`reply:${msg.id}`]?.text !== undefined) {
      return decryptedMap[`reply:${msg.id}`].text;
    }
    if (isEncryptedPayload(msg.replyTo.body)) {
      return 'Encrypted message';
    }
    return msg.replyTo.body;
  };

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior });
    setShowScrollDown(false);
  }, []);

  const markMessagesRead = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    setUnreadWhileAway(0);
    document.title = 'Nexus Chat';
    apiFetch('/api/messages/read', { method: 'POST' }).catch(() => {});
  }, []);

  const loadConversation = useCallback(async () => {
    try {
      apiFetch('/api/status/presence').then((r) => { if (r?.mine) setMyPresence(r.mine); if (r?.privacy) setMyPrivacy(r.privacy); }).catch(() => {});
      const [partnerRes, msgsRes, schedRes] = await Promise.all([
        apiFetch('/api/messages/partner'),
        apiFetch('/api/messages?limit=40'),
        apiFetch('/api/messages/scheduled').catch(() => ({ scheduled: [] }))
      ]);
      setOfflineMode(false);
      setRelayStatus('idle');
      setScheduledMessages(schedRes.scheduled || []);
      setPartner(partnerRes.partner);
      const loadedMsgs = msgsRes.messages || [];
      setMessages(loadedMsgs);
      saveRelayMessages(loadedMsgs);
      ensureRelaySession(currentUser.id).then((sess) => { if (sess) setRelaySession(sess); });
      try {
        if (partnerRes.partner) {
          localStorage.setItem(`nexus_cached_partner_${currentUser.id}`, JSON.stringify(partnerRes.partner));
        }
        localStorage.setItem(`nexus_cached_msgs_${currentUser.id}`, JSON.stringify(loadedMsgs.slice(-60)));
      } catch {
        // Ignore storage quota errors on mobile
      }
      setHasMore(Boolean(msgsRes.hasMore));
      setNextCursor(msgsRes.nextCursor || null);
      setTimeout(() => scrollToBottom('auto'), 40);
      markMessagesRead();
    } catch (err) {
      try {
        const sess = await loadCachedRelaySession();
        if (sess) setRelaySession(sess);
        const cachedPartner = localStorage.getItem(`nexus_cached_partner_${currentUser.id}`);
        if (cachedPartner) {
          setPartner(JSON.parse(cachedPartner));
        } else if (sess?.partner) {
          setPartner(sess.partner);
        } else if (sess?.partnerId) {
          setPartner({ id: sess.partnerId, username: 'partner', displayName: 'Partner', isOnline: false });
        }
        const idbMsgs = await getRelayMessages(120);
        if (idbMsgs.length > 0) {
          setMessages(idbMsgs);
        } else {
          const cachedMsgs = localStorage.getItem(`nexus_cached_msgs_${currentUser.id}`);
          if (cachedMsgs) setMessages(JSON.parse(cachedMsgs));
        }
        if (!getServerStatus().online) setOfflineMode(true);
        setTimeout(() => scrollToBottom('auto'), 40);
      } catch {
        setError(err.message);
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [currentUser.id, scrollToBottom, markMessagesRead, socketEpoch]);

  useEffect(() => {
    loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    if (messages.length > 0) {
      try {
        localStorage.setItem(`nexus_cached_msgs_${currentUser.id}`, JSON.stringify(messages.slice(-60)));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [messages, currentUser.id]);

  const flushOutbox = useCallback(async () => {
    if (outboxSyncingRef.current) return;
    let queue = [];
    try {
      queue = JSON.parse(localStorage.getItem(`nexus_outbox_${currentUser.id}`) || '[]');
    } catch {
      queue = [];
    }
    if (queue.length === 0) return;

    outboxSyncingRef.current = true;
    try {
      const remaining = [...queue];
      while (remaining.length > 0) {
        const item = remaining[0];
        try {
          await apiFetch('/api/messages', {
            method: 'POST',
            body: JSON.stringify({
              body: item.outboundBody,
              replyToId: item.replyToId || null,
              attachments: item.attachments || [],
              clientMessageId: item.clientMessageId || null,
              senderDeviceId: item.senderDeviceId || getOrCreateDeviceId(),
              clientSequenceNumber: item.clientSequenceNumber || 0
            })
          });
          setOfflineMode(false);
        } catch (fedoraErr) {
          if (getServerStatus().online || getSecondaryConfig().secondaryUrl) break;
          const sess = relaySession || (await loadCachedRelaySession());
          const canUseRelay =
            sess?.token &&
            sess?.relayUrl &&
            (!item.attachments || item.attachments.length === 0) &&
            (partner?.id || sess.partnerId);
          if (!canUseRelay) throw fedoraErr;

          const clientMsgId = item.clientMessageId || generateClientUuid();
          await submitToRelay(sess, {
            client_message_id: clientMsgId,
            recipient_id: partner?.id || sess.partnerId,
            encrypted_payload: item.outboundBody,
            sender_device_id: item.senderDeviceId || getOrCreateDeviceId(),
            client_sequence_number: item.clientSequenceNumber || 0,
            created_at: item.createdAt || new Date().toISOString()
          });
          const relayMsg = {
            id: clientMsgId,
            clientMessageId: clientMsgId,
            senderId: currentUser.id,
            recipientId: partner?.id || sess.partnerId,
            body: item.outboundBody,
            createdAt: item.createdAt || new Date().toISOString(),
            viaRelay: true,
            syncStatus: 'pending',
            deliveryStatus: 'pending',
            attachments: [],
            reactions: []
          };
          setMessages((prev) =>
            prev.some((m) => m.clientMessageId === clientMsgId || m.id === clientMsgId)
              ? prev
              : [...prev, relayMsg]
          );
          saveRelayMessages([relayMsg]);
          setRelayStatus('relay_active');
        }
        remaining.shift();
        localStorage.setItem(`nexus_outbox_${currentUser.id}`, JSON.stringify(remaining));
        setOutbox([...remaining]);
      }
    } catch {
      // Stop flushing until server or relay is reachable again
    } finally {
      outboxSyncingRef.current = false;
    }
  }, [currentUser.id]);

  useEffect(() => {
    loadCachedRelaySession().then((sess) => {
      if (sess) setRelaySession(sess);
    });
  }, []);

  useEffect(() => {
    if (socketConnected) {
      setOfflineMode(false);
      setRelayStatus('idle');
      flushOutbox().then(() => {
        ensureRelaySession(currentUser.id).then((sess) => { if (sess) setRelaySession(sess); });
      });
    }
  }, [socketConnected, flushOutbox, socketEpoch]);

  useEffect(() => {
    let wasOnline = getServerStatus().online;
    return subscribeServerStatus((st) => {
      if (!st.online) {
        setOfflineMode(true);
      } else if (!wasOnline && st.online) {
        setOfflineMode(false);
        setRelayStatus('idle');
        flushOutbox();
        loadConversation();
      }
      wasOnline = st.online;
    });
  }, [flushOutbox, loadConversation]);


  // Auto-recover from offlineMode as soon as Fedora /api/health is reachable again
  useEffect(() => {
    if (!offlineMode) return undefined;
    const probe = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const st = await checkServerHealthNow();
        if (st?.online) {
          setOfflineMode(false);
          setRelayStatus('idle');
          flushOutbox();
          loadConversation();
        }
      } catch {
        // Still offline
      }
    };
    const t = setInterval(probe, 10000);
    return () => clearInterval(t);
  }, [offlineMode, loadConversation]);

  // Real-Time Cloudflare Relay WebSocket + adaptive fallback polling when Fedora is offline
  useEffect(() => {
    if (!offlineMode) {
      setRelayWsConnected(false);
      return undefined;
    }
    let cancelled = false;
    let disconnectWs = () => {};
    let wsLive = false;

    const mapRelayRow = (r) => ({
      id: r.client_message_id,
      clientMessageId: r.client_message_id,
      senderId: r.sender_id,
      recipientId: r.recipient_id,
      body: r.encrypted_payload,
      createdAt: r.created_at,
      relayReceivedAt: r.relay_received_at,
      fedoraSyncedAt: r.fedora_synced_at,
      deliveredAt: r.delivered_at,
      readAt: r.read_at,
      viaRelay: true,
      syncStatus: r.sync_status,
      deliveryStatus: r.delivery_status,
      attachments: [],
      reactions: []
    });

    const mergeRelayMessages = (mapped, sess) => {
      if (!mapped.length) return;
      const deliveredIds = [];
      for (const m of mapped) {
        if (m.recipientId === currentUser.id && m.deliveryStatus === 'pending') {
          deliveredIds.push(m.clientMessageId);
        }
      }
      setMessages((prev) => {
        const byKey = new Map(prev.map((m) => [m.clientMessageId || m.id, m]));
        for (const m of mapped) {
          const existing = byKey.get(m.clientMessageId);
          byKey.set(m.clientMessageId, existing ? { ...existing, ...m, optimistic: false } : m);
        }
        return Array.from(byKey.values()).sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });
      saveRelayMessages(mapped);
      if (deliveredIds.length > 0 && sess) {
        ackRelayDelivery(sess, { deliveredIds, readIds: deliveredIds });
      }
    };

    const pollRelay = async () => {
      if (cancelled || document.visibilityState === 'hidden' || getServerStatus().online || getSecondaryConfig().secondaryUrl) return;
      const sess = relaySession || (await loadCachedRelaySession());
      if (!sess?.token || !sess?.relayUrl) {
        if (!cancelled) setRelayStatus('no_token');
        return;
      }
      try {
        const res = await pullPendingFromRelay(sess);
        if (cancelled) return;
        setRelayStatus('relay_active');
        const rows = Array.isArray(res?.messages) ? res.messages : [];
        if (rows.length > 0) {
          mergeRelayMessages(rows.map(mapRelayRow), sess);
        }
      } catch {
        if (!cancelled) setRelayStatus('relay_unavailable');
      }
    };

    (async () => {
      if (getServerStatus().online || getSecondaryConfig().secondaryUrl) return;
      const sess = relaySession || (await loadCachedRelaySession());
      if (cancelled) return;
      if (sess?.token && sess?.relayUrl) {
        disconnectWs = connectRelayWebSocket(sess, {
          onStatus: (up) => {
            wsLive = up;
            if (!cancelled) {
              setRelayWsConnected(up);
              if (up) setRelayStatus('relay_active');
            }
          },
          onMessage: (row) => {
            if (cancelled) return;
            const mapped = mapRelayRow(row);
            mergeRelayMessages([mapped], sess);
            if (mapped.senderId !== currentUser.id) {
              if (document.visibilityState !== 'visible') playSoftChime();
              setTimeout(() => scrollToBottom('smooth'), 40);
            }
          },
          onDelivery: ({ deliveredIds = [], readIds = [], at }) => {
            if (cancelled) return;
            const dSet = new Set(deliveredIds);
            const rSet = new Set(readIds);
            setMessages((prev) =>
              prev.map((m) => {
                const key = m.clientMessageId || m.id;
                if (!dSet.has(key) && !rSet.has(key)) return m;
                return {
                  ...m,
                  deliveredAt: m.deliveredAt || at,
                  readAt: rSet.has(key) ? (m.readAt || at) : m.readAt,
                  deliveryStatus: rSet.has(key) ? 'read' : (m.deliveryStatus === 'read' ? 'read' : 'delivered')
                };
              })
            );
          },
          onSynced: ({ syncedIds = [], fedoraSyncedAt }) => {
            if (cancelled) return;
            const sSet = new Set(syncedIds);
            setMessages((prev) =>
              prev.map((m) =>
                sSet.has(m.clientMessageId || m.id)
                  ? { ...m, syncStatus: 'synchronised', fedoraSyncedAt: fedoraSyncedAt || m.fedoraSyncedAt }
                  : m
              )
            );
          }
        });
      }
      await pollRelay();
    })();

    const timer = setInterval(() => {
      if (!wsLive) pollRelay();
    }, 2500);
    const syncRefreshTimer = setInterval(pollRelay, 15000);

    return () => {
      cancelled = true;
      disconnectWs();
      clearInterval(timer);
      clearInterval(syncRefreshTimer);
    };
  }, [offlineMode, relaySession, currentUser.id, scrollToBottom]);

  useEffect(() => {
    if (outbox.length === 0) return;
    const onOnline = () => flushOutbox();
    const timer = setInterval(flushOutbox, 15000);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [outbox.length, flushOutbox]);

  // Auto-scroll when partner starts typing
  useEffect(() => {
    if (partnerTyping) {
      setTimeout(() => scrollToBottom('smooth'), 40);
    }
  }, [partnerTyping, scrollToBottom]);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        markMessagesRead();
      }
    };
    const refreshPartner = () => {
      if (document.visibilityState !== 'visible') return;
      apiFetch('/api/messages/partner')
        .then((res) => {
          if (res.partner) setPartner(res.partner);
        })
        .catch(() => {});
    };
    const onVisible = () => {
      onFocusOrVisible();
      refreshPartner();
    };
    const intervalId = setInterval(refreshPartner, 20000);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      document.title = 'Nexus Chat';
    };
  }, [markMessagesRead]);

  useEffect(() => {
    const unsub = subscribeServerStatus((st) => setServerStatus(st));
    const onSwitched = () => setSocketEpoch((n) => n + 1);
    window.addEventListener('nexus-server-switched', onSwitched);
    return () => {
      unsub();
      window.removeEventListener('nexus-server-switched', onSwitched);
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    setSocketConnected(Boolean(socket.connected));

    const heartbeatInterval = setInterval(() => {
      if (socket.connected) {
        socket.emit('presence:heartbeat');
      }
    }, 25000);

    const onConnect = () => {
      setSocketConnected(true);
      socket.emit('presence:heartbeat');
      Promise.all([
        apiFetch('/api/messages/partner'),
        apiFetch('/api/messages?limit=40')
      ])
        .then(([partnerRes, msgRes]) => {
          if (partnerRes.partner) setPartner(partnerRes.partner);
          setMessages((prev) => {
            const byKey = new Map();
            for (const m of prev) {
              byKey.set(m.clientMessageId || m.id, m);
            }
            for (const m of msgRes.messages || []) {
              byKey.set(m.clientMessageId || m.id, m);
            }
            return Array.from(byKey.values()).sort(
              (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
            );
          });
          markMessagesRead();
        })
        .catch(() => {});
    };

    const onDisconnect = (reason) => {
      setSocketConnected(false);
      setPartnerTyping(false);
      if (reason !== 'io client disconnect' && hasChatLockRef.current) {
        sessionStorage.removeItem(unlockSessionKey);
        setIsChatLocked(true);
      }
    };

    const handleWindowOffline = () => {
      if (hasChatLockRef.current) {
        sessionStorage.removeItem(unlockSessionKey);
        setIsChatLocked(true);
      }
    };
    window.addEventListener('offline', handleWindowOffline);

    const onPresenceUpdate = ({ userId, isOnline, lastSeenAt, hidden }) => {
      setPartner((prev) => {
        if (!prev || prev.id !== userId) return prev;
        return {
          ...prev,
          isOnline: Boolean(isOnline),
          presenceHidden: typeof hidden === 'boolean' ? hidden : prev.presenceHidden,
          lastSeenAt: isOnline ? prev.lastSeenAt : (lastSeenAt !== undefined ? lastSeenAt : prev.lastSeenAt)
        };
      });
    };

    const onPresenceStatusUpdated = ({ userId, availability }) => {
      if (currentUser?.id && userId === currentUser.id) {
        if (availability) setMyPresence(availability);
        return;
      }
      setPartner((prev) => {
        if (!prev || prev.id !== userId) return prev;
        return { ...prev, availability: availability || null };
      });
    };

    const onTypingUpdate = ({ userId, isTyping }) => {
      setPartner((prev) => {
        if (prev && prev.id === userId) {
          setPartnerTyping(Boolean(isTyping));
        }
        return prev;
      });
    };

    const onMessageNew = (msg) => {
      setMessages((prev) => {
        const idx = prev.findIndex(
          (m) => m.id === msg.id || (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
        );
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = { ...prev[idx], ...msg, optimistic: false };
          return next;
        }
        return [...prev, msg];
      });
      if (msg.senderId !== currentUser.id) {
        setPartnerTyping(false);
        if (document.visibilityState !== 'visible') {
          playSoftChime();
          setUnreadWhileAway((n) => {
            const next = n + 1;
            document.title = `(${next}) Nexus Chat`;
            return next;
          });
        } else {
          markMessagesRead();
        }
      }
      setTimeout(() => scrollToBottom('smooth'), 50);
    };

    const onMessagesRead = ({ messageIds = [], readAt }) => {
      const idSet = new Set(messageIds.map((id) => String(id)));
      setMessages((prev) =>
        prev.map((m) => (idSet.has(String(m.id)) ? { ...m, readAt, deliveryStatus: 'read' } : m))
      );
    };

    const onMessageReaction = ({ messageId, reactions }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions } : m))
      );
    };

    const onMessageUpdated = (updated) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === updated.id
            ? { ...m, body: updated.body, isEdited: true, editedAt: updated.editedAt }
            : m
        )
      );
    };

    const onMessageDeleted = (deleted) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === deleted.id
            ? { ...m, body: '', attachments: [], reactions: [], isDeleted: true, deletedAt: deleted.deletedAt }
            : m
        )
      );
    };

    const onScheduledSent = ({ scheduledId }) => {
      setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
    };

    const onChatCleared = () => {
      setMessages([]);
      setHasMore(false);
      setNextCursor(null);
      setReplyTo(null);
      setEditingMsg(null);
      setSelectedMsgId(null);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('status:presence_updated', onPresenceStatusUpdated);
    socket.on('typing:update', onTypingUpdate);
    socket.on('message:new', onMessageNew);
    socket.on('messages:read', onMessagesRead);
    socket.on('message:reaction', onMessageReaction);
    socket.on('message:updated', onMessageUpdated);
    socket.on('message:deleted', onMessageDeleted);
    socket.on('message:scheduled_sent', onScheduledSent);
    socket.on('chat:cleared', onChatCleared);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      window.removeEventListener('offline', handleWindowOffline);
      clearInterval(heartbeatInterval);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('status:presence_updated', onPresenceStatusUpdated);
      socket.off('typing:update', onTypingUpdate);
      socket.off('message:new', onMessageNew);
      socket.off('messages:read', onMessagesRead);
      socket.off('message:reaction', onMessageReaction);
      socket.off('message:updated', onMessageUpdated);
      socket.off('message:deleted', onMessageDeleted);
      socket.off('message:scheduled_sent', onScheduledSent);
      socket.off('chat:cleared', onChatCleared);
    };
  }, [currentUser.id, scrollToBottom, markMessagesRead, socketEpoch]);

  useEffect(() => {
    if (!showSearch || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch(`/api/messages/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then((res) => setSearchResults(res.results || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [showSearch, searchQuery]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 180);
    if (el.scrollTop < 120 && hasMore && nextCursor && !loadingOlderRef.current) {
      handleLoadOlder();
    }
  };

  const stopTypingSignal = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingRef.current && socketRef.current?.connected) {
      isTypingRef.current = false;
      socketRef.current.emit('typing:stop');
    }
  }, []);

  const handleDraftChange = (value) => {
    setDraft(value);
    if (!socketRef.current?.connected || editingMsg) return;

    if (value.trim()) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        socketRef.current.emit('typing:start');
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        stopTypingSignal();
      }, 2500);
    } else {
      stopTypingSignal();
    }
  };

  const handlePhotosSelected = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const remainingSlots = 6 - (pendingPhotos.length + pendingDocs.length);
    if (remainingSlots <= 0) {
      setError('You can attach up to 6 files per message.');
      return;
    }

    setError('');
    try {
      const compressed = await Promise.all(files.slice(0, remainingSlots).map(compressPhotoFile));
      setPendingPhotos((prev) => [...prev, ...compressed]);
      inputRef.current?.focus();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDocsSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const remainingSlots = 6 - (pendingPhotos.length + pendingDocs.length);
    if (remainingSlots <= 0) {
      setError('You can attach up to 6 files per message.');
      return;
    }

    setError('');
    try {
      const loaded = await Promise.all(files.slice(0, remainingSlots).map(readDocumentFile));
      setPendingDocs((prev) => [...prev, ...loaded]);
      inputRef.current?.focus();
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePaste = (e) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((i) => i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter(Boolean);
    if (files.length > 0) {
      e.preventDefault();
      handlePhotosSelected(files);
    }
  };

  const startVoiceRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

      audioChunksRef.current = [];
      recordSecondsRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);

      recordTimerRef.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch {
      setError('Microphone permission was denied. Check browser site permissions.');
    }
  };

  const stopVoiceRecording = (shouldSend) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    clearInterval(recordTimerRef.current);
    const duration = recordSecondsRef.current;
    setRecording(false);

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (!shouldSend || audioChunksRef.current.length === 0) return;

      const blob = new Blob(audioChunksRef.current, {
        type: recorder.mimeType || 'audio/webm'
      });
      setSending(true);
      try {
        const dataBase64 = await blobToBase64(blob);
        await apiFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            body: '',
            replyToId: replyTo ? replyTo.id : null,
            attachments: [
              {
                attachmentType: 'audio',
                mimeType: recorder.mimeType || 'audio/webm',
                dataBase64,
                durationSeconds: duration
              }
            ]
          })
        });
        setReplyTo(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setSending(false);
      }
    };

    recorder.stop();
    mediaRecorderRef.current = null;
  };

  const handleLoadOlder = async () => {
    if (!hasMore || !nextCursor || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const container = scrollContainerRef.current;
    const prevHeight = container ? container.scrollHeight : 0;
    const prevScrollTop = container ? container.scrollTop : 0;

    try {
      const res = await apiFetch(
        `/api/messages?limit=40&before=${encodeURIComponent(nextCursor)}`
      );
      setMessages((prev) => [...(res.messages || []), ...prev]);
      setHasMore(Boolean(res.hasMore));
      setNextCursor(res.nextCursor || null);

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = prevScrollTop + (container.scrollHeight - prevHeight);
        }
      });
    } catch (err) {
      setError(err.message);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const handleClearChat = async () => {
    setError('');
    try {
      await apiFetch('/api/messages/clear', { method: 'POST' });
      setConfirmClear(false);
      setMessages([]);
      setHasMore(false);
      setNextCursor(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const runQuickMediaSearch = async (source, queryText) => {
    const q = String(queryText || '').trim();
    if (!q) return;
    const isMusic = source === 'nextune';
    const label = isMusic ? 'NexTune' : 'NexTube';
    setNtQuick({ open: true, source, loading: true, query: q, items: [], error: '', playingId: null });
    try {
      const endpoint = isMusic
        ? `/api/nextune/search?q=${encodeURIComponent(q)}&type=songs`
        : `/api/nextube/search?q=${encodeURIComponent(q)}&mode=all`;
      const data = await apiFetch(endpoint);
      const list = Array.isArray(data?.items) ? data.items.slice(0, 6) : [];
      setNtQuick({
        open: true,
        source,
        loading: false,
        query: q,
        items: list,
        error: list.length === 0 ? `No ${label} results found for "${q}"` : '',
        playingId: list[0]?.videoId || null
      });
      if (isMusic && list[0]?.videoId && typeof window !== 'undefined') {
        const first = list[0];
        window.dispatchEvent(new CustomEvent('nexus:play-music', {
          detail: {
            videoId: first.videoId,
            title: first.title,
            artist: first.channelTitle || 'NexTune',
            thumbnailUrl: first.thumbnailUrl
          }
        }));
      }
    } catch (err) {
      setNtQuick({
        open: true,
        source,
        loading: false,
        query: q,
        items: [],
        error: err?.message || `${label} search failed.`,
        playingId: null
      });
    }
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    const ntMatch = !editingMsg && trimmed.match(/^\/(nextube|nextune|yt|music)(?:\s+play)?\s+(.+)$/i);
    if (ntMatch) {
      const cmd = ntMatch[1].toLowerCase();
      const source = cmd === 'nextune' || cmd === 'music' ? 'nextune' : 'nextube';
      setDraft('');
      stopTypingSignal();
      runQuickMediaSearch(source, ntMatch[2]);
      return;
    }
    const hasAttachments = pendingPhotos.length > 0 || pendingDocs.length > 0;
    if ((!trimmed && !hasAttachments) || (sending && (editingMsg || hasAttachments))) return;

    const prevDraft = draft;
    const prevReplyTo = replyTo;
    const prevPhotos = pendingPhotos;
    const prevDocs = pendingDocs;

    // Keep mobile keyboard open and clear composer immediately
    if (!editingMsg) {
      setDraft('');
      setReplyTo(null);
      setPendingPhotos([]);
      setPendingDocs([]);
    }
    inputRef.current?.focus({ preventScroll: true });

    stopTypingSignal();
    setError('');
    if (editingMsg || hasAttachments) setSending(true);
    setShowEmojis(false);

    if (editingMsg) {
      try {
        const outboundBody =
          trimmed && e2eeState.enabled && e2eeState.key
            ? await encryptText(trimmed, e2eeState.key)
            : trimmed;
        await apiFetch(`/api/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: outboundBody })
        });
        setEditingMsg(null);
        setDraft('');
        inputRef.current?.focus({ preventScroll: true });
      } catch (err) {
        setError(err.message);
      } finally {
        setSending(false);
      }
      return;
    }

    const clientMessageId = generateClientUuid();
    const senderDeviceId = getOrCreateDeviceId();
    const nowIso = new Date().toISOString();
    if (trimmed) {
      plaintextByClientIdRef.current.set(clientMessageId, trimmed);
    }

    // Show optimistic message immediately in chat (<16ms) for text messages
    if (!hasAttachments) {
      const optimisticMsg = {
        id: clientMessageId,
        clientMessageId,
        senderId: currentUser.id,
        recipientId: partner?.id || relaySession?.partnerId || '',
        replyToId: prevReplyTo ? prevReplyTo.id : null,
        replyTo: prevReplyTo || null,
        body: trimmed,
        createdAt: nowIso,
        optimistic: true,
        deliveryStatus: 'sending',
        attachments: [],
        reactions: []
      };
      setMessages((prev) => [...prev, optimisticMsg]);
      setTimeout(() => scrollToBottom('smooth'), 16);
    }

    let outboundBody = trimmed;
    let clientSequenceNumber = 0;

    try {
      outboundBody =
        trimmed && e2eeState.enabled && e2eeState.key
          ? await encryptText(trimmed, e2eeState.key)
          : trimmed;
      clientSequenceNumber = await nextClientSeq(currentUser.id);

      if (!getServerStatus().online) {
        throw new Error('Server offline - routing via Relay');
      }

      const attachmentsPayload = [
        ...prevPhotos.map((p) => ({
          attachmentType: 'image',
          mimeType: p.mimeType,
          dataBase64: p.dataBase64
        })),
        ...prevDocs.map((d) => ({
          attachmentType: 'document',
          mimeType: d.mimeType,
          fileName: d.fileName,
          dataBase64: d.dataBase64
        }))
      ];

      const sentRes = await apiFetch('/api/messages', {
        method: 'POST',
        timeoutMs: hasAttachments ? 15000 : 8000,
        body: JSON.stringify({
          body: outboundBody,
          replyToId: prevReplyTo ? prevReplyTo.id : null,
          attachments: attachmentsPayload,
          clientMessageId,
          senderDeviceId,
          clientSequenceNumber,
          disappearAfterSeconds: disappearSeconds > 0 ? disappearSeconds : null
        })
      });
      if (sentRes?.message) {
        const confirmedMsg = sentRes.message;
        setMessages((prev) => {
          const idx = prev.findIndex(
            (m) => m.id === confirmedMsg.id || (confirmedMsg.clientMessageId && m.clientMessageId === confirmedMsg.clientMessageId)
          );
          if (idx !== -1) {
            const next = [...prev];
            next[idx] = { ...prev[idx], ...confirmedMsg, optimistic: false };
            return next;
          }
          return [...prev, confirmedMsg];
        });
      }
      inputRef.current?.focus({ preventScroll: true });
    } catch (err) {
      const isNetworkOrServerDown =
        !navigator.onLine ||
        !socketConnected ||
        !getServerStatus().online ||
        !err.status ||
        err.status >= 500 ||
        err.name === 'AbortError' ||
        err.message === 'Server offline - routing via Relay';

      if (isNetworkOrServerDown) {
        if (err.message !== 'Server offline - routing via Relay') {
          markServerOfflineMaybe();
        }
        const sess = relaySession || (await loadCachedRelaySession());

        const serverDefinitelyDown = !getServerStatus().online && !getSecondaryConfig().secondaryUrl;
        if (serverDefinitelyDown && !hasAttachments && sess?.token && sess?.relayUrl && (partner?.id || sess.partnerId)) {
          try {
            await submitToRelay(sess, {
              client_message_id: clientMessageId,
              recipient_id: partner?.id || sess.partnerId,
              encrypted_payload: outboundBody,
              sender_device_id: senderDeviceId,
              client_sequence_number: clientSequenceNumber,
              created_at: nowIso
            });
            const relayMsg = {
              id: clientMessageId,
              clientMessageId,
              senderId: currentUser.id,
              recipientId: partner?.id || sess.partnerId,
              body: outboundBody,
              createdAt: nowIso,
              viaRelay: true,
              optimistic: false,
              syncStatus: 'pending',
              deliveryStatus: 'pending',
              attachments: [],
              reactions: []
            };
            setMessages((prev) => {
              const idx = prev.findIndex((m) => m.clientMessageId === clientMessageId || m.id === clientMessageId);
              if (idx !== -1) {
                const next = [...prev];
                next[idx] = { ...prev[idx], ...relayMsg };
                return next;
              }
              return [...prev, relayMsg];
            });
            saveRelayMessages([relayMsg]);
            setOfflineMode(true);
            setRelayStatus('relay_active');
            return;
          } catch {
            setRelayStatus('relay_unavailable');
          }
        }

        // Remove optimistic bubble if neither Fedora nor Relay accepted it, and queue in outbox
        if (!hasAttachments) {
          setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId));
        }

        const queuedItem = {
          tempId: `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          clientMessageId,
          senderDeviceId,
          clientSequenceNumber,
          displayBody: trimmed,
          outboundBody,
          replyToId: prevReplyTo ? prevReplyTo.id : null,
          attachments: [
            ...prevPhotos.map((p) => ({
              attachmentType: 'image',
              mimeType: p.mimeType,
              dataBase64: p.dataBase64
            })),
            ...prevDocs.map((d) => ({
              attachmentType: 'document',
              mimeType: d.mimeType,
              fileName: d.fileName,
              dataBase64: d.dataBase64
            }))
          ],
          createdAt: nowIso
        };
        setOutbox((prev) => {
          const next = [...prev, queuedItem];
          try {
            localStorage.setItem(`nexus_outbox_${currentUser.id}`, JSON.stringify(next));
          } catch {
            // Ignore quota errors
          }
          return next;
        });
        if (!getServerStatus().online && !getSecondaryConfig().secondaryUrl) setOfflineMode(true);
        setTimeout(() => scrollToBottom('smooth'), 40);
      } else {
        if (!hasAttachments) {
          setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId));
        }
        setDraft(prevDraft);
        setReplyTo(prevReplyTo);
        setPendingPhotos(prevPhotos);
        setPendingDocs(prevDocs);
        setError(err.message);
      }
    } finally {
      if (hasAttachments) setSending(false);
    }
  };

  const handleReact = async (messageId, emoji) => {
    setSelectedMsgId(null);
    triggerEmojiBurst(emoji, { broadcast: true, source: 'chat' });
    try {
      await apiFetch(`/api/messages/${messageId}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ emoji })
      });
    } catch (err) {
      setError(err.message);
    }
  };


  const triggerQuickHeartReaction = (msg) => {
    if (!msg || msg.isDeleted) return;
    handleReact(msg.id, '❤️');
    navigator.vibrate?.(15);
    setDoubleTapHeartMsgId(msg.id);
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
    doubleTapTimerRef.current = setTimeout(() => {
      setDoubleTapHeartMsgId((cur) => (cur === msg.id ? null : cur));
    }, 650);
  };
  const loadChatSoundClips = useCallback(() => {
    setLoadingSounds(true);
    setSoundError('');
    apiFetch('/api/soundboard')
      .then((res) => setSoundClips(res.clips || []))
      .catch((err) => setSoundError(err?.message || 'Could not load soundboard.'))
      .finally(() => setLoadingSounds(false));
  }, []);

  useEffect(() => {
    if (showSoundboard) loadChatSoundClips();
  }, [showSoundboard, loadChatSoundClips]);

  const handlePlayChatSound = async (clip) => {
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
      if (chatSoundAudioRef.current) {
        chatSoundAudioRef.current.pause();
      }
      const resp = await fetch(resolveApiUrl(`/api/soundboard/${clip.id}/audio`), { credentials: 'include' });
      if (!resp.ok) throw new Error('Audio unavailable');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const audio = new Audio(objUrl);
      chatSoundAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(objUrl);
      await audio.play();
    } catch (err) {
      setSoundError(err?.message || 'Could not play sound.');
    }
  };

  useEffect(() => {
    apiFetch('/api/messages/favourites')
      .then((res) => {
        const ids = new Set((res.favourites || []).map((f) => f.messageId).filter(Boolean));
        setFavouriteMsgIds(ids);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!openMsgMenuId) return undefined;
    const close = () => setOpenMsgMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMsgMenuId]);

  const handleToggleFavouriteMsg = async (msg) => {
    const isFav = favouriteMsgIds.has(msg.id);
    setOpenMsgMenuId(null);
    if (isFav) {
      setFavouriteMsgIds((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
      await apiFetch(`/api/messages/favourites/${msg.id}`, { method: 'DELETE' }).catch(() => {});
      return;
    }

    const displayBody = getDisplayBody(msg);
    const rawText = (displayBody && !isEncryptedPayload(displayBody) ? displayBody : '') ||
      (msg.attachments?.[0]?.fileName ? `📎 ${msg.attachments[0].fileName}` : 'Shared message');
    const senderLabel = msg.senderId === currentUser.id
      ? (currentUser.displayName || currentUser.username)
      : (partner?.displayName || partner?.username || 'Partner');

    setFavouriteMsgIds((prev) => new Set(prev).add(msg.id));
    try {
      await apiFetch('/api/messages/favourites', {
        method: 'POST',
        body: JSON.stringify({
          messageId: msg.id,
          text: rawText,
          senderLabel
        })
      });
    } catch {
      // Fallback to localStorage if offline
      try {
        const existing = JSON.parse(localStorage.getItem('nexus_col_favourites') || '[]');
        localStorage.setItem(
          'nexus_col_favourites',
          JSON.stringify([{ id: `fav-${Date.now()}`, text: rawText, senderLabel, createdAt: Date.now() }, ...existing])
        );
      } catch {}
    }
  };

  const handleDelete = async (msg) => {
    setSelectedMsgId(null);
    setError('');
    try {
      await apiFetch(`/api/messages/${msg.id}`, { method: 'DELETE' });
    } catch (err) {
      setError(err.message);
    }
  };

  const startEdit = (msg) => {
    setSelectedMsgId(null);
    stopTypingSignal();
    setReplyTo(null);
    setPendingPhotos([]);
    setEditingMsg(msg);
    setDraft(getDisplayBody(msg));
    inputRef.current?.focus();
  };

  const handleSendSnapshot = async (photoAttachment, caption = '') => {
    const outboundCaption =
      caption && e2eeState.enabled && e2eeState.key
        ? await encryptText(caption, e2eeState.key)
        : caption;
    const data = await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        body: outboundCaption,
        replyToId: replyTo ? replyTo.id : null,
        attachments: [photoAttachment],
        disappearAfterSeconds: disappearSeconds > 0 ? disappearSeconds : null
      })
    });
    setMessages((prev) => {
      if (prev.some((m) => m.id === data.message.id)) return prev;
      return [...prev, data.message];
    });
    setReplyTo(null);
    setTimeout(() => scrollToBottom('smooth'), 40);
  };

  const handleScheduleMessage = async (body, scheduledFor) => {
    const outboundBody =
      body && e2eeState.enabled && e2eeState.key
        ? await encryptText(body, e2eeState.key)
        : body;
    const data = await apiFetch('/api/messages/schedule', {
      method: 'POST',
      body: JSON.stringify({
        body: outboundBody,
        replyToId: replyTo ? replyTo.id : null,
        scheduledFor
      })
    });
    setScheduledMessages((prev) =>
      [...prev, data.scheduled].sort(
        (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
      )
    );
    setDraft('');
    setReplyTo(null);
  };

  const handleCancelScheduled = async (id) => {
    try {
      await apiFetch(`/api/messages/scheduled/${id}`, { method: 'DELETE' });
      setScheduledMessages((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const startReply = (msg) => {
    setSelectedMsgId(null);
    setEditingMsg(null);
    setReplyTo(msg);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  if (loadingInitial) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
        Loading conversation...
      </div>
    );
  }

  if (!partner) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-sm text-center space-y-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6">
          <p className="text-sm font-medium">Waiting for the second account</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            The administrator has not created the second messaging account yet.
          </p>
        </div>
      </div>
    );
  }

  const effectivePartnerStatus = resolveEffectiveStatus(partner.availability);
  const statusText = partnerTyping
    ? 'typing...'
    : effectivePartnerStatus && effectivePartnerStatus.key !== 'active'
    ? `${effectivePartnerStatus.emoji} ${effectivePartnerStatus.label}`
    : partner.presenceHidden
    ? `@${partner.username}`
    : partner.isOnline
    ? '🟢 Active now'
    : partner.lastSeenAt
    ? formatLastSeen(partner.lastSeenAt, nowTick)
    : `@${partner.username}`;

  const isWhatsappTheme = chatThemeKey === 'whatsapp';

  return (
    <div
      className={`relative flex-1 h-full min-h-0 flex flex-col w-full overflow-hidden transition-colors duration-300 ${
        customWallpaper ? 'bg-cover bg-center' : theme.bgClass
      } ${embedded ? 'h-full' : ''}`}
      style={customWallpaper ? { backgroundImage: `url(${customWallpaper})` } : undefined}
    >
      {customWallpaper && (
        <div className="pointer-events-none absolute inset-0 bg-black/25 dark:bg-black/45 z-0" />
      )}
      {/* Floating Glass Header */}
      <div className={`relative z-30 flex items-center justify-between gap-2 nx-chat-topbar ${
        embedded ? 'mx-1.5 mt-1.5 px-2.5 py-2 rounded-2xl' : 'mx-2 sm:mx-3 mt-2 px-3 sm:px-4 py-2 rounded-2xl'
      }`}>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {onBack && !embedded && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Home"
              title="Back to Home"
              className="p-1.5 -ml-1 rounded-full text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="relative shrink-0">
            {partner.avatarUrl ? (
              <img
                src={partner.avatarUrl}
                alt={partner.displayName}
                className={`h-10 w-10 rounded-full object-cover ring-2 ${theme.avatarRing || 'ring-indigo-500/30'}`}
              />
            ) : (
              <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center text-xs font-semibold shadow-sm">
                {getInitials(partner.displayName)}
              </div>
            )}
            {!partner.presenceHidden && (
              <span
                className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white dark:border-zinc-900 transition-colors ${
                  partner.isOnline ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                }`}
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold leading-tight truncate">{partner.displayName}</div>
            <div
              className={`text-xs transition-colors ${
                partnerTyping
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : partner.isOnline && !partner.presenceHidden
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <span className="hidden sm:block truncate">{statusText}</span>
              <span className="block sm:hidden overflow-hidden w-full whitespace-nowrap">
                <span className={!partner.isOnline && !partnerTyping && statusText.length > 14 ? 'nx-mobile-marquee' : ''}>
                  {statusText}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="relative flex items-center gap-1 shrink-0">
          {embedded && onExpandChat && (
            <button
              type="button"
              onClick={onExpandChat}
              aria-label="Expand chat"
              title="Open full chat"
              className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-indigo-500 transition-colors"
            >
              <Maximize2 className="h-5 w-5" />
            </button>
          )}

          {showThemes && (
            <div onClick={(e) => e.stopPropagation()} className="absolute right-0 top-11 z-40 w-56 max-h-[75vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-2 shadow-2xl space-y-2 animate-modal-in">
              <div>
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Wallpaper Theme
                </p>
                <div className="grid grid-cols-2 gap-1.5 px-1 pt-0.5">
                  {Object.entries(CHAT_THEMES).map(([key, t]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectTheme(key)}
                      className={`group relative flex flex-col gap-1 p-1.5 rounded-xl border text-left transition-all ${
                        chatThemeKey === key
                          ? 'border-indigo-500/70 bg-indigo-500/10 dark:bg-indigo-500/15 shadow-sm'
                          : 'border-zinc-200/70 dark:border-zinc-700/60 hover:border-zinc-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className={`h-8 w-full rounded-lg bg-gradient-to-br ${t.swatch} relative overflow-hidden shadow-inner`}>
                        <div className="absolute inset-x-1.5 top-1.5 h-1.5 rounded-full bg-white/30 backdrop-blur-xs" />
                        <div className="absolute right-1.5 bottom-1.5 h-2 w-6 rounded-full bg-white/55" />
                        {chatThemeKey === key && (
                          <span className="absolute top-1 right-1 h-4 w-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <span className="px-0.5 text-[11px] font-medium truncate text-zinc-700 dark:text-zinc-200">
                        {t.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-zinc-100 dark:border-zinc-800 pt-1.5 space-y-1">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Custom Photo
                </p>
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleWallpaperUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {customWallpaper ? 'Change wallpaper photo' : 'Upload wallpaper photo'}
                </button>
                {customWallpaper && (
                  <button
                    type="button"
                    onClick={clearCustomWallpaper}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove custom photo
                  </button>
                )}
              </div>

              <div className="border-t border-zinc-100 dark:border-zinc-800 pt-1.5">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Chat Effects
                </p>
                {CHAT_EFFECTS.map((ef) => (
                  <button
                    key={ef.id}
                    type="button"
                    onClick={() => selectEffect(ef.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                      chatEffect === ef.id
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <span>{ef.label}</span>
                    {chatEffect === ef.id && <Check className="h-3.5 w-3.5 text-indigo-500" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {socketConnected ? (
            serverStatus.isSecondary ? (
              <span
                title="Connected via Secondary Server"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-violet-500/15 text-violet-500 dark:text-violet-400 border border-violet-500/30"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span className="hidden sm:inline text-[11px] font-medium">Secondary</span>
              </span>
            ) : (
              <span
                title="Live connection"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span className="hidden sm:inline text-[11px] font-medium">Live</span>
              </span>
            )
          ) : (
            <span
              title="Reconnecting"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400"
            >
              <WifiOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline text-[11px] font-medium">Reconnecting</span>
            </span>
          )}


          {partner?.id && (
            <>
              <ChatBuzzerButton />
              <button
                type="button"
                onClick={() => nexcallManager.startCall({ partner, callType: 'audio', conversationId: 'direct' })}
                aria-label="Voice call"
                title="NexCall Voice Call"
                className="p-2 rounded-full text-zinc-500 hover:text-emerald-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Phone className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => nexcallManager.startCall({ partner, callType: 'video', conversationId: 'direct' })}
                aria-label="Video call"
                title="NexCall Video Call"
                className="p-2 rounded-full text-zinc-500 hover:text-sky-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Video className="h-5 w-5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowHeaderMenu((prev) => !prev);
              setShowThemes(false);
            }}
            aria-label="Chat options"
            title="Chat options"
            className={`p-2 rounded-full transition-colors ${
              showHeaderMenu || showThemes
                ? 'bg-indigo-500/15 text-indigo-500'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          {showHeaderMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-1.5 shadow-2xl space-y-0.5 animate-modal-in"
            >
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setShowSearch((prev) => !prev);
                  setSearchQuery('');
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Search className="h-4 w-4 text-indigo-500 shrink-0" />
                <span>{showSearch ? 'Close Message Search' : 'Search Messages'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  if (onOpenCalls) onOpenCalls();
                  else setShowCallLogsModal(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Call Logs</span>
                </span>
                {callLogs.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    {callLogs.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setShowMediaDocs(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <FolderOpen className="h-4 w-4 text-violet-500 shrink-0" />
                <span>Shared Photos &amp; Docs</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setShowThemes(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Palette className="h-4 w-4 text-indigo-500 shrink-0" />
                <span>Themes &amp; Effects</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setShowE2eeModal(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>End-to-End Encryption</span>
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  e2eeState.enabled && e2eeState.key
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                }`}>
                  {e2eeState.enabled && e2eeState.key ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setShowLockSettings(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="flex items-center gap-3">
                  {hasChatLock ? (
                    <Lock className="h-4 w-4 text-amber-500 shrink-0" />
                  ) : (
                    <Unlock className="h-4 w-4 text-zinc-400 shrink-0" />
                  )}
                  <span>Chat Lock</span>
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  hasChatLock
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                }`}>
                  {hasChatLock ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setConfirmClear((prev) => !prev);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>Clear Chat for Me</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Clear Chat Confirmation Banner */}
      {confirmClear && (
        <div className="border-b border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-rose-700 dark:text-rose-300">
            Clear all messages from your side? ({partner.displayName} will still keep their copy.)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleClearChat}
              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-700"
            >
              Clear for me
            </button>
          </div>
        </div>
      )}

      {/* Search Drawer */}
      {showSearch && (
        <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-4 py-2.5 space-y-2">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-zinc-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages..."
              className="flex-1 bg-transparent text-xs outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setShowSearch(false);
                setSearchQuery('');
              }}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="max-h-40 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800 text-xs">
              {searchResults.map((r) => (
                <div key={r.id} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="truncate">
                    <strong className="font-medium">
                      {r.senderId === currentUser.id ? 'You' : partner.displayName}:
                    </strong>{' '}
                    {r.body}
                  </span>
                  <span className="text-[10px] text-zinc-400 shrink-0">
                    {formatDateLabel(r.createdAt)} {formatTime(r.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Chat Effects & Messages (seamless over outer theme wallpaper) */}
      <div data-studio-view="chat" className="relative flex-1 flex flex-col min-h-0 bg-transparent">
        <ChatEffects effect={chatEffect} />

        {floatingBanner?.text && (
          <div className="relative z-10 mx-3 mt-2 px-3 py-1.5 rounded-2xl bg-violet-600/15 dark:bg-violet-500/20 border border-violet-400/30 backdrop-blur-md flex items-center gap-2 text-xs text-violet-900 dark:text-violet-100 shadow-xs animate-msg-in">
            <Pin className="h-3.5 w-3.5 text-violet-500 shrink-0" />
            <span className="truncate">
              <strong className="font-semibold">{floatingBanner.displayName}:</strong>{' '}
              {floatingBanner.text}
            </span>
          </div>
        )}

        {(offlineMode || outbox.length > 0) && (
          <div className="relative z-10 px-4 py-1.5 bg-amber-500/15 dark:bg-amber-950/60 backdrop-blur-xs border-b border-amber-500/30 flex items-center justify-between text-xs text-amber-800 dark:text-amber-200">
            <span>
              {offlineMode && relayStatus === 'relay_active'
                ? 'Fedora offline — Cloud Relay active. Messages deliver via Relay and sync to Fedora automatically.'
                : offlineMode && relayStatus === 'no_token'
                  ? 'Fedora offline — this device needs to open Nexus once while Fedora is online to activate Cloud Relay.'
                  : offlineMode
                    ? 'Server & Relay offline — showing saved chat. Messages will sync when reachable.'
                    : `${outbox.length} message${outbox.length > 1 ? 's' : ''} waiting to sync...`}
            </span>
          </div>
        )}

        {scheduledMessages.length > 0 && (
          <div className="relative z-10 px-4 py-1.5 bg-indigo-50/90 dark:bg-indigo-950/70 backdrop-blur-xs border-b border-indigo-200/60 dark:border-indigo-900/60 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setShowSchedule(true)}
              className="inline-flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {scheduledMessages.length} scheduled message{scheduledMessages.length > 1 ? 's' : ''}
            </button>
            <button
              type="button"
              onClick={() => setShowSchedule(true)}
              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Manage
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onClick={() => {
            setSelectedMsgId(null);
            setOpenMsgMenuId(null);
            setReactionPickerMsgId(null);
            setShowThemes(false);
            setShowHeaderMenu(false);
          }}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4"
        >
        {hasMore && (
          <div className="flex justify-center pb-3">
            <button
              type="button"
              onClick={handleLoadOlder}
              disabled={loadingOlder}
              className="flex items-center gap-1 px-3.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-xs text-zinc-600 dark:text-zinc-300 shadow-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              {loadingOlder ? 'Loading...' : 'Older messages'}
            </button>
          </div>
        )}

        {timelineItems.length === 0 && (
          <div className="text-center py-16 text-xs text-zinc-500 dark:text-zinc-400">
            Say hello to start your private conversation.
          </div>
        )}

        {timelineItems.map((entry, idx) => {
          const prevEntry = idx > 0 ? timelineItems[idx - 1] : null;
          const nextEntry = idx < timelineItems.length - 1 ? timelineItems[idx + 1] : null;

          const showDateSeparator =
            !prevEntry ||
            new Date(prevEntry.createdAt).toDateString() !==
              new Date(entry.createdAt).toDateString();

          if (entry._kind === 'call') {
            const c = entry.call;
            const isOutgoing = String(c.callerId) === String(currentUser.id);
            const isMissed = c.status === 'missed' || c.status === 'declined' || c.status === 'failed' || (c.durationSec === 0 && !isOutgoing);
            const isVideo = c.callType === 'video';
            const CallDirIcon = isMissed ? PhoneMissed : isOutgoing ? PhoneOutgoing : PhoneIncoming;
            const durText = c.durationSec > 0
              ? `${Math.floor(c.durationSec / 60) > 0 ? `${Math.floor(c.durationSec / 60)}m ` : ''}${c.durationSec % 60}s`
              : c.status === 'declined'
                ? 'Declined'
                : 'No answer';
            return (
              <div key={entry._key} className="my-2.5">
                {showDateSeparator && (
                  <div className="flex justify-center my-4">
                    <span className="px-3 py-0.5 rounded-full text-[11px] font-medium bg-white/90 dark:bg-zinc-900/90 border border-zinc-200/70 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 shadow-xs">
                      {formatDateLabel(entry.createdAt)}
                    </span>
                  </div>
                )}
                <div className="flex justify-center">
                  <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white/85 dark:bg-zinc-900/85 backdrop-blur-sm shadow-xs text-xs">
                    <span className={`h-7 w-7 rounded-xl flex items-center justify-center shrink-0 ${
                      isMissed ? 'bg-rose-500/15 text-rose-500' : isOutgoing ? 'bg-sky-500/15 text-sky-500' : 'bg-emerald-500/15 text-emerald-500'
                    }`}>
                      <CallDirIcon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className={`font-semibold text-[11px] ${isMissed ? 'text-rose-500' : 'text-zinc-800 dark:text-zinc-100'}`}>
                        {isOutgoing ? 'Outgoing' : 'Incoming'} {isVideo ? 'Video' : 'Voice'} Call
                      </div>
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        {durText} · {formatTime(entry.createdAt)}
                      </div>
                    </div>
                    {partner?.id && (
                      <button
                        type="button"
                        onClick={() => nexcallManager.startCall({ partner, callType: isVideo ? 'video' : 'audio', conversationId: 'direct' })}
                        title="Call back"
                        className="ml-1 p-1.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 transition-colors"
                      >
                        {isVideo ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          const msg = entry.msg;
          const isMine = msg.senderId === currentUser.id;
          const prevMsg = prevEntry?._kind === 'message' ? prevEntry.msg : null;
          const nextMsg = nextEntry?._kind === 'message' ? nextEntry.msg : null;



          const sameSenderAsPrev =
            !showDateSeparator &&
            prevMsg &&
            prevMsg.senderId === msg.senderId &&
            new Date(msg.createdAt) - new Date(prevMsg.createdAt) < 120000;

          const sameSenderAsNext =
            nextMsg &&
            nextMsg.senderId === msg.senderId &&
            new Date(nextMsg.createdAt).toDateString() ===
              new Date(msg.createdAt).toDateString() &&
            new Date(nextMsg.createdAt) - new Date(msg.createdAt) < 120000;

          const radiusClass = msg.isDeleted
            ? 'rounded-2xl'
            : isMine
            ? `${sameSenderAsPrev ? 'rounded-tr-md' : 'rounded-tr-2xl'} ${
                sameSenderAsNext ? 'rounded-br-md' : 'rounded-br-sm'
              } rounded-l-2xl`
            : `${sameSenderAsPrev ? 'rounded-tl-md' : 'rounded-tl-2xl'} ${
                sameSenderAsNext ? 'rounded-bl-md' : 'rounded-bl-sm'
              } rounded-r-2xl`;

          const isSelected = selectedMsgId === msg.id;
          const hasReactions = msg.reactions && msg.reactions.length > 0;
          const imageAttachments = (msg.attachments || []).filter((a) => a.attachmentType === 'image');
          const audioAttachments = (msg.attachments || []).filter((a) => a.attachmentType === 'audio');
          const docAttachments = (msg.attachments || []).filter((a) => a.attachmentType === 'document');
          const swipeOffset = swipeState.msgId === msg.id ? swipeState.offset : 0;

          return (
            <div key={msg.id} className={`${sameSenderAsPrev ? 'mt-0.5' : 'mt-3'} ${hasReactions ? 'mb-3' : ''}`}>
              {showDateSeparator && (
                <div className="flex justify-center my-4">
                  <span className="px-3 py-0.5 rounded-full text-[11px] font-medium bg-white/90 dark:bg-zinc-900/90 border border-zinc-200/70 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 shadow-xs">
                    {formatDateLabel(msg.createdAt)}
                  </span>
                </div>
              )}

              {isSelected && !msg.isDeleted && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`mb-1.5 flex w-full max-w-full items-center gap-1 animate-msg-in ${
                    isMine ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-center gap-x-0.5 gap-y-1 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1.5 shadow-md">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleReact(msg.id, emoji)}
                        className="px-1 text-base hover:scale-125 transition-transform"
                      >
                        {emoji}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setReactionPickerMsgId((curr) => (curr === msg.id ? null : msg.id))
                      }
                      title="More emoji reactions"
                      className="p-1 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <span className="mx-1 h-4 w-px bg-zinc-200 dark:bg-zinc-700" />
                    <button
                      type="button"
                      onClick={() => startReply(msg)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-indigo-500"
                    >
                      <Reply className="h-3.5 w-3.5" />
                      Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleFavouriteMsg(msg)}
                      title={favouriteMsgIds.has(msg.id) ? 'Remove from Favourites' : 'Add to Favourite Messages'}
                      className={`p-1 transition-colors ${
                        favouriteMsgIds.has(msg.id)
                          ? 'text-amber-500'
                          : 'text-zinc-500 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${favouriteMsgIds.has(msg.id) ? 'fill-current' : ''}`} />
                    </button>
                    {msg.body && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(getDisplayBody(msg));
                          setSelectedMsgId(null);
                        }}
                        className="p-1 text-zinc-500 hover:text-indigo-500"
                        title="Copy"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isMine && msg.body && (
                      <button
                        type="button"
                        onClick={() => startEdit(msg)}
                        className="p-1 text-zinc-500 hover:text-indigo-500"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isMine && (
                      <button
                        type="button"
                        onClick={() => handleDelete(msg)}
                        className="p-1 text-zinc-500 hover:text-rose-500"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div
                data-swipe-reply="true"
                onDoubleClick={() => {
                  if (!msg.isDeleted) triggerQuickHeartReaction(msg);
                }}
                onTouchStart={(e) => {
                  if (msg.isDeleted || e.touches.length !== 1) return;
                  const t = e.touches[0];
                  swipeRef.current = {
                    msgId: msg.id,
                    startX: t.clientX,
                    startY: t.clientY,
                    axis: null,
                    triggered: false,
                    offset: 0
                  };
                }}
                onTouchMove={(e) => {
                  const st = swipeRef.current;
                  if (st.msgId !== msg.id || e.touches.length !== 1) return;
                  const t = e.touches[0];
                  const dx = t.clientX - st.startX;
                  const dy = t.clientY - st.startY;
                  if (!st.axis) {
                    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                      st.axis = 'x';
                    } else if (Math.abs(dy) > 10) {
                      st.axis = 'y';
                    }
                  }
                  if (st.axis !== 'x') return;
                  const offset = dx > 0 ? Math.min(dx * 0.65, 72) : 0;
                  st.offset = offset;
                  if (offset >= 48 && !st.triggered) {
                    st.triggered = true;
                    navigator.vibrate?.(12);
                  }
                  setSwipeState({ msgId: msg.id, offset });
                }}
                onTouchEnd={() => {
                  const st = swipeRef.current;
                  if (st.msgId !== msg.id) return;
                  if (st.offset > 8) {
                    suppressClickRef.current = true;
                    setTimeout(() => {
                      suppressClickRef.current = false;
                    }, 220);
                  }
                  if (st.offset >= 48) {
                    startReply(msg);
                  } else if (st.offset <= 8 && !msg.isDeleted) {
                    const now = Date.now();
                    if (lastTapRef.current.msgId === msg.id && now - lastTapRef.current.at < 320) {
                      lastTapRef.current = { msgId: null, at: 0 };
                      triggerQuickHeartReaction(msg);
                    } else {
                      lastTapRef.current = { msgId: msg.id, at: now };
                    }
                  }
                  swipeRef.current = { msgId: null, startX: 0, startY: 0, axis: null, triggered: false, offset: 0 };
                  setSwipeState({ msgId: null, offset: 0 });
                }}
                onTouchCancel={() => {
                  swipeRef.current = { msgId: null, startX: 0, startY: 0, axis: null, triggered: false, offset: 0 };
                  setSwipeState({ msgId: null, offset: 0 });
                }}
                style={{
                  transform: swipeOffset > 0 ? `translateX(${swipeOffset}px)` : undefined,
                  transition: swipeOffset > 0 ? 'none' : 'transform 180ms ease-out'
                }}
                className={`relative group touch-pan-y flex items-end gap-1.5 animate-msg-in ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {doubleTapHeartMsgId === msg.id && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -top-3 ${isMine ? 'right-4' : 'left-4'} z-30 text-2xl drop-shadow-lg animate-bounce`}
                  >
                    ❤️
                  </span>
                )}
                {swipeOffset > 6 && (
                  <div
                    style={{
                      transform: `translateX(${-Math.min(swipeOffset, 42)}px) scale(${swipeOffset >= 48 ? 1.1 : 0.9})`,
                      opacity: Math.min(swipeOffset / 44, 1)
                    }}
                    className={`absolute left-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full shadow-sm pointer-events-none transition-colors ${
                      swipeOffset >= 48
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white/90 dark:bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Reply className="h-3.5 w-3.5" />
                  </div>
                )}
                {isMine && !msg.isDeleted && (
                  <div className="relative hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100 items-center gap-0.5 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMsgMenuId((curr) => (curr === msg.id ? null : msg.id));
                      }}
                      title="Message options"
                      aria-label="Message options"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    {openMsgMenuId === msg.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 bottom-full mb-1.5 w-48 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1.5 z-40 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleFavouriteMsg(msg)}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                        >
                          <Star className={`h-3.5 w-3.5 ${favouriteMsgIds.has(msg.id) ? 'text-amber-500 fill-current' : 'text-zinc-400'}`} />
                          <span>{favouriteMsgIds.has(msg.id) ? 'Remove Favourite' : 'Add to Favourites'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOpenMsgMenuId(null); startReply(msg); }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                        >
                          <Reply className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Reply</span>
                        </button>
                        {msg.body && (
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard?.writeText(getDisplayBody(msg)); setOpenMsgMenuId(null); }}
                            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                          >
                            <Copy className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Copy text</span>
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startReply(msg);
                      }}
                      title="Reply"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    {msg.body && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(msg);
                        }}
                        title="Edit"
                        className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(msg);
                      }}
                      title="Delete"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-rose-500 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div
                  onClick={(e) => {
                    if (msg.isDeleted || suppressClickRef.current) return;
                    if (e.target.closest('button, a, audio, video, input')) return;
                    e.stopPropagation();
                    setOpenMsgMenuId(null);
                    setReactionPickerMsgId(null);
                    setSelectedMsgId((prev) => (prev === msg.id ? null : msg.id));
                  }}
                  className={`relative cursor-pointer max-w-[82%] sm:max-w-[68%] px-2.5 py-1 text-[13.5px] shadow-xs transition-shadow ${
                    isSelected ? 'ring-2 ring-[var(--nx-accent)]/70' : ''
                  } ${radiusClass} ${
                    msg.isDeleted
                      ? 'cursor-default border border-zinc-300/70 dark:border-zinc-800 bg-white/60 dark:bg-zinc-900/60 text-zinc-400 italic'
                      : isMine
                      ? theme.sentBubble
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {msg.replyTo && !msg.isDeleted && (
                    <div
                      className={`mb-1.5 rounded-xl px-2.5 py-1.5 text-xs border-l-4 ${
                        isMine && !isWhatsappTheme
                          ? 'bg-black/15 border-white/60 text-white/95'
                          : 'bg-black/5 dark:bg-white/10 border-emerald-500'
                      }`}
                    >
                      <div className="font-semibold text-[11px] opacity-85">
                        {msg.replyTo.senderId === currentUser.id ? 'You' : partner.displayName}
                      </div>
                      <div className="truncate opacity-80">
                        {msg.replyTo.isDeleted ? 'Message deleted' : getReplyDisplayBody(msg) || 'Media attachment'}
                      </div>
                    </div>
                  )}

                  {/* Image Grid (1 or multiple photos) */}
                  {!msg.isDeleted && imageAttachments.length > 0 && (
                    <div
                      className={`mb-1.5 grid gap-1 ${
                        imageAttachments.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {imageAttachments.map((att) => (
                        <img
                          key={att.id}
                          src={resolveAuthMediaUrl(`/api/messages/attachments/${att.id}`)}
                          alt="Shared photo"
                          loading="lazy"
                          onLoad={() => {
                            if (idx >= messages.length - 2) {
                              scrollToBottom('smooth');
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxUrl(resolveAuthMediaUrl(`/api/messages/attachments/${att.id}`));
                          }}
                          className={`w-full rounded-xl object-cover cursor-zoom-in ${
                            imageAttachments.length > 1 ? 'h-36' : 'max-h-72'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Voice Notes */}
                  {!msg.isDeleted &&
                    audioAttachments.map((att) => (
                      <div key={att.id} className="mb-1 flex items-center gap-1.5 min-w-[200px]">
                        <audio
                          controls
                          preload="metadata"
                          src={resolveAuthMediaUrl(`/api/messages/attachments/${att.id}`)}
                          onClick={(e) => e.stopPropagation()}
                          onPlay={(e) => { e.currentTarget.playbackRate = voicePlaybackRate; }}
                          onLoadedMetadata={(e) => { e.currentTarget.playbackRate = voicePlaybackRate; }}
                          ref={(el) => { if (el && el.playbackRate !== voicePlaybackRate) el.playbackRate = voicePlaybackRate; }}
                          className="h-8 w-44 sm:w-56"
                        />
                        <button
                          type="button"
                          onClick={cycleVoiceSpeed}
                          title="Change voice note speed"
                          className="shrink-0 px-2 py-1 rounded-full text-[11px] font-semibold bg-black/25 hover:bg-black/40 border border-white/15 tabular-nums transition-colors"
                        >
                          {voicePlaybackRate}×
                        </button>
                      </div>
                    ))}

                  {/* Document Attachments */}
                  {!msg.isDeleted &&
                    docAttachments.map((att) => (
                      <a
                        key={att.id}
                        href={
                          att.mimeType === 'application/pdf'
                            ? resolveAuthMediaUrl(`/api/messages/attachments/${att.id}`)
                            : resolveAuthMediaUrl(`/api/messages/attachments/${att.id}?download=1`)
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        download={att.mimeType === 'application/pdf' ? undefined : att.fileName || 'document'}
                        onClick={(e) => e.stopPropagation()}
                        className={`mb-1.5 flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                          isMine && !isWhatsappTheme
                            ? 'bg-black/15 border-white/25 hover:bg-black/25 text-white'
                            : 'bg-zinc-50 dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <FileText className="h-5 w-5 shrink-0 opacity-90" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">
                            {att.fileName || 'Document'}
                          </div>
                          <div className="text-[10px] opacity-75">
                            {formatFileSize(att.sizeBytes)}
                          </div>
                        </div>
                        <Download className="h-4 w-4 shrink-0 opacity-80" />
                      </a>
                    ))}

                  {(msg.isDeleted || msg.body) && (() => {
                    if (msg.isDeleted) {
                      return <p className="whitespace-pre-wrap break-words leading-[1.32]">Message deleted</p>;
                    }
                    const rawBody = getDisplayBody(msg);
                    const hasShortUrl = /https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/[a-zA-Z0-9_-]{11}/i.test(rawBody);
                    const cleanBody = hasShortUrl
                      ? rawBody.replace(/https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/[a-zA-Z0-9_-]{11}[^\s]*/gi, '').replace(/^🎬\s*/m, '').trim()
                      : rawBody;
                    if (hasShortUrl && !cleanBody) return null;
                    return (
                      <p className="whitespace-pre-wrap break-words leading-[1.32]">
                        {decryptedMap[msg.id]?.locked && (
                          <span className="inline-block mr-1 text-amber-400">🔒</span>
                        )}
                        {renderMessageText(cleanBody, isMine, isWhatsappTheme)}
                      </p>
                    );
                  })()}

                  {!msg.isDeleted && msg.body && (() => {
                    const ytItems = extractYouTubeFromText(getDisplayBody(msg));
                    if (ytItems.length === 0) return null;
                    return (
                      <div className="mt-2 space-y-1.5">
                        {ytItems.map((yt, yIdx) => (
                          <button
                            key={`${yt.videoId || yt.playlistId}-${yIdx}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const vMode = localStorage.getItem('nexus_video_player_mode') || 'nextube';
                              if (vMode === 'nextube' && yt.videoId) {
                                window.dispatchEvent(
                                  new CustomEvent('nexus:play-video', {
                                    detail: {
                                      videoId: yt.videoId,
                                      title: yt.type === 'short' ? 'Shared Short' : 'Shared Video',
                                      channelTitle: 'From Chat',
                                      thumbnailUrl: yt.thumbnailUrl,
                                      isShort: yt.type === 'short'
                                    }
                                  })
                                );
                              } else {
                                setActiveYtItem(yt);
                              }
                            }}
                            className={`text-left rounded-2xl overflow-hidden border border-white/15 bg-black/30 hover:bg-black/40 transition-colors group ${
                              yt.type === 'short' ? 'w-[200px] sm:w-[220px] block shadow-xl' : 'w-full'
                            }`}
                          >
                            {yt.thumbnailUrl ? (
                              <div className={`relative w-full bg-black overflow-hidden ${yt.type === 'short' ? 'aspect-[9/16]' : 'aspect-video'}`}>
                                <img
                                  src={yt.thumbnailUrl}
                                  alt="YouTube preview"
                                  loading="lazy"
                                  className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-center justify-center">
                                  <span className={`rounded-full text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform ${
                                    yt.type === 'short' ? 'h-12 w-12 bg-black/55 border border-white/30 backdrop-blur-sm' : 'h-11 w-11 bg-rose-600'
                                  }`}>
                                    <Play className="h-5 w-5 fill-current ml-0.5" />
                                  </span>
                                </div>
                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold tracking-wide">
                                  {yt.type === 'short' ? 'Reel' : yt.type === 'playlist' ? 'YouTube Playlist' : 'YouTube'}
                                </span>
                                {yt.type === 'short' && (
                                  <span className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-white/95 line-clamp-2 drop-shadow">
                                    Tap to watch Reel
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="px-3 py-2 flex items-center gap-2 text-xs font-medium">
                                <Play className="h-4 w-4 text-rose-500 shrink-0" />
                                <span>Watch YouTube {yt.type === 'playlist' ? 'Playlist' : 'Video'}</span>
                              </div>
                            )}
                          </button>
                        ))}
                        {ytItems[0]?.videoId && ytItems[0]?.type !== 'short' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const first = ytItems[0];
                              window.dispatchEvent(
                                new CustomEvent('nexus:play-music', {
                                  detail: {
                                    videoId: first.videoId,
                                    title: 'Shared Song from Chat',
                                    artist: 'YouTube Music',
                                    thumbnailUrl: first.thumbnailUrl
                                  }
                                })
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/25 hover:bg-black/40 border border-white/15 transition-colors"
                          >
                            <Disc3 className="h-3 w-3" />
                            <span>Play in Music Player</span>
                          </button>
                        )}
                        {ytItems[0]?.videoId && ytItems[0]?.type !== 'short' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const first = ytItems[0];
                              window.dispatchEvent(
                                new CustomEvent('nexus:play-video', {
                                  detail: {
                                    videoId: first.videoId,
                                    title: first.type === 'short' ? 'Shared Short' : 'Shared Video from Chat',
                                    channelTitle: 'From Chat',
                                    thumbnailUrl: first.thumbnailUrl,
                                    isShort: first.type === 'short'
                                  }
                                })
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/30 transition-colors ml-1"
                          >
                            <Play className="h-3 w-3" />
                            <span>Open in Nextube</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  <div
                    className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] leading-none ${
                      isMine && !msg.isDeleted && !isWhatsappTheme
                        ? 'text-white/80'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {msg.expiresAt && !msg.isDeleted && (
                      <span
                        title={`Disappears at ${new Date(msg.expiresAt).toLocaleString()}`}
                        className="inline-flex items-center gap-0.5 text-[10px] text-amber-300/95 font-medium"
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {formatRemaining(msg.expiresAt)}
                      </span>
                    )}
                    {msg.isEdited && !msg.isDeleted && <span>edited</span>}
                    <span title={msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ''}>
                      {formatTime(msg.createdAt, isSelected)}
                    </span>
                    {isSelected && isMine && msg.readAt && (
                      <span className="opacity-85">· Read {formatTime(msg.readAt, true)}</span>
                    )}
                    {msg.viaRelay && msg.syncStatus !== 'synchronised' && (
                      <span
                        title="Stored in Cloud Relay — waiting for Fedora to sync"
                        className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-medium"
                      >
                        Relay
                      </span>
                    )}
                    {isMine && !msg.isDeleted && (
                      msg.readAt ? (
                        <CheckCheck className="h-3.5 w-3.5 text-sky-400" />
                      ) : msg.viaRelay && msg.syncStatus !== 'synchronised' ? (
                        <Clock className="h-3 w-3 opacity-80" />
                      ) : (
                        <Check className="h-3.5 w-3.5 opacity-80" />
                      )
                    )}
                  </div>

                  {hasReactions && (
                    <div
                      className={`absolute -bottom-3 ${
                        isMine ? 'right-2' : 'left-2'
                      } flex items-center gap-0.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-xs shadow-sm`}
                    >
                      {msg.reactions.map((r) => (
                        <span key={r.userId}>{r.emoji}</span>
                      ))}
                    </div>
                  )}
                </div>

                {!isMine && !msg.isDeleted && (
                  <div className="relative hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100 items-center transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMsgMenuId((curr) => (curr === msg.id ? null : msg.id));
                      }}
                      title="Message options"
                      aria-label="Message options"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    {openMsgMenuId === msg.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-0 bottom-full mb-1.5 w-48 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1.5 z-40 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleFavouriteMsg(msg)}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                        >
                          <Star className={`h-3.5 w-3.5 ${favouriteMsgIds.has(msg.id) ? 'text-amber-500 fill-current' : 'text-zinc-400'}`} />
                          <span>{favouriteMsgIds.has(msg.id) ? 'Remove Favourite' : 'Add to Favourites'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOpenMsgMenuId(null); startReply(msg); }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                        >
                          <Reply className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Reply</span>
                        </button>
                        {msg.body && (
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard?.writeText(getDisplayBody(msg)); setOpenMsgMenuId(null); }}
                            className="w-full px-3 py-2 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                          >
                            <Copy className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Copy text</span>
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startReply(msg);
                      }}
                      title="Reply"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-white/70 dark:hover:bg-zinc-800/70"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {partnerTyping && (
          <div className="flex justify-start mt-3 animate-msg-in">
            <div className="rounded-2xl rounded-bl-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-2.5 flex items-center gap-1 shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 typing-dot-1 [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 typing-dot-1 [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 typing-dot-1" />
            </div>
          </div>
        )}

        {outbox.map((q) => (
          <div key={q.tempId} className="mt-2 flex justify-end animate-msg-in">
            <div className={`max-w-[82%] sm:max-w-[68%] px-3.5 py-2 text-sm rounded-2xl rounded-br-sm opacity-85 ${theme.sentBubble}`}>
              {q.displayBody && (
                <p className="whitespace-pre-wrap break-words leading-relaxed">{q.displayBody}</p>
              )}
              {q.attachments?.length > 0 && !q.displayBody && (
                <p className="text-xs italic opacity-90">{q.attachments.length} attachment(s) queued</p>
              )}
              <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-80">
                <Clock className="h-3 w-3" />
                <span>{getSecondaryConfig().secondaryUrl ? 'Queued · Syncing to server…' : 'Queued · Waiting for Relay'}</span>
              </div>
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
        </div>
      </div>

      {/* In-App YouTube / Shorts Player Modal */}
      {activeYtItem && (
        <div
          onClick={() => setActiveYtItem(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full rounded-3xl overflow-hidden bg-black border border-zinc-800 shadow-2xl ${
              activeYtItem.type === 'short' ? 'max-w-[360px]' : 'max-w-3xl'
            }`}
          >
            <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-white">
              <span className="text-xs font-semibold text-zinc-200">
                {activeYtItem.type === 'short' ? 'YouTube Short' : activeYtItem.type === 'playlist' ? 'YouTube Playlist' : 'YouTube Video'}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={activeYtItem.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-violet-400 hover:text-violet-300"
                >
                  Open on YouTube
                </a>
                <button
                  type="button"
                  onClick={() => setActiveYtItem(null)}
                  aria-label="Close player"
                  className="p-1.5 rounded-full bg-zinc-800 text-white hover:bg-zinc-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className={activeYtItem.type === 'short' ? 'aspect-[9/16] w-full' : 'aspect-video w-full'}>
              <iframe
                src={`${activeYtItem.embedUrl}${activeYtItem.embedUrl.includes('?') ? '&' : '?'}autoplay=1`}
                title="YouTube Player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl('')}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl('')}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size"
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Scroll to Bottom Button */}
      {showScrollDown && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest messages"
          className={`absolute right-4 z-10 flex items-center gap-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-2.5 shadow-md hover:scale-105 transition-all ${
            replyTo || editingMsg || pendingPhotos.length > 0 || pendingDocs.length > 0
              ? 'bottom-36'
              : 'bottom-20'
          }`}
        >
          <ChevronDown className="h-5 w-5" />
          {unreadWhileAway > 0 && (
            <span className="text-[11px] font-semibold text-indigo-500 pr-1">
              {unreadWhileAway}
            </span>
          )}
        </button>
      )}

      {/* Error Banner */}
      {error && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs flex items-center justify-between border-t border-rose-200 dark:border-rose-900">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pending Photos & Documents Preview Strip */}
      {(pendingPhotos.length > 0 || pendingDocs.length > 0) && (
        <div className="px-4 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center gap-2 overflow-x-auto">
          {pendingPhotos.map((photo, idx) => (
            <div key={`p-${idx}`} className="relative shrink-0">
              <img
                src={photo.previewUrl}
                alt={`Preview ${idx + 1}`}
                className="h-14 w-14 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700"
              />
              <button
                type="button"
                onClick={() =>
                  setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))
                }
                className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-zinc-900 text-white shadow"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {pendingDocs.map((doc, idx) => (
            <div
              key={`d-${idx}`}
              className="relative shrink-0 flex items-center gap-2 px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 max-w-[180px]"
            >
              <FileText className="h-4 w-4 text-indigo-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium truncate">{doc.fileName}</p>
                <p className="text-[10px] text-zinc-400">{formatFileSize(doc.sizeBytes)}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPendingDocs((prev) => prev.filter((_, i) => i !== idx))
                }
                className="ml-1 p-0.5 rounded-full bg-zinc-900 text-white shadow shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          <span className="text-xs text-zinc-500 shrink-0 pl-1">
            {pendingPhotos.length + pendingDocs.length}/6 selected
          </span>
        </div>
      )}

      {/* Reply / Edit Context Bar */}
      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-between text-xs">
          <div className="truncate pr-3 border-l-4 border-indigo-500 pl-2.5">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {editingMsg
                ? 'Editing message'
                : `Replying to ${
                    replyTo.senderId === currentUser.id ? 'yourself' : partner.displayName
                  }`}
            </span>
            <p className="truncate text-zinc-500 dark:text-zinc-400">
              {(editingMsg || replyTo).body || 'Media attachment'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setDraft('');
            }}
            className="p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* WhatsApp-style Floating Input Bar / Voice Recorder */}
      {recording ? (
        <div className="px-2.5 sm:px-4 pb-2.5 pt-1 bg-transparent flex items-center justify-between gap-2">
          <div className="flex-1 flex items-center justify-between gap-3 rounded-full nx-chat-composer px-3 py-2">
            <button
              type="button"
              onClick={() => stopVoiceRecording(false)}
              className="p-1.5 rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              title="Cancel voice note"
            >
              <Trash2 className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-sm font-medium">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span>Recording {formatDuration(recordSeconds)}</span>
            </div>

            <div className="w-6" />
          </div>

          <button
            type="button"
            onClick={() => stopVoiceRecording(true)}
            className={`p-3 rounded-full shadow-lg hover:opacity-90 ${theme.sendBtn}`}
            title="Send voice note"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="relative z-40 px-2.5 sm:px-4 pb-2.5 pt-1.5 bg-transparent flex items-end gap-2 w-full max-w-full"
        >
          {ntQuick.open && (
            <div className="absolute bottom-full left-2 right-2 sm:left-4 sm:right-auto mb-2 z-50 rounded-2xl border border-[var(--nx-border)] nx-surface shadow-2xl overflow-hidden w-auto sm:w-[360px] max-w-[360px] max-h-[60vh] flex flex-col animate-modal-in">
              <div className="px-3 py-2 border-b border-[var(--nx-border)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0 text-xs font-semibold">
                  {ntQuick.source === 'nextune' ? (
                    <Disc3 className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  )}
                  <span className="truncate">{ntQuick.source === 'nextune' ? 'NexTune' : 'NexTube'}: {ntQuick.query}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNtQuick({ open: false, source: 'nextube', loading: false, query: '', items: [], error: '', playingId: null })}
                  className="px-2 py-0.5 rounded-lg text-[11px] nx-text-muted hover:bg-black/10 dark:hover:bg-white/10"
                >
                  Close
                </button>
              </div>
              {ntQuick.loading && (
                <div className="p-4 text-xs nx-text-muted text-center">Searching {ntQuick.source === 'nextune' ? 'NexTune' : 'NexTube'}...</div>
              )}
              {!ntQuick.loading && ntQuick.error && (
                <div className="p-3 text-xs text-rose-500 text-center">{ntQuick.error}</div>
              )}
              {!ntQuick.loading && ntQuick.source === 'nextube' && ntQuick.playingId && (
                <div className="w-full aspect-video bg-black shrink-0 max-h-[210px]">
                  <iframe
                    src={`https://www.youtube.com/embed/${encodeURIComponent(ntQuick.playingId)}?autoplay=1&rel=0`}
                    title="NexTube Quick Player"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              )}
              {!ntQuick.loading && ntQuick.source === 'nextune' && ntQuick.playingId && (
                <div className="px-3 py-2 bg-violet-500/10 border-b border-[var(--nx-border)] text-[11px] text-violet-300 flex items-center gap-1.5">
                  <Disc3 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="truncate">Playing in NexTune — tap any song below to switch</span>
                </div>
              )}
              {!ntQuick.loading && ntQuick.items.length > 0 && (
                <div className="flex-1 min-h-0 max-h-44 overflow-y-auto divide-y divide-[var(--nx-border)]">
                  {ntQuick.items.map((item) => {
                    const active = ntQuick.playingId === item.videoId;
                    return (
                      <div
                        key={item.videoId}
                        className={`flex items-center gap-2.5 px-2.5 py-2 text-left transition-colors ${active ? (ntQuick.source === 'nextune' ? 'bg-violet-500/15' : 'bg-rose-500/10') : 'hover:bg-black/5 dark:hover:bg-white/5'}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setNtQuick((prev) => ({ ...prev, playingId: item.videoId }));
                            if (ntQuick.source === 'nextune' && typeof window !== 'undefined') {
                              window.dispatchEvent(new CustomEvent('nexus:play-music', {
                                detail: {
                                  videoId: item.videoId,
                                  title: item.title,
                                  artist: item.channelTitle || 'NexTune',
                                  thumbnailUrl: item.thumbnailUrl
                                }
                              }));
                            }
                          }}
                          className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                        >
                          {item.thumbnailUrl ? (
                            <img src={item.thumbnailUrl} alt="" className="h-10 w-16 rounded-md object-cover shrink-0 bg-black/20" />
                          ) : (
                            <div className="h-10 w-16 rounded-md bg-black/20 flex items-center justify-center shrink-0">
                              <Play className="h-4 w-4 text-rose-500" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate">{item.title}</p>
                            <p className="text-[10px] nx-text-muted truncate">
                              {item.channelTitle || 'YouTube'}{item.durationText ? ` · ${item.durationText}` : ''}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(`https://www.youtube.com/watch?v=${item.videoId}`);
                            inputRef.current?.focus();
                          }}
                          className="shrink-0 px-2 py-1 rounded-lg border border-[var(--nx-border)] text-[10px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                          title="Paste link into chat"
                        >
                          Share
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {showPinMenu && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowPinMenu(false)}
              />
              <div className="absolute bottom-16 right-14 sm:right-16 z-50 w-52 rounded-2xl border border-[var(--nx-border)] nx-surface shadow-2xl p-2 space-y-1 animate-modal-in">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinMenu(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 text-left"
                >
                  <ImagePlus className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Photos</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinMenu(false);
                    docInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 text-left"
                >
                  <FileText className="h-4 w-4 text-sky-500 shrink-0" />
                  <span>Documents</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinMenu(false);
                    setShowSchedule(true);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 text-left"
                >
                  <CalendarClock className="h-4 w-4 text-amber-500 shrink-0" />
                  <span>Schedule Message</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinMenu(false);
                    setShowSoundboard(true);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 text-left"
                >
                  <Volume2 className="h-4 w-4 text-violet-500 shrink-0" />
                  <span>Soundboard</span>
                </button>
                <div className="mt-1 pt-1.5 px-2.5 pb-1 border-t border-white/10">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                    <Clock className="h-3 w-3" />
                    <span>Disappearing timer</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {DISAPPEAR_OPTIONS.map((opt) => (
                      <button
                        key={opt.seconds}
                        type="button"
                        onClick={() => setDisappearTimer(opt.seconds)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
                          disappearSeconds === opt.seconds
                            ? 'bg-amber-500 text-zinc-950 shadow-xs'
                            : 'bg-white/5 hover:bg-white/15 nx-text-muted'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {(showEmojis || reactionPickerMsgId) && (
            <div className="absolute bottom-16 left-3 z-30">
              <EmojiPicker
                title={reactionPickerMsgId ? 'React with any emoji' : 'Emojis'}
                onClose={() => {
                  setShowEmojis(false);
                  setReactionPickerMsgId(null);
                }}
                onSelect={(emoji) => {
                  if (reactionPickerMsgId) {
                    handleReact(reactionPickerMsgId, emoji);
                    setReactionPickerMsgId(null);
                  } else {
                    handleDraftChange(draft + emoji);
                    inputRef.current?.focus();
                  }
                }}
              />
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => {
              handlePhotosSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={docInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md,.zip,.json,.rtf,application/pdf,text/plain,text/csv,application/zip"
            onChange={(e) => {
              handleDocsSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="relative flex-1 min-w-0 flex items-end gap-0.5 sm:gap-1 rounded-[26px] nx-chat-composer px-2 sm:px-2.5 py-1">
            <button
              type="button"
              onClick={() => {
                setShowPinMenu(false);
                setShowEmojis((prev) => !prev);
              }}
              aria-label="Emoji picker"
              className="shrink-0 p-2 rounded-full text-zinc-500 hover:text-indigo-500 transition-colors"
            >
              <Smile className="h-5 w-5" />
            </button>

            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onPaste={handlePaste}
              onBlur={stopTypingSignal}
              onKeyDown={handleKeyDown}
              placeholder="Message..."
              className="flex-1 min-w-0 w-full max-h-32 resize-none bg-transparent py-2 text-sm leading-5 outline-none"
            />

            {!editingMsg && (
              <>
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmojis(false);
                      setShowPinMenu((v) => !v);
                    }}
                    aria-label="Attachments, Schedule & Soundboard"
                    title="Attach, Schedule or Soundboard"
                    className={`p-2 rounded-full transition-colors ${
                      showPinMenu
                        ? 'text-indigo-500 bg-indigo-500/10'
                        : 'text-zinc-500 hover:text-indigo-500'
                    }`}
                  >
                    <Paperclip className="h-5 w-5" />
                  </button>


                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowPinMenu(false);
                    setShowSnapshot(true);
                  }}
                  aria-label="Take instant snapshot"
                  title="Instant Snapshot"
                  className="shrink-0 p-2 rounded-full text-zinc-500 hover:text-indigo-500 transition-colors"
                >
                  <Camera className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {draft.trim() || pendingPhotos.length > 0 || pendingDocs.length > 0 || editingMsg ? (
            <button
              type="submit"
              aria-disabled={sending}
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Send message"
              className={`shrink-0 p-2.5 rounded-full shadow-sm hover:opacity-90 transition-opacity ${
                sending ? 'opacity-50' : ''
              } ${theme.sendBtn}`}
            >
              <Send className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={startVoiceRecording}
              disabled={sending}
              aria-label="Record voice note"
              className="shrink-0 p-2.5 rounded-full nx-chat-mic shadow-md hover:opacity-95 active:scale-95 transition-all"
            >
              <Mic className="h-5 w-5" />
            </button>
          )}
        </form>
      )}

      {showMediaDocs && (
        <MediaDocsModal
          currentUserId={currentUser.id}
          partnerName={partner.displayName}
          onOpenPhoto={(url) => setLightboxUrl(url)}
          onClose={() => setShowMediaDocs(false)}
        />
      )}

      {showSoundboard && (
        <div
          onClick={() => setShowSoundboard(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--nx-border)] nx-surface p-4 sm:p-5 shadow-2xl space-y-4 animate-modal-in max-h-[75vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl nx-accent-bg flex items-center justify-center">
                  <Volume2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Soundboard</h3>
                  <p className="text-[11px] nx-text-muted">Synced with Cat Hub Sounds</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={loadChatSoundClips}
                  className="p-2 rounded-xl border nx-card-interactive"
                  title="Refresh sounds"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingSounds ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSoundboard(false)}
                  className="p-2 rounded-xl border nx-card-interactive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {soundError && <div className="text-xs text-rose-400">{soundError}</div>}

            <div className="flex-1 overflow-y-auto">
              {loadingSounds ? (
                <div className="py-10 text-center text-xs nx-text-muted">Loading soundboard...</div>
              ) : soundClips.length === 0 ? (
                <div className="rounded-2xl border border-[var(--nx-border)] p-6 text-center space-y-1.5">
                  <p className="text-xs font-semibold">No sound clips yet</p>
                  <p className="text-[11px] nx-text-muted">
                    Add clips in the Floating Cat Hub → Sounds tab and they appear right here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {soundClips.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => handlePlayChatSound(clip)}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3.5 text-center transition-all active:scale-95 ${
                        playingSoundId === clip.id
                          ? 'nx-accent-bg border-transparent shadow-md scale-[1.02]'
                          : 'nx-card-interactive'
                      }`}
                    >
                      <span className="text-2xl leading-none">{clip.emoji || '🔊'}</span>
                      <span className="text-xs font-semibold truncate w-full">{clip.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showSnapshot && (
        <SnapshotModal
          onSendSnapshot={handleSendSnapshot}
          onClose={() => setShowSnapshot(false)}
        />
      )}

      {showSchedule && (
        <ScheduleModal
          initialBody={draft}
          scheduledMessages={scheduledMessages}
          onSchedule={handleScheduleMessage}
          onCancelScheduled={handleCancelScheduled}
          onClose={() => setShowSchedule(false)}
        />
      )}

      {showE2eeModal && (
        <E2eeModal
          userId={currentUser.id}
          hasKey={Boolean(e2eeState.key)}
          enabled={e2eeState.enabled}
          fingerprint={e2eeState.fingerprint}
          onStateChanged={setE2eeState}
          onClose={() => setShowE2eeModal(false)}
        />
      )}

      {showLockSettings && (
        <ChatLockSettingsModal
          userId={currentUser.id}
          hasLock={hasChatLock}
          onLockSaved={() => {
            sessionStorage.setItem(unlockSessionKey, '1');
            setHasChatLock(true);
          }}
          onLockRemoved={() => {
            sessionStorage.removeItem(unlockSessionKey);
            setHasChatLock(false);
            setIsChatLocked(false);
          }}
          onLockNow={() => {
            sessionStorage.removeItem(unlockSessionKey);
            setIsChatLocked(true);
          }}
          onClose={() => setShowLockSettings(false)}
        />
      )}

      {isChatLocked && hasChatLock && (
        <ChatLockScreen
          userId={currentUser.id}
          onUnlock={() => {
            sessionStorage.setItem(unlockSessionKey, '1');
            setIsChatLocked(false);
          }}
        />
      )}

      {showCallLogsModal && (
        <div
          onClick={() => setShowCallLogsModal(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[80vh] flex flex-col rounded-3xl nx-card border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Phone className="h-4 w-4 text-emerald-500" />
                Recent Call Logs
              </div>
              <button
                type="button"
                onClick={() => setShowCallLogsModal(false)}
                className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--nx-border)]">
              {callLogs.length === 0 ? (
                <div className="py-10 text-center text-xs nx-text-muted">No calls recorded yet.</div>
              ) : (
                callLogs.slice(0, 30).map((c) => {
                  const isOutgoing = String(c.callerId) === String(currentUser.id);
                  const isMissed = c.status === 'missed' || c.status === 'declined' || c.status === 'failed' || (c.durationSec === 0 && !isOutgoing);
                  const isVideo = c.callType === 'video';
                  const Icon = isMissed ? PhoneMissed : isOutgoing ? PhoneOutgoing : PhoneIncoming;
                  return (
                    <div key={c.callId} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isMissed ? 'bg-rose-500/15 text-rose-500' : isOutgoing ? 'bg-sky-500/15 text-sky-500' : 'bg-emerald-500/15 text-emerald-500'
                        }`}>
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className={`font-semibold truncate ${isMissed ? 'text-rose-500' : ''}`}>
                            {isOutgoing ? 'Outgoing' : 'Incoming'} {isVideo ? 'Video' : 'Voice'} Call
                          </div>
                          <div className="text-[11px] nx-text-muted">
                            {c.durationSec > 0 ? `${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s` : c.status === 'declined' ? 'Declined' : 'No answer'} · {formatDateLabel(c.startedAt)} {formatTime(c.startedAt)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {partner?.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowCallLogsModal(false);
                              nexcallManager.startCall({ partner, callType: isVideo ? 'video' : 'audio', conversationId: 'direct' });
                            }}
                            className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          >
                            {isVideo ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete call log"
                          onClick={() => nexcallManager.deleteCallLog(c.callId)}
                          className="p-2 rounded-xl text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
