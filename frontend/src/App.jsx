import { lazy, Suspense, useEffect, useState, useCallback, useRef } from 'react';
import {
  Infinity as InfinityIcon,
  LogOut,
  Palette,
  LayoutTemplate,
  ShieldCheck,
  MessageSquare,
  Settings,
  Shield,
  Heart,
  MoreHorizontal,
  X,
  Home,
  Calendar,
  LayoutGrid,
  Images,
  Layers,
  Disc3,
  Gamepad2,
  Film,
  Tv,
  EyeOff,
  Radio,
  Maximize2,
  GripHorizontal,
  ArrowLeft,
  Sparkles,
  Eye,
  Cloud,
  Phone
} from 'lucide-react';
import { apiFetch, setCsrfToken,
  refreshCsrfToken, setSessionToken } from './api/client.js';
import { ensureRelaySession } from './utils/relayClient.js';
import { startSyncEngine, runSyncCycle, recordActivity } from './utils/syncEngine.js';
import { resolveApiUrl } from './utils/serverConfig.js';
import { loadCustomWallpaper, saveCustomWallpaper } from './utils/wallpaper.js';
import { loadDisguiseSettings, saveDisguiseSettings } from './utils/disguise.js';
import { NEXUS_LAYOUTS, normalizeLayout } from './utils/layouts.js';
import { subscribeToWebPush } from './utils/pushClient.js';
import { getSocket, reconnectSharedSocket } from './utils/socket.js';
import { startServerHealthMonitor } from './utils/serverHealth.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from './utils/e2ee.js';
import {
  NEXUS_THEMES,
  normalizeThemeMode,
  resolveEffectiveTheme
} from './utils/themes.js';
import LoginPage from './components/LoginPage.jsx';
import NexusLogoAnimated from './components/NexusLogoAnimated.jsx';
import ServerSwitchOverlay from './components/ServerSwitchOverlay.jsx';
const NexEcoShell = lazy(() => import('./components/NexEcoShell.jsx'));

const SERVICE_ACCENTS = {
  home: {
    beam: 'linear-gradient(90deg, transparent, #34d399, #38bdf8, transparent)',
    glow: 'rgba(52, 211, 153, 0.55)',
    ambient: 'rgba(52, 211, 153, 0.13)',
    iconBg: 'from-emerald-400 via-teal-500 to-sky-500'
  },
  chat: {
    beam: 'linear-gradient(90deg, transparent, #6366f1, #8b5cf6, #ec4899, transparent)',
    glow: 'rgba(99, 102, 241, 0.6)',
    ambient: 'rgba(99, 102, 241, 0.15)',
    iconBg: 'from-indigo-500 via-violet-500 to-pink-500'
  },
  calls: {
    beam: 'linear-gradient(90deg, transparent, #10b981, #22d3ee, transparent)',
    glow: 'rgba(16, 185, 129, 0.55)',
    ambient: 'rgba(16, 185, 129, 0.13)',
    iconBg: 'from-emerald-500 via-green-500 to-cyan-500'
  },
  music: {
    beam: 'linear-gradient(90deg, transparent, #ec4899, #a855f7, #38bdf8, transparent)',
    glow: 'rgba(236, 72, 153, 0.6)',
    ambient: 'rgba(168, 85, 247, 0.16)',
    iconBg: 'from-pink-500 via-purple-500 to-sky-400'
  },
  nextube: {
    beam: 'linear-gradient(90deg, transparent, #ef4444, #f97316, transparent)',
    glow: 'rgba(239, 68, 68, 0.6)',
    ambient: 'rgba(239, 68, 68, 0.14)',
    iconBg: 'from-red-500 via-orange-500 to-amber-400'
  },
  jellyfin: {
    beam: 'linear-gradient(90deg, transparent, #06b6d4, #8b5cf6, transparent)',
    glow: 'rgba(6, 182, 212, 0.55)',
    ambient: 'rgba(139, 92, 246, 0.14)',
    iconBg: 'from-cyan-400 via-indigo-500 to-violet-500'
  },
  nextcloud: {
    beam: 'linear-gradient(90deg, transparent, #0ea5e9, #38bdf8, transparent)',
    glow: 'rgba(14, 165, 233, 0.55)',
    ambient: 'rgba(14, 165, 233, 0.13)',
    iconBg: 'from-sky-400 via-blue-500 to-cyan-400'
  },
  gallery: {
    beam: 'linear-gradient(90deg, transparent, #ec4899, #8b5cf6, transparent)',
    glow: 'rgba(236, 72, 153, 0.55)',
    ambient: 'rgba(236, 72, 153, 0.13)',
    iconBg: 'from-pink-500 via-fuchsia-500 to-violet-500'
  },
  nexai: {
    beam: 'linear-gradient(90deg, transparent, #8b5cf6, #06b6d4, #34d399, transparent)',
    glow: 'rgba(139, 92, 246, 0.6)',
    ambient: 'rgba(6, 182, 212, 0.15)',
    iconBg: 'from-violet-500 via-fuchsia-500 to-cyan-400'
  },
  games: {
    beam: 'linear-gradient(90deg, transparent, #f59e0b, #ec4899, transparent)',
    glow: 'rgba(245, 158, 11, 0.55)',
    ambient: 'rgba(245, 158, 11, 0.13)',
    iconBg: 'from-amber-400 via-orange-500 to-pink-500'
  },
  plans: {
    beam: 'linear-gradient(90deg, transparent, #f43f5e, #fb923c, transparent)',
    glow: 'rgba(244, 63, 94, 0.5)',
    ambient: 'rgba(244, 63, 94, 0.12)',
    iconBg: 'from-rose-500 via-orange-400 to-amber-400'
  },
  collections: {
    beam: 'linear-gradient(90deg, transparent, #a855f7, #f472b6, transparent)',
    glow: 'rgba(168, 85, 247, 0.55)',
    ambient: 'rgba(168, 85, 247, 0.13)',
    iconBg: 'from-purple-500 via-fuchsia-500 to-pink-400'
  },
  together: {
    beam: 'linear-gradient(90deg, transparent, #ec4899, #f43f5e, transparent)',
    glow: 'rgba(236, 72, 153, 0.55)',
    ambient: 'rgba(236, 72, 153, 0.14)',
    iconBg: 'from-pink-500 via-rose-500 to-red-400'
  },
  admin: {
    beam: 'linear-gradient(90deg, transparent, #8b5cf6, #6366f1, #38bdf8, transparent)',
    glow: 'rgba(139, 92, 246, 0.6)',
    ambient: 'rgba(139, 92, 246, 0.14)',
    iconBg: 'from-violet-500 via-indigo-500 to-sky-500'
  },
  'admin-chat': {
    beam: 'linear-gradient(90deg, transparent, #a855f7, #38bdf8, transparent)',
    glow: 'rgba(168, 85, 247, 0.55)',
    ambient: 'rgba(168, 85, 247, 0.13)',
    iconBg: 'from-purple-500 via-indigo-500 to-cyan-400'
  },
  settings: {
    beam: 'linear-gradient(90deg, transparent, #64748b, #8b5cf6, transparent)',
    glow: 'rgba(139, 92, 246, 0.45)',
    ambient: 'rgba(139, 92, 246, 0.12)',
    iconBg: 'from-slate-500 via-indigo-500 to-violet-500'
  },
  security: {
    beam: 'linear-gradient(90deg, transparent, #10b981, #0ea5e9, transparent)',
    glow: 'rgba(16, 185, 129, 0.5)',
    ambient: 'rgba(16, 185, 129, 0.12)',
    iconBg: 'from-emerald-400 via-teal-500 to-sky-500'
  },
  activity: {
    beam: 'linear-gradient(90deg, transparent, #38bdf8, #818cf8, transparent)',
    glow: 'rgba(56, 189, 248, 0.5)',
    ambient: 'rgba(56, 189, 248, 0.12)',
    iconBg: 'from-sky-400 via-indigo-400 to-violet-500'
  },
  nexeco: {
    beam: 'linear-gradient(90deg, transparent, #10b981, #0ea5e9, #7c3aed, transparent)',
    glow: 'rgba(14, 165, 233, 0.65)',
    ambient: 'rgba(14, 165, 233, 0.16)',
    iconBg: 'from-emerald-400 via-sky-500 to-violet-600'
  },
  more: {
    beam: 'linear-gradient(90deg, transparent, #8b5cf6, #ec4899, transparent)',
    glow: 'rgba(168, 85, 247, 0.5)',
    ambient: 'rgba(168, 85, 247, 0.12)',
    iconBg: 'from-slate-500 via-violet-500 to-fuchsia-500'
  }
};

function renderServiceIconBadge(id, Icon, { active = false, size = 'md' } = {}) {
  const boxClass =
    size === 'sm'
      ? 'h-6 w-6 rounded-lg'
      : size === 'lg'
        ? 'h-8 w-8 rounded-xl'
        : 'h-7 w-7 rounded-xl';
  const iconClass =
    size === 'sm'
      ? 'h-3.5 w-3.5'
      : size === 'lg'
        ? 'h-4.5 w-4.5'
        : 'h-4 w-4';
  return (
    <span className={`nx-icon-luxe ${boxClass} ${active ? 'is-active' : ''}`}>
      <Icon className={iconClass} strokeWidth={active ? 2.25 : 1.9} />
    </span>
  );
}

import HomePage from './components/HomePage.jsx';
import ChatView from './components/ChatView.jsx';
import TogetherView from './components/TogetherView.jsx';
import PlansView from './components/PlansView.jsx';
import CollectionsView from './components/CollectionsView.jsx';
import SettingsPrivacyView from './components/SettingsPrivacyView.jsx';
import SecurityDashboard from './components/SecurityDashboard.jsx';
import AccountSettings from './components/AccountSettings.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import MusicView from './components/MusicView.jsx';
import NexTuneView from './components/NexTuneView.jsx';
import MusicPlayerBar from './components/MusicPlayerBar.jsx';
import GamesView from './components/GamesView.jsx';
import JellyfinView from './components/JellyfinView.jsx';
import NextcloudView from './components/NextcloudView.jsx';
import CloudFilesView from './components/CloudFilesView.jsx';
import GalleryView from './components/GalleryView.jsx';
import JourneyView from './components/JourneyView.jsx';
import ReelsView from './components/ReelsView.jsx';
import ThemeGlassBackdrop from './components/ThemeGlassBackdrop.jsx';
import AdminChatView from './components/AdminChatView.jsx';
import NexAIView from './components/NexAIView.jsx';
import ActivityView from './components/ActivityView.jsx';
import NextubeView from './components/NextubeView.jsx';
import DisguiseShell from './components/DisguiseShell.jsx';
import NextubePlayer from './components/NextubePlayer.jsx';
import FloatingNotesWidget from './components/FloatingNotesWidget.jsx';
import FloatingDisguiseButton from './components/FloatingDisguiseButton.jsx';
import StudioHome from './components/StudioHome.jsx';
import StudioLauncherDrawer from './components/StudioLauncherDrawer.jsx';
import ShortcutPalette from './components/ShortcutPalette.jsx';
import { loadShortcuts, matchShortcutAction } from './utils/shortcuts.js';
import { loadStudioPrefs, subscribeStudioPrefs } from './utils/uiExperience.js';
import { setFloatingOverlayOpen } from './utils/floatingManager.js';
import NexCallOverlay from './components/NexCallOverlay.jsx';
import { BuzzerRingOverlay } from './components/BuzzerOverlay.jsx';
import NexCallHistoryView from './components/NexCallHistoryView.jsx';
import { nexcallManager } from './utils/nexcallManager.js';
import ChatEffects from './components/ChatEffects.jsx';
import WelcomeTourModal, { APP_VERSION, WELCOME_TOUR_HIDE_KEY } from './components/WelcomeTourModal.jsx';
import NewYearSurpriseModal, { NEW_YEAR_SEEN_KEY } from './components/NewYearSurpriseModal.jsx';
import ProjectCompleteModal, { PROJECT_COMPLETE_HIDE_KEY } from './components/ProjectCompleteModal.jsx';
import DedicationWatermark from './components/DedicationWatermark.jsx';
import EmojiBurstOverlay from './components/EmojiBurstOverlay.jsx';
import { triggerEmojiBurst } from './utils/emojiBurst.js';

export default function App() {
  const [nexEcoInitialMod, setNexEcoInitialMod] = useState('notes');
  const userRef = useRef(null);
  const [themeMode, setThemeMode] = useState(() =>
    normalizeThemeMode(localStorage.getItem('nexus_theme') || 'midnight')
  );
  const [effectiveTheme, setEffectiveTheme] = useState(() =>
    resolveEffectiveTheme(localStorage.getItem('nexus_theme') || 'midnight')
  );
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [socketEpoch, setSocketEpoch] = useState(0);
  const [user, setUser] = useState(null);
  const [unreadAnnCount, setUnreadAnnCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [missedCallsCount, setMissedCallsCount] = useState(0);
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return sessionStorage.getItem('nexus_active_tab') || 'home';
    } catch {
      return 'home';
    }
  });

  const [showShortcutPalette, setShowShortcutPalette] = useState(false);
  const [shortcutBindings, setShortcutBindings] = useState(() => loadShortcuts());

  useEffect(() => {
    const onShortcutsChanged = (e) => setShortcutBindings(e.detail || loadShortcuts());
    window.addEventListener('nexus-shortcuts-changed', onShortcutsChanged);
    return () => window.removeEventListener('nexus-shortcuts-changed', onShortcutsChanged);
  }, []);

  const runShortcutAction = (actionId) => {
    const canOpenEco = userRef.current?.role === 'admin' || userRef.current?.nexecoAllowed === true;
    switch (actionId) {
      case 'palette':
        setShowShortcutPalette((v) => !v);
        break;
      case 'home':
        setActiveTab('home');
        break;
      case 'chat':
        setActiveTab('chat');
        setTimeout(() => {
          const el = document.querySelector('[data-studio-view="chat"] textarea, [data-studio-view="chat"] input[type="text"]');
          el?.focus?.();
        }, 120);
        break;
      case 'gallery':
        setActiveTab('gallery');
        break;
      case 'music':
        setActiveTab('music');
        break;
      case 'settings':
        setActiveTab('settings');
        break;
      case 'launcher':
        setShowMobileSidebar((v) => !v);
        break;
      case 'disguise':
        nexcallManager.endCall('disguised').catch(() => {});
        setStealthLocked(true);
        break;
      case 'nexeco':
        if (canOpenEco) {
          setNexEcoInitialMod('notes');
          setActiveTab('nexeco');
        }
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const onGlobalKey = (e) => {
      if (isStealthRef.current) return;
      const actionId = matchShortcutAction(e, shortcutBindings);
      if (actionId) {
        e.preventDefault();
        runShortcutAction(actionId);
      }
    };
    const onOpenEcoEvt = () => {
      const canOpenEco = userRef.current?.role === 'admin' || userRef.current?.nexecoAllowed === true;
      if (!canOpenEco) return;
      setNexEcoInitialMod('notes');
      setActiveTab('nexeco');
    };
    window.addEventListener('keydown', onGlobalKey);
    window.addEventListener('nexus:open-nexeco', onOpenEcoEvt);
    return () => {
      window.removeEventListener('keydown', onGlobalKey);
      window.removeEventListener('nexus:open-nexeco', onOpenEcoEvt);
    };
  }, [shortcutBindings]);
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [studioExperience, setStudioExperience] = useState(() => loadStudioPrefs().experience);

  useEffect(() => subscribeStudioPrefs((p) => setStudioExperience(p.experience)), []);
  const [hideMobileTopBar, setHideMobileTopBar] = useState(false);
  const lastScrollPosRef = useRef(0);
  const lastScrollElRef = useRef(null);
  const topBarLockUntilRef = useRef(0);
  const scrollAccumRef = useRef(0);

  useEffect(() => {
    let rafId = null;
    const onScrollCapture = (e) => {
      if (window.innerWidth >= 768) {
        setHideMobileTopBar(false);
        return;
      }
      const target = e.target;
      if (!target || typeof target.scrollTop !== 'number') return;
      // Ignore horizontal strips (Stories carousel, filter pills, etc.)
      if (target.scrollHeight - target.clientHeight < 180) return;
      if (Date.now() < topBarLockUntilRef.current) {
        lastScrollPosRef.current = target.scrollTop;
        scrollAccumRef.current = 0;
        return;
      }
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (lastScrollElRef.current !== target) {
          lastScrollElRef.current = target;
          lastScrollPosRef.current = target.scrollTop;
          scrollAccumRef.current = 0;
          return;
        }
        const top = target.scrollTop;
        const delta = top - lastScrollPosRef.current;
        if (Math.abs(delta) < 3) return;
        lastScrollPosRef.current = top;

        if (top <= 20) {
          scrollAccumRef.current = 0;
          setHideMobileTopBar((prev) => {
            if (!prev) return prev;
            topBarLockUntilRef.current = Date.now() + 380;
            return false;
          });
          return;
        }

        // Accumulate distance in one direction; reset on reversal to filter thumb jitter
        if ((delta > 0 && scrollAccumRef.current < 0) || (delta < 0 && scrollAccumRef.current > 0)) {
          scrollAccumRef.current = 0;
        }
        scrollAccumRef.current += delta;

        if (scrollAccumRef.current > 46 && top > 80) {
          scrollAccumRef.current = 0;
          setHideMobileTopBar((prev) => {
            if (prev) return prev;
            topBarLockUntilRef.current = Date.now() + 380;
            return true;
          });
        } else if (scrollAccumRef.current < -34) {
          scrollAccumRef.current = 0;
          setHideMobileTopBar((prev) => {
            if (!prev) return prev;
            topBarLockUntilRef.current = Date.now() + 380;
            return false;
          });
        }
      });
    };
    window.addEventListener('scroll', onScrollCapture, true);
    return () => {
      window.removeEventListener('scroll', onScrollCapture, true);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    setHideMobileTopBar(false);
    lastScrollPosRef.current = 0;
  }, [activeTab]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('buzzer') === '1') {
        setActiveTab('chat');
        sp.delete('buzzer');
        const nextUrl = window.location.pathname + (sp.toString() ? `?${sp.toString()}` : '') + window.location.hash;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {}
  }, []);

  useEffect(() => {
    setFloatingOverlayOpen(showMobileSidebar);
  }, [showMobileSidebar]);

  useEffect(() => {
    const onOpenSidebar = () => setShowMobileSidebar(true);
    window.addEventListener('nexus:open-mobile-sidebar', onOpenSidebar);
    return () => window.removeEventListener('nexus:open-mobile-sidebar', onOpenSidebar);
  }, []);
  const [swipeHint, setSwipeHint] = useState(null); // { label: string, dir: 'left' | 'right', offset: number }
  const modeSwipeRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    axis: null,
    fromReply: false
  });
  const [showWelcomeTour, setShowWelcomeTour] = useState(false);
  const [showNewYearSurprise, setShowNewYearSurprise] = useState(() => {
    try {
      const now = new Date();
      const isNewYearDay = now.getFullYear() === 2027 && now.getMonth() === 0 && now.getDate() === 1;
      return isNewYearDay && localStorage.getItem(NEW_YEAR_SEEN_KEY) !== '1';
    } catch { return false; }
  });
  const [showProjectComplete, setShowProjectComplete] = useState(() => {
    try { return localStorage.getItem(PROJECT_COMPLETE_HIDE_KEY) !== '1'; } catch { return false; }
  });
  const [customWallpaper, setCustomWallpaper] = useState(() => loadCustomWallpaper());
  const [appEffect, setAppEffect] = useState(() => {
    try {
      return localStorage.getItem('nexus_app_effect') || 'none';
    } catch {
      return 'none';
    }
  });

  const handleEffectChange = useCallback((nextEffect) => {
    const val = nextEffect || 'none';
    try {
      localStorage.setItem('nexus_app_effect', val);
    } catch {
      // Ignore
    }
    setAppEffect(val);
    apiFetch('/api/account/preferences', {
      method: 'PUT',
      body: JSON.stringify({ appEffect: val })
    }).catch(() => {});
  }, []);
  const [appLayout, setAppLayout] = useState(() => {
    try {
      return normalizeLayout(localStorage.getItem('nexus_app_layout') || 'classic');
    } catch {
      return 'classic';
    }
  });

  const handleLayoutChange = useCallback((nextLayout) => {
    const val = normalizeLayout(nextLayout);
    try {
      localStorage.setItem('nexus_app_layout', val);
    } catch {
      // Ignore
    }
    setAppLayout(val);
    apiFetch('/api/account/preferences', {
      method: 'PUT',
      body: JSON.stringify({ appLayout: val })
    }).catch(() => {});
  }, []);

  const cycleQuickLayout = useCallback(() => {
    const ids = NEXUS_LAYOUTS.map((l) => l.id);
    const idx = ids.indexOf(appLayout);
    const next = ids[(idx + 1) % ids.length];
    handleLayoutChange(next);
  }, [appLayout, handleLayoutChange]);

  useEffect(() => {
    document.documentElement.setAttribute('data-layout', appLayout);
  }, [appLayout]);

  const [videoPlayerMode, setVideoPlayerMode] = useState(() => {
    try {
      return localStorage.getItem('nexus_video_player_mode') === 'inline' ? 'inline' : 'nextube';
    } catch {
      return 'nextube';
    }
  });
  const [pendingNextubeVideo, setPendingNextubeVideo] = useState(null);
  const [activeNextubeVideo, setActiveNextubeVideo] = useState(null);
  const [nextubeVideoPos, setNextubeVideoPos] = useState(0);
  const [nextubePipMinimized, setNextubePipMinimized] = useState(false);
  const [nextubeWatchTogether, setNextubeWatchTogether] = useState(false);
  const [nextubeRemoteSync, setNextubeRemoteSync] = useState(null);
  const isMusicSyncLeaderRef = useRef(false);
  const remoteSyncSuppressUntilRef = useRef(0);
  const activeNextubeVideoRef = useRef(null);
  const [nextubePipPos, setNextubePipPos] = useState({ x: 16, y: 80 });
  const nextubePipDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 16, origY: 80 });
  const nextubeWatchTogetherRef = useRef(nextubeWatchTogether);
  nextubeWatchTogetherRef.current = nextubeWatchTogether;
  const nextubeVideoPosRef = useRef(nextubeVideoPos);
  nextubeVideoPosRef.current = nextubeVideoPos;
  const videoPlayerModeRef = useRef('nextube');

  const [activeMusicPlayer, setActiveMusicPlayer] = useState(() => {
    try {
      return localStorage.getItem('nexus_active_music_player') === 'original' ? 'original' : 'nextune';
    } catch {
      return 'nextune';
    }
  });
  const [stealthLocked, setStealthLocked] = useState(false);
  const [disguiseVersion, setDisguiseVersion] = useState(0);
  const isStealthRef = useRef(false);
  const [highPriorityToast, setHighPriorityToast] = useState(null);
  const [newJellyfinItem, setNewJellyfinItem] = useState(null);
  const [lowPriorityToast, setLowPriorityToast] = useState(null);
  const [appUpdateBanner, setAppUpdateBanner] = useState(null);

  // Global Persistent Music Player State (HTML5 Audio + YouTube Music IFrame API)
  const audioRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytReadyRef = useRef(false);
  const pendingYtLoadRef = useRef(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [playList, setPlayList] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [listenTogether, setListenTogether] = useState(false);
  const partnerOnlineRef = useRef(false);
  const listenTogetherManualRef = useRef(null);
  const [needsSyncTap, setNeedsSyncTap] = useState(false);
  const listenTogetherRef = useRef(listenTogether);
  listenTogetherRef.current = listenTogether;
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const nextuneTrackStartRef = useRef(0);
  const handlePlayTrackRef = useRef(null);
  const activeMusicPlayerRef = useRef('nextune');

  const applyTheme = useCallback((mode) => {
    const normalized = normalizeThemeMode(mode);
    const resolved = resolveEffectiveTheme(normalized);
    const themeMeta = NEXUS_THEMES.find((t) => t.id === resolved) || NEXUS_THEMES[0];

    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.classList.toggle('dark', themeMeta.isDark);
    setEffectiveTheme(resolved);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeMeta.metaColor);
    }
  }, []);

  const applyAccountPreferences = useCallback((prefs, targetUserId) => {
    if (!prefs || typeof prefs !== 'object') return;
    if (prefs.themeMode) {
      const normalized = normalizeThemeMode(prefs.themeMode);
      localStorage.setItem('nexus_theme', normalized);
      setThemeMode(normalized);
    }
    if (typeof prefs.appEffect === 'string') {
      localStorage.setItem('nexus_app_effect', prefs.appEffect);
      setAppEffect(prefs.appEffect);
    }
    if (typeof prefs.appLayout === 'string') {
      const normLayout = normalizeLayout(prefs.appLayout);
      localStorage.setItem('nexus_app_layout', normLayout);
      setAppLayout(normLayout);
    }
    if (Object.prototype.hasOwnProperty.call(prefs, 'customWallpaper')) {
      saveCustomWallpaper(prefs.customWallpaper || null);
      setCustomWallpaper(prefs.customWallpaper || null);
    }
    if (typeof prefs.chatTheme === 'string') {
      localStorage.setItem('nexus_chat_theme', prefs.chatTheme);
    }
    if (typeof prefs.chatEffect === 'string') {
      localStorage.setItem('nexus_chat_effect', prefs.chatEffect);
    }
    if (prefs.disguise && typeof prefs.disguise === 'object' && targetUserId) {
      saveDisguiseSettings(targetUserId, prefs.disguise, { syncRemote: false });
    }
  }, []);

  const handleThemeChange = useCallback((nextMode) => {
    const normalized = normalizeThemeMode(nextMode);
    localStorage.setItem('nexus_theme', normalized);
    setThemeMode(normalized);
    apiFetch('/api/account/preferences', {
      method: 'PUT',
      body: JSON.stringify({ themeMode: normalized })
    }).catch(() => {});
  }, []);

  const SWIPE_MODES = ['home', 'chat', 'music', 'nextube'];
  const SWIPE_LABELS = { home: 'Home', chat: 'Chat', music: 'NexTune', nextube: 'Nextube' };

  const handleMainTouchStart = (e) => {
    if (user?.role !== 'user' || !SWIPE_MODES.includes(activeTab) || showMobileMore || showMobileSidebar || showWelcomeTour) return;
    if (e.touches.length !== 1) return;
    const target = e.target;
    if (target?.closest?.('input, textarea, select, [role="slider"], [data-no-tab-swipe], pre, table, .overflow-x-auto')) return;
    const t = e.touches[0];

    modeSwipeRef.current = {
      active: true,
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: null,
      fromReply: Boolean(target?.closest?.('[data-swipe-reply="true"]'))
    };
  };

  const handleMainTouchMove = (e) => {
    const st = modeSwipeRef.current;
    if (!st.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;

    if (!st.axis) {
      if (Math.abs(dx) > 20 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (st.fromReply && dx > 0) {
          st.active = false;
          return;
        }
        st.axis = 'x';
      } else if (Math.abs(dy) > 12) {
        st.active = false;
        return;
      } else {
        return;
      }
    }

    const idx = SWIPE_MODES.indexOf(activeTab);
    let nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx >= SWIPE_MODES.length) nextIdx = 0; // Swipe left on Nextube exits to Home while keeping PiP
    if (nextIdx < 0) {
      setSwipeHint(null);
      return;
    }

    const clamped = Math.max(-72, Math.min(72, dx * 0.25));
    setSwipeHint({
      label: SWIPE_LABELS[SWIPE_MODES[nextIdx]],
      dir: dx < 0 ? 'left' : 'right',
      offset: clamped,
      dx
    });
  };

  const handleMainTouchEnd = () => {
    const st = modeSwipeRef.current;
    const wasActive = st.active;
    st.active = false;
    if (!wasActive || st.axis !== 'x' || !swipeHint) {
      setSwipeHint(null);
      return;
    }
    const elapsed = Math.max(1, Date.now() - st.startTime);
    const velocity = Math.abs(swipeHint.dx) / elapsed;
    const shouldSwitch = Math.abs(swipeHint.dx) >= 65 || (Math.abs(swipeHint.dx) >= 40 && velocity >= 0.35);
    if (shouldSwitch) {
      const idx = SWIPE_MODES.indexOf(activeTab);
      let nextIdx = swipeHint.dir === 'left' ? idx + 1 : idx - 1;
      if (nextIdx >= SWIPE_MODES.length) nextIdx = 0;
      if (nextIdx >= 0 && nextIdx < SWIPE_MODES.length) {
        setActiveTab(SWIPE_MODES[nextIdx]);
      }
    }
    setSwipeHint(null);
  };

  const activeTabRef = useRef(activeTab);
  const disguiseCfgRef = useRef(null);
  useEffect(() => {
    const onDisguiseChange = () => setDisguiseVersion((v) => v + 1);
    window.addEventListener('nexus-disguise-changed', onDisguiseChange);
    return () => window.removeEventListener('nexus-disguise-changed', onDisguiseChange);
  }, []);
  const navigatingFromPopRef = useRef(false);

  useEffect(() => {
    const prevTab = activeTabRef.current;
    activeTabRef.current = activeTab;
    if (activeTab === 'chat') setUnreadChatCount(0);
    try { window.dispatchEvent(new CustomEvent('nexus:hub-skin-action', { detail: { type: activeTab } })); } catch {}
    try {
      sessionStorage.setItem('nexus_active_tab', activeTab);
    } catch {
      // ignore storage errors
    }
    if (navigatingFromPopRef.current) {
      navigatingFromPopRef.current = false;
      return;
    }
    if (user?.role === 'user' && activeTab !== 'home' && prevTab !== activeTab) {
      try {
        if (window.history.state?.nexusTab !== activeTab) {
          window.history.pushState({ nexusTab: activeTab }, '');
        }
      } catch {
        // ignore history errors
      }
    }
  }, [activeTab, user?.role]);

  useEffect(() => {
    const onPopState = () => {
      if (user?.role === 'user' && activeTabRef.current !== 'home') {
        navigatingFromPopRef.current = true;
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user?.role]);

  useEffect(() => {
    applyTheme(themeMode);

    if (themeMode !== 'system' || typeof window === 'undefined') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, [themeMode, applyTheme]);

  const loadSession = async () => {
    setCheckingAuth(true);
    try {
      const data = await apiFetch('/api/auth/me');
      if (data.authenticated) {
        setCsrfToken(data.csrfToken);
        if (data.sessionToken) setSessionToken(data.sessionToken);
        setUser(data.user);
        localStorage.setItem('nexus_cached_user', JSON.stringify(data.user));
        if (data.user.preferences) applyAccountPreferences(data.user.preferences, data.user.id);
        if (data.user.role === 'user') {
          ensureRelaySession(data.user.id);
          apiFetch('/api/nextube/preferences')
            .then((pref) => {
              if (pref?.videoPlayerMode === 'inline' || pref?.videoPlayerMode === 'nextube') {
                try { localStorage.setItem('nexus_video_player_mode', pref.videoPlayerMode); } catch {}
                setVideoPlayerMode(pref.videoPlayerMode);
              }
            })
            .catch(() => {});
          apiFetch('/api/nextune/preferences')
            .then((pref) => {
              if (pref?.activePlayer === 'nextune' || pref?.activePlayer === 'original') {
                try { localStorage.setItem('nexus_active_music_player', pref.activePlayer); } catch {}
                setActiveMusicPlayer(pref.activePlayer);
              }
            })
            .catch(() => {});
          const unlockedSession = sessionStorage.getItem(`nexus_stealth_unlocked_${data.user.id}`) === '1';
          setStealthLocked(loadDisguiseSettings(data.user.id).enabled && !unlockedSession);
        } else {
          setStealthLocked(false);
        }
        setActiveTab((prev) => {
          const adminTabs = ['admin', 'security', 'settings'];
          const userTabs = ['home', 'chat', 'music', 'nextube', 'jellyfin', 'games', 'together', 'plans', 'collections', 'gallery', 'settings'];
          const allowed = data.user.role === 'admin' ? adminTabs : userTabs;
          return allowed.includes(prev) ? prev : (data.user.role === 'admin' ? 'admin' : 'home');
        });
      } else {
        setCsrfToken(null);
        setSessionToken(null);
        setStealthLocked(false);
      setUser(null);
        if (user?.id) { try { sessionStorage.removeItem(`nexus_stealth_unlocked_${user.id}`); } catch {} }
      localStorage.removeItem('nexus_cached_user');
      }
    } catch {
      try {
        const cached = localStorage.getItem('nexus_cached_user');
        if (cached) {
          const parsed = JSON.parse(cached);
          setUser(parsed);
          const unlockedSession = parsed?.id && sessionStorage.getItem(`nexus_stealth_unlocked_${parsed.id}`) === '1';
          setStealthLocked(parsed?.role === 'user' && loadDisguiseSettings(parsed.id).enabled && !unlockedSession);
          setActiveTab((prev) => {
            const adminTabs = ['admin', 'security', 'settings'];
            const userTabs = ['home', 'chat', 'music', 'nextube', 'jellyfin', 'games', 'together', 'plans', 'collections', 'gallery', 'settings'];
            const allowed = parsed.role === 'admin' ? adminTabs : userTabs;
            return allowed.includes(prev) ? prev : (parsed.role === 'admin' ? 'admin' : 'home');
          });
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  };

  useEffect(() => {
    const onSwitched = () => {
      setSocketEpoch((n) => n + 1);
      refreshCsrfToken().catch(() => {});
      apiFetch('/api/auth/me')
        .then((data) => {
          if (data?.authenticated && data?.user) {
            if (data.csrfToken) setCsrfToken(data.csrfToken);
            if (data.sessionToken) setSessionToken(data.sessionToken);
            setUser(data.user);
            localStorage.setItem('nexus_cached_user', JSON.stringify(data.user));
          }
        })
        .catch(() => {});
    };
    window.addEventListener('nexus-server-switched', onSwitched);
    loadSession();
    apiFetch('/api/sync/app-update', { timeoutMs: 3500 })
      .then((res) => {
        const upd = res?.update;
        if (upd?.id && localStorage.getItem('nexus_dismissed_update_id') !== String(upd.id)) {
          setAppUpdateBanner(upd);
        }
      })
      .catch(() => {});
    return () => window.removeEventListener('nexus-server-switched', onSwitched);
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;
    return startSyncEngine(user.id);
  }, [user?.id]);

  useEffect(() => {
    const syncWp = () => setCustomWallpaper(loadCustomWallpaper());
    window.addEventListener('nexus:wallpaper-changed', syncWp);
    return () => window.removeEventListener('nexus:wallpaper-changed', syncWp);
  }, []);

  useEffect(() => {
    const active = Boolean(customWallpaper?.dataUrl) && !(user?.role === 'user' && stealthLocked) && activeTab !== 'chat';
    document.documentElement.classList.toggle('has-wallpaper', active);
  }, [customWallpaper, user?.role, stealthLocked, activeTab]);

  useEffect(() => {
    const stealth = Boolean(user?.role === 'user' && stealthLocked);
    isStealthRef.current = stealth;
    document.documentElement.setAttribute('data-effect', (stealth || activeTab === 'reels') ? 'none' : appEffect);
  }, [user?.role, stealthLocked, appEffect, activeTab]);

  useEffect(() => {
    if (activeTab === 'chat') setHighPriorityToast(null);
    if (activeTab === 'jellyfin' && newJellyfinItem) {
      setNewJellyfinItem(null);
      setLowPriorityToast(null);
    }
  }, [activeTab, newJellyfinItem]);

  // High-priority Chat notification + Low-priority Jellyfin check
  useEffect(() => {
    if (!user || user.role !== 'user') return undefined;

    const playSoftChime = () => {
      if (localStorage.getItem('nexus_sound_chime') === 'false') return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.29);
      } catch {
        // Ignore audio context restriction
      }
    };

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const cfgNow = loadDisguiseSettings(user.id);
      subscribeToWebPush({
        disguised: Boolean(cfgNow?.disguisedNotifications),
        notifText: cfgNow?.notifText || 'A new song was added',
        promptPermission: false
      }).catch(() => {});
    }

    const socket = getSocket();
    const showSystemNotification = async (title, body, tag = 'nexus-msg') => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const opts = {
        body,
        icon: '/icon-192-v2.png',
        badge: '/icon-192-v2.png',
        tag,
        renotify: true
      };
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          if (reg?.showNotification) {
            await reg.showNotification(title, opts);
            return;
          }
        }
        new Notification(title, opts);
      } catch {
        // Ignore
      }
    };

    const onNewMsg = async (msg) => {
      if (!msg || msg.senderId === user.id) return;
      const cfg = disguiseCfgRef.current;
      const useDisguised = Boolean(cfg?.disguisedNotifications || isStealthRef.current);

      if (activeTabRef.current === 'chat' && document.visibilityState === 'visible' && !isStealthRef.current) return;

      let preview = 'New message received';
      if (!useDisguised) {
        if (msg.body) {
          if (isEncryptedPayload(msg.body)) {
            try {
              const e2ee = await loadE2eeState(user.id);
              if (e2ee?.key) {
                const dec = await decryptText(msg.body, e2ee.key);
                preview = typeof dec === 'string' ? dec : (dec?.text || 'Encrypted message');
              } else {
                preview = 'Encrypted message';
              }
            } catch {
              preview = 'Encrypted message';
            }
          } else {
            preview = msg.body;
          }
        } else if (msg.attachments?.length) {
          preview = 'Sent an attachment';
        }
      }

      if (!isStealthRef.current) {
        playSoftChime();
        setHighPriorityToast({
          id: msg.id,
          preview: useDisguised ? (cfg?.notifText || 'A new song was added') : preview
        });
        setTimeout(() => {
          setHighPriorityToast((cur) => (cur?.id === msg.id ? null : cur));
        }, 6000);
      }

      if (document.visibilityState === 'hidden' || isStealthRef.current || activeTabRef.current !== 'chat') {
        if (useDisguised) {
          showSystemNotification(
            'Nexus Music',
            cfg?.notifText || 'A new song was added',
            'nexus-music-update'
          );
        } else {
          showSystemNotification('New Message • Nexus', preview.slice(0, 120), 'nexus-chat-msg');
        }
      }
    };

    const onMusicSync = (state) => {
      if (isStealthRef.current || !listenTogetherRef.current || !state?.track || (state.senderSocketId && state.senderSocketId === socket.id)) return;
      isMusicSyncLeaderRef.current = false;
      remoteSyncSuppressUntilRef.current = Date.now() + 2500;
      const elapsed = state.isPlaying ? Math.max(0, (Date.now() - (state.updatedAt || Date.now())) / 1000) : 0;
      const targetPos = (Number(state.positionSec) || 0) + elapsed;
      const cur = currentTrackRef.current;

      if (!cur || cur.id !== state.track.id) {
        handlePlayTrackRef.current?.(state.track, null, { fromRemote: true, startAt: targetPos, autoPlay: Boolean(state.isPlaying) });
        return;
      }

      if (cur.sourceType === 'youtube') {
        const yt = ytPlayerRef.current;
        if (yt) {
          const curPos = yt.getCurrentTime?.() || 0;
          if (Math.abs(curPos - targetPos) > 3.5) yt.seekTo?.(targetPos, true);
          const ytState = yt.getPlayerState?.();
          if (state.isPlaying) {
            if (ytState !== 1) yt.playVideo?.();
            setIsPlaying(true);
          } else {
            if (ytState === 1 || ytState === 3) yt.pauseVideo?.();
            setIsPlaying(false);
          }
        }
      } else if (audioRef.current) {
        const el = audioRef.current;
        if (Math.abs((el.currentTime || 0) - targetPos) > 3.5) el.currentTime = targetPos;
        if (state.isPlaying) {
          if (el.paused) {
            el.play().then(() => {
            setIsPlaying(true);
            setNeedsSyncTap(false);
            }).catch(() => {
              setIsPlaying(false);
              setNeedsSyncTap(true);
            });
          } else {
            setIsPlaying(true);
          }
        } else {
          el.pause();
          setIsPlaying(false);
        }
      }
    };

    const onNextubeSync = (state) => {
      if (isStealthRef.current || (state?.senderSocketId && state.senderSocketId === socket.id)) return;
      if (state?.closed) {
        if (nextubeWatchTogetherRef.current) {
          setActiveNextubeVideo(null);
          setNextubeVideoPos(0);
          setNextubeWatchTogether(false);
        }
        return;
      }
      if (!state?.video?.videoId) return;
      const elapsed = state.isPlaying ? Math.max(0, (Date.now() - (state.updatedAt || Date.now())) / 1000) : 0;
      const targetPos = Math.max(0, (Number(state.positionSec) || 0) + elapsed);
      setNextubeWatchTogether(true);
      setNextubeVideoPos(targetPos);
      if (activeNextubeVideoRef.current?.videoId === state.video.videoId) {
        setNextubeRemoteSync({
          isPlaying: Boolean(state.isPlaying),
          positionSec: targetPos,
          nonce: Date.now()
        });
      } else {
        setActiveNextubeVideo(state.video);
      }
    };

    const onSocketConnect = () => {
      if (listenTogetherRef.current && !isStealthRef.current) {
        socket.emit('music:request_sync');
      }
      if (!isStealthRef.current) {
        socket.emit('nextube:request_sync');
      }
    };

    socket.on('connect', onSocketConnect);
    const onUnreadNewMsg = (msg) => {
      if (msg && user?.id && msg.senderId !== user.id) {
        setUnreadChatCount((c) => (activeTabRef.current === 'chat' ? 0 : Math.min(99, c + 1)));
      }
    };
    socket.on('message:new', onNewMsg);
    socket.on('message:new', onUnreadNewMsg);
    socket.on('music:sync_state', onMusicSync);
    const onEmojiBurst = (evt) => {
      if (isStealthRef.current || !evt?.emoji) return;
      if (evt.senderSocketId && evt.senderSocketId === socket.id) return;
      triggerEmojiBurst(evt.emoji, { broadcast: false, source: evt.source || 'remote' });
    };

    const onSoundboardPlayed = (evt) => {
      if (isStealthRef.current || !evt?.clipId) return;
      if (evt.senderSocketId && evt.senderSocketId === socket.id) return;
      let muted = false;
      try { muted = localStorage.getItem('nexus_soundboard_muted') === 'true'; } catch {}
      if (!muted) {
        try {
          const audio = new Audio(resolveApiUrl(`/api/soundboard/${evt.clipId}/audio`));
          audio.play().catch(() => {});
        } catch {}
      }
      if (evt.emoji) {
        triggerEmojiBurst(evt.emoji, { broadcast: false, source: 'soundboard-remote' });
      }
    };

    apiFetch('/api/messages/partner')
      .then((res) => {
        const online = Boolean(res?.partner?.isOnline);
        partnerOnlineRef.current = online;
        if (listenTogetherManualRef.current === null && !isStealthRef.current) {
          setListenTogether(online);
          if (online) {
            try { socket.emit('music:request_sync'); } catch {}
          }
        }
      })
      .catch(() => {});

    const onPartnerPresence = ({ isOnline }) => {
      const nextOnline = Boolean(isOnline);
      if (partnerOnlineRef.current !== nextOnline) {
        partnerOnlineRef.current = nextOnline;
        listenTogetherManualRef.current = null;
        if (!isStealthRef.current) {
          setListenTogether(nextOnline);
          if (nextOnline) {
            try { socket.emit('music:request_sync'); } catch {}
          }
        }
      }
    };

    const onSyncModelUpdated = () => {
      runSyncCycle(user.id).catch(() => {});
    };

    socket.on('nextube:sync_state', onNextubeSync);
    socket.on('emoji:burst', onEmojiBurst);
    socket.on('soundboard:played', onSoundboardPlayed);
    const onAppUpdate = (upd) => {
      if (upd?.id && localStorage.getItem('nexus_dismissed_update_id') !== String(upd.id)) {
        setAppUpdateBanner(upd);
      }
    };
    socket.on('sync:model_updated', onSyncModelUpdated);
    socket.on('presence:update', onPartnerPresence);
    socket.on('system:app_update', onAppUpdate);
    startServerHealthMonitor();
    ensureRelaySession(user.id).catch(() => {});
    if (socket.connected) onSocketConnect();

    const checkJellyfin = async () => {
      if (isStealthRef.current || document.visibilityState === 'hidden') return;
      try {
        const res = await apiFetch('/api/jellyfin/items', { timeoutMs: 6000 });
        const top = res?.items?.[0];
        if (!top?.id) return;
        const prevId = localStorage.getItem('nexus_last_jellyfin_id');
        if (!prevId) {
          localStorage.setItem('nexus_last_jellyfin_id', top.id);
          return;
        }
        if (prevId !== top.id) {
          localStorage.setItem('nexus_last_jellyfin_id', top.id);
          const title = top.name || 'New media';
          setNewJellyfinItem(title);
          setLowPriorityToast(title);
          setTimeout(() => {
            setLowPriorityToast((cur) => (cur === title ? null : cur));
          }, 5000);
        }
      } catch {
        // Jellyfin not configured or unreachable
      }
    };

    const jfInit = setTimeout(checkJellyfin, 4000);
    const jfTimer = setInterval(checkJellyfin, 300000);

    return () => {
      socket.off('connect', onSocketConnect);
      socket.off('message:new', onNewMsg);
      socket.off('message:new', onUnreadNewMsg);
      socket.off('music:sync_state', onMusicSync);
      socket.off('nextube:sync_state', onNextubeSync);
      socket.off('emoji:burst', onEmojiBurst);
      socket.off('soundboard:played', onSoundboardPlayed);
      socket.off('sync:model_updated', onSyncModelUpdated);
      socket.off('presence:update', onPartnerPresence);
      socket.off('system:app_update', onAppUpdate);
      clearTimeout(jfInit);
      clearInterval(jfTimer);
    };
  }, [user?.id, user?.role, socketEpoch]);

  // Force immediate logout whenever backend returns 401 or Socket.IO emits session:revoked
  useEffect(() => {
    const forceKick = () => {
      try { setSessionToken(null); } catch {}
      try { disconnectSocket(); } catch {}
      try { localStorage.removeItem('nexus_last_tab'); } catch {}
      setUser(null);
      setActiveTab('home');
    };
    const onExpired = () => forceKick();
    window.addEventListener('nexus:session-expired', onExpired);
    const sock = getSocket();
    const onRevoked = (payload) => {
      if (!payload || payload.allOthers || payload.sid) {
        // Re-verify immediately with server; if 401, apiFetch triggers forceKick
        apiFetch('/api/auth/me').then((res) => {
          if (!res?.authenticated) forceKick();
        }).catch(() => {});
      }
    };
    const performRemoteWipe = async () => {
      try { localStorage.clear(); } catch {}
      try { sessionStorage.clear(); } catch {}
      try {
        if (typeof caches !== 'undefined' && caches.keys) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {}
      try {
        if (typeof indexedDB !== 'undefined' && indexedDB.databases) {
          const dbs = await indexedDB.databases();
          dbs.forEach((db) => { if (db?.name) { try { indexedDB.deleteDatabase(db.name); } catch {} } });
        }
      } catch {}
      forceKick();
      try { window.location.reload(); } catch {}
    };
    const onRemoteWipe = () => { performRemoteWipe(); };
    sock?.on('session:revoked', onRevoked);
    sock?.on('user:remote-wipe', onRemoteWipe);
    return () => {
      window.removeEventListener('nexus:session-expired', onExpired);
      sock?.off('session:revoked', onRevoked);
      sock?.off('user:remote-wipe', onRemoteWipe);
    };
  }, [user?.id]);

    const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      localStorage.removeItem('nexus_cached_user');
      setCsrfToken(null);
      setUser(null);
      setActiveTab('home');
      setShowMobileMore(false);
    }
  };

  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const nextTrackRef = useRef(null);

  const ensureYtApi = useCallback(() => {
    return new Promise((resolve) => {
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
        return;
      }
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') prevReady();
        resolve(window.YT);
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      } else {
        const poll = setInterval(() => {
          if (window.YT && window.YT.Player) {
            clearInterval(poll);
            resolve(window.YT);
          }
        }, 150);
      }
    });
  }, []);

  const emitMusicSync = useCallback((trackObj, playing, posSec, force = false) => {
    if (!force && (!listenTogetherRef.current || isStealthRef.current)) return;
    if (!force && Date.now() < remoteSyncSuppressUntilRef.current) return;
    try {
      const sock = getSocket();
      sock?.emit('music:sync', {
        track: trackObj || null,
        isPlaying: Boolean(playing),
        positionSec: Number(posSec) || 0,
        updatedAt: Date.now()
      });
    } catch {
      // Ignore
    }
  }, []);

  const handlePlayTrack = useCallback((track, list, { fromRemote = false, startAt = 0, autoPlay = true, forceSync = false, skipSync = false } = {}) => {
    if (!track) return;
    const prev = currentTrackRef.current;
    if (prev && prev.provider === 'nextune' && prev.id !== track.id && nextuneTrackStartRef.current > 0) {
      const listenedSec = Math.max(0, Math.round((Date.now() - nextuneTrackStartRef.current) / 1000));
      const totalSec = ytPlayerRef.current?.getDuration?.() || 0;
      if (listenedSec >= 3) {
        const pct = totalSec > 0 ? Math.min(100, Math.round((listenedSec / totalSec) * 100)) : 0;
        const isSkip = totalSec > 15 && pct < 30;
        const isComplete = totalSec > 0 && pct >= 80;
        const vid = prev.youtubeVideoId || prev.videoId;
        if (vid && user?.id) {
          recordActivity(user.id, {
            provider: 'youtube_music',
            module: 'nextune',
            contentId: vid,
            activityType: isComplete ? 'complete' : isSkip ? 'skip' : 'play',
            durationSec: listenedSec,
            completionPct: pct,
            artist: prev.artist,
            title: prev.title
          }).catch(() => {});
        }
      }
    }
    nextuneTrackStartRef.current = track.provider === 'nextune' ? Date.now() : 0;
    if (Array.isArray(list) && list.length > 0) {
      setPlayList(list);
    }
    setCurrentTrack(track);
    setCurrentTime(startAt || 0);
    setDuration(0);
    setIsPlaying(Boolean(autoPlay));
    setNeedsSyncTap(false);
    if (!fromRemote && !skipSync) {
      isMusicSyncLeaderRef.current = true;
      emitMusicSync(track, autoPlay, startAt || 0, forceSync);
    }

    const ytVideoId = track.youtubeVideoId || track.youtubeId || track.videoId;
    if ((track.sourceType === 'youtube' || track.source === 'youtube' || Boolean(ytVideoId)) && ytVideoId) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      ensureYtApi().then((YT) => {
        if (ytPlayerRef.current) {
          if (!ytReadyRef.current || typeof ytPlayerRef.current.loadVideoById !== 'function') {
            pendingYtLoadRef.current = { ytVideoId, startAt: startAt || 0, autoPlay, fromRemote };
            return;
          }
          ytPlayerRef.current.setVolume(Math.round(volume * 100));
          ytPlayerRef.current.loadVideoById({ videoId: ytVideoId, startSeconds: startAt || 0 });
          if (!autoPlay) {
            setTimeout(() => ytPlayerRef.current?.pauseVideo?.(), 150);
          } else if (fromRemote) {
            setTimeout(() => {
              const st = ytPlayerRef.current?.getPlayerState?.();
              if (st !== 1 && st !== 3) {
                setIsPlaying(false);
                setNeedsSyncTap(true);
              }
            }, 1100);
          }
        } else {
          ytReadyRef.current = false;
          ytPlayerRef.current = new YT.Player('nexus-yt-player-host', {
            height: '200',
            width: '200',
            videoId: ytVideoId,
            playerVars: {
              autoplay: autoPlay ? 1 : 0,
              playsinline: 1,
              rel: 0,
              start: Math.max(0, Math.floor(startAt || 0)),
              origin: typeof window !== 'undefined' ? window.location.origin : undefined
            },
            events: {
              onReady: (ev) => {
                ytReadyRef.current = true;
                ev.target.setVolume(Math.round(volume * 100));
                const pending = pendingYtLoadRef.current;
                if (pending) {
                  pendingYtLoadRef.current = null;
                  ev.target.loadVideoById({ videoId: pending.ytVideoId, startSeconds: pending.startAt });
                  if (!pending.autoPlay) {
                    setTimeout(() => ev.target.pauseVideo?.(), 150);
                  } else if (pending.fromRemote) {
                    setTimeout(() => {
                      const st = ev.target.getPlayerState?.();
                      if (st !== 1 && st !== 3) {
                        setIsPlaying(false);
                        setNeedsSyncTap(true);
                      }
                    }, 1100);
                  }
                  return;
                }
                if (autoPlay) {
                  ev.target.playVideo();
                  if (fromRemote) {
                    setTimeout(() => {
                      const st = ev.target.getPlayerState?.();
                      if (st !== 1 && st !== 3) {
                        setIsPlaying(false);
                        setNeedsSyncTap(true);
                      }
                    }, 1100);
                  }
                }
              },
              onStateChange: (ev) => {
                if (ev.data === 1) {
                  setIsPlaying(true);
                  setNeedsSyncTap(false);
                  const d = ev.target.getDuration?.();
                  if (d) setDuration(d);
                } else if (ev.data === 2) {
                  setIsPlaying(false);
                } else if (ev.data === 0) {
                  const cur = currentTrackRef.current;
                  if (cur?.provider === 'nextune' && user?.id) {
                    const totalSec = Math.round(ev.target.getDuration?.() || 0);
                    const vid = cur.youtubeVideoId || cur.videoId;
                    if (vid) {
                      recordActivity(user.id, {
                        provider: 'youtube_music',
                        module: 'nextune',
                        contentId: vid,
                        activityType: 'complete',
                        durationSec: totalSec,
                        completionPct: 100,
                        artist: cur.artist,
                        title: cur.title
                      }).catch(() => {});
                    }
                    nextuneTrackStartRef.current = Date.now();
                  }
                  if (repeatRef.current) {
                    ev.target.seekTo(0, true);
                    ev.target.playVideo();
                  } else {
                    nextTrackRef.current?.();
                  }
                }
              }
            }
          });
        }
      });
      return;
    }

    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      ytPlayerRef.current.pauseVideo();
    }
    setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.src = track.streamUrl;
        audioRef.current.volume = volume;
        if (startAt > 0) {
          audioRef.current.currentTime = startAt;
        }
        if (autoPlay) {
          audioRef.current.play().catch(() => {
            setIsPlaying(false);
            if (fromRemote) setNeedsSyncTap(true);
          });
        }
      }
    }, 0);
  }, [volume, ensureYtApi, emitMusicSync]);

  handlePlayTrackRef.current = handlePlayTrack;

  const handleToggleListenTogether = useCallback(() => {
    const next = !listenTogetherRef.current;
    listenTogetherManualRef.current = next;
    setListenTogether(next);
    try {
      localStorage.setItem('nexus_listen_together', String(next));
    } catch {}
    if (next) {
      try {
        const sock = getSocket();
        if (currentTrackRef.current) {
          emitMusicSync(currentTrackRef.current, isPlaying, currentTime, true);
        } else {
          sock?.emit('music:request_sync');
        }
      } catch {}
    }
  }, [emitMusicSync, isPlaying, currentTime]);

  const handleSyncPlayTrack = useCallback((track, list) => {
    if (!track) return;
    if (!listenTogetherRef.current) {
      setListenTogether(true);
      try {
        localStorage.setItem('nexus_listen_together', 'true');
      } catch {}
    }
    handlePlayTrack(track, list, { fromRemote: false, startAt: 0, autoPlay: true, forceSync: true });
  }, [handlePlayTrack]);

  const emitNextubeSync = useCallback((video, playing = true, posSec = 0, closed = false) => {
    if (isStealthRef.current) return;
    try {
      const sock = getSocket();
      sock?.emit('nextube:sync', closed ? { closed: true } : {
        video,
        isPlaying: Boolean(playing),
        positionSec: Number(posSec) || 0
      });
    } catch {}
  }, []);

  const handleSyncNextubeVideo = useCallback((video) => {
    if (!video?.videoId) return;
    const next = !nextubeWatchTogetherRef.current;
    setNextubeWatchTogether(next);
    if (next) {
      emitNextubeSync(video, true, nextubeVideoPosRef.current || 0, false);
    }
  }, [emitNextubeSync]);

  const handleExternalNextubeVideoChange = useCallback((v) => {
    setActiveNextubeVideo(v);
    setNextubeVideoPos(0);
    setNextubePipMinimized(false);
    if (nextubeWatchTogetherRef.current) {
      if (v?.videoId) emitNextubeSync(v, true, 0, false);
      else emitNextubeSync(null, false, 0, true);
    }
  }, [emitNextubeSync]);

  const handleNextubePlaybackState = useCallback((playing, posSec) => {
    if (!nextubeWatchTogetherRef.current || !activeNextubeVideoRef.current?.videoId) return;
    emitNextubeSync(activeNextubeVideoRef.current, playing, posSec, false);
  }, [emitNextubeSync]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    isMusicSyncLeaderRef.current = true;
    if (currentTrack.sourceType === 'youtube') {
      const yt = ytPlayerRef.current;
      if (!yt) return;
      if (isPlaying) {
        yt.pauseVideo?.();
        setIsPlaying(false);
        emitMusicSync(currentTrack, false, yt.getCurrentTime?.() || currentTime);
      } else {
        yt.playVideo?.();
        setIsPlaying(true);
        emitMusicSync(currentTrack, true, yt.getCurrentTime?.() || currentTime);
      }
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      emitMusicSync(currentTrack, false, el.currentTime || 0);
    } else {
      el.play().then(() => {
        setIsPlaying(true);
        setNeedsSyncTap(false);
        emitMusicSync(currentTrack, true, el.currentTime || 0);
      }).catch(() => {});
    }
  }, [currentTrack, isPlaying, currentTime, emitMusicSync]);

  const handleNextTrack = useCallback(() => {
    if (!currentTrack || playList.length === 0) return;
    if (shuffle && playList.length > 1) {
      const others = playList.filter((t) => t.id !== currentTrack.id);
      const next = others[Math.floor(Math.random() * others.length)];
      if (next) handlePlayTrack(next, playList);
      return;
    }
    const idx = playList.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = idx >= 0 ? (idx + 1) % playList.length : 0;
    handlePlayTrack(playList[nextIdx], playList);
  }, [currentTrack, playList, shuffle, handlePlayTrack]);

  nextTrackRef.current = handleNextTrack;

  const handlePrevTrack = useCallback(() => {
    if (!currentTrack || playList.length === 0) return;
    const idx = playList.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx > 0 ? idx - 1 : playList.length - 1;
    handlePlayTrack(playList[prevIdx], playList);
  }, [currentTrack, playList, handlePlayTrack]);

  useEffect(() => {
    if (currentTrack?.sourceType !== 'youtube' || !isPlaying) return undefined;
    const timer = setInterval(() => {
      const yt = ytPlayerRef.current;
      if (!yt || typeof yt.getCurrentTime !== 'function') return;
      const t = yt.getCurrentTime();
      const d = yt.getDuration?.();
      if (Number.isFinite(t)) setCurrentTime(t);
      if (Number.isFinite(d) && d > 0) setDuration(d);
    }, 500);
    return () => clearInterval(timer);
  }, [currentTrack, isPlaying]);

  const handleSeek = (val) => {
    isMusicSyncLeaderRef.current = true;
    if (currentTrack?.sourceType === 'youtube') {
      ytPlayerRef.current?.seekTo?.(val, true);
      setCurrentTime(val);
      emitMusicSync(currentTrack, isPlaying, val);
      return;
    }
    if (!audioRef.current) return;
    audioRef.current.currentTime = val;
    setCurrentTime(val);
    emitMusicSync(currentTrack, isPlaying, val);
  };

  const handleVolumeChange = (val) => {
    setVolume(val);
    if (audioRef.current) audioRef.current.volume = val;
    ytPlayerRef.current?.setVolume?.(Math.round(val * 100));
  };

  const handleClosePlayer = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    ytPlayerRef.current?.stopVideo?.();
    setCurrentTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  };

  const cycleQuickTheme = () => {
    const order = NEXUS_THEMES.map((t) => t.id);
    const currentIdx = order.indexOf(effectiveTheme);
    const next = order[(currentIdx + 1) % order.length];
    handleThemeChange(next);
  };

  const activeThemeInfo = NEXUS_THEMES.find((t) => t.id === effectiveTheme) || NEXUS_THEMES[0];

  useEffect(() => {
    const onPlayMusicEvent = (e) => {
      const d = e?.detail || {};
      if (!d.videoId) return;
      const isNexTune = activeMusicPlayerRef.current === 'nextune';
      const track = {
        id: isNexTune ? `nextune:${d.videoId}` : `shared-yt:${d.videoId}`,
        provider: isNexTune ? 'nextune' : 'original',
        sourceType: 'youtube',
        youtubeVideoId: d.videoId,
        youtubeId: d.videoId,
        videoId: d.videoId,
        title: d.title || 'Shared Track',
        artist: d.artist || (isNexTune ? 'NexTune' : 'YouTube'),
        album: isNexTune ? 'NexTune' : '',
        coverUrl: d.thumbnailUrl || `https://i.ytimg.com/vi/${d.videoId}/hqdefault.jpg`
      };
      handlePlayTrackRef.current?.(track, [track], { skipSync: isNexTune });
      if (isNexTune) {
        apiFetch('/api/nextune/history', {
          method: 'POST',
          body: JSON.stringify({
            videoId: d.videoId,
            title: track.title,
            artist: track.artist,
            thumbnailUrl: track.coverUrl
          })
        }).catch(() => {});
      }
    };
    const onPlayVideoEvent = (e) => {
      const d = e?.detail || {};
      if (!d.videoId) return;
      const v = {
        videoId: d.videoId,
        title: d.title || 'Shared Video',
        channelTitle: d.channelTitle || 'YouTube',
        thumbnailUrl: d.thumbnailUrl || `https://i.ytimg.com/vi/${d.videoId}/hqdefault.jpg`,
        isShort: Boolean(d.isShort)
      };
      setPendingNextubeVideo(v);
      setActiveNextubeVideo(v);
      setNextubeVideoPos(0);
      setNextubePipMinimized(false);
      setActiveTab('nextube');
    };
    window.addEventListener('nexus:play-music', onPlayMusicEvent);
    window.addEventListener('nexus:play-video', onPlayVideoEvent);
    return () => {
      window.removeEventListener('nexus:play-music', onPlayMusicEvent);
      window.removeEventListener('nexus:play-video', onPlayVideoEvent);
    };
  }, []);

  useEffect(() => {
    const onMove = (e) => {
      if (!nextubePipDragRef.current.active) return;
      const dx = e.clientX - nextubePipDragRef.current.startX;
      const dy = e.clientY - nextubePipDragRef.current.startY;
      const maxX = Math.max(12, window.innerWidth - 336);
      const maxY = Math.max(12, window.innerHeight - 220);
      setNextubePipPos({
        x: Math.min(maxX, Math.max(8, nextubePipDragRef.current.origX + dx)),
        y: Math.min(maxY, Math.max(8, nextubePipDragRef.current.origY + dy))
      });
    };
    const onUp = () => {
      nextubePipDragRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  useEffect(() => {
    if (!listenTogether || !isPlaying || !currentTrack || isStealthRef.current) return undefined;
    const timer = setInterval(() => {
      if (!isMusicSyncLeaderRef.current || !listenTogetherRef.current || isStealthRef.current) return;
      const pos =
        currentTrack.sourceType === 'youtube'
          ? ytPlayerRef.current?.getCurrentTime?.() ?? currentTime
          : audioRef.current?.currentTime ?? currentTime;
      emitMusicSync(currentTrack, true, pos, false);
    }, 8000);
    return () => clearInterval(timer);
  }, [listenTogether, isPlaying, currentTrack, emitMusicSync]);

  const handleShareVideoToChat = useCallback(async (video) => {
    if (!video?.videoId || !user?.id) return false;
    const url = video.isShort
      ? `https://www.youtube.com/shorts/${video.videoId}`
      : `https://www.youtube.com/watch?v=${video.videoId}`;
    const text = `${video.title || 'Check out this video'}\n${url}`;
    let outboundBody = text;
    try {
      const e2ee = await loadE2eeState(user.id);
      if (e2ee?.enabled && e2ee?.key) {
        outboundBody = await encryptText(text, e2ee.key);
      }
    } catch {
      // Fallback to plain text if E2EE key unavailable
    }
    await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        body: outboundBody,
        clientMessageId:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `nt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      })
    });
    return true;
  }, [user?.id]);

  useEffect(() => {
    if (!user || user.role !== 'user') {
      setUnreadAnnCount(0);
      return;
    }
    let mounted = true;
    const getLastSeen = () => {
      try { return Number(localStorage.getItem(`nexus_last_seen_ann_${user.id}`) || '0') || 0; } catch { return 0; }
    };
    const refreshAnnCount = async () => {
      try {
        const res = await apiFetch('/api/space/announcements');
        if (!mounted || !Array.isArray(res?.announcements)) return;
        const seen = getLastSeen();
        setUnreadAnnCount(res.announcements.filter((a) => Number(a.id) > seen).length);
      } catch {}
    };
    refreshAnnCount();
    const socket = getSocket();
    const onCreated = () => {
      setUnreadAnnCount((c) => c + 1);
    };
    const onSeen = () => setUnreadAnnCount(0);
    socket.on('system:announcement_created', onCreated);
    window.addEventListener('nexus:announcements-seen', onSeen);
    return () => {
      mounted = false;
      socket.off('system:announcement_created', onCreated);
      window.removeEventListener('nexus:announcements-seen', onSeen);
    };
  }, [user?.id, user?.role, socketEpoch]);

  useEffect(() => {
    if (!user || user.role !== 'user') return undefined;
    const disguisedNow = Boolean(stealthLocked);
    const sendHeartbeat = () => {
      let detail = '';
      if (disguisedNow) {
        detail = 'In Disguised Mode';
      } else if (activeTab === 'music' && currentTrack?.title) {
        detail = `${isPlaying ? 'Playing' : 'Paused'}: ${currentTrack.title}`;
      } else if (activeTab === 'nextube' && activeNextubeVideo?.title) {
        detail = `Watching: ${activeNextubeVideo.title}`;
      }
      apiFetch('/api/activity/heartbeat', {
        method: 'POST',
        body: JSON.stringify({ tab: activeTab, detail, disguised: disguisedNow })
      }).catch(() => {});
    };
    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 15000);
    const onVis = () => { if (document.visibilityState === 'visible') sendHeartbeat(); };
    document.addEventListener('visibilitychange', onVis);
    const sock = getSocket();
    const onAccessUpdated = ({ activityAllowed }) => {
      setUser((prev) => {
        if (!prev) return prev;
        const next = { ...prev, activityAllowed: Boolean(activityAllowed) };
        try { localStorage.setItem('nexus_cached_user', JSON.stringify(next)); } catch {}
        return next;
      });
    };
    sock.on('activity:access_updated', onAccessUpdated);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      sock.off('activity:access_updated', onAccessUpdated);
    };
  }, [user?.id, user?.role, activeTab, stealthLocked, currentTrack?.title, isPlaying, activeNextubeVideo?.title]);

  useEffect(() => {
    if (!user || user.role !== 'user') return;
    const seenKey = `nexus_last_seen_calls_${user.id}`;
    if (activeTab === 'calls') {
      try { localStorage.setItem(seenKey, new Date().toISOString()); } catch {}
      setMissedCallsCount(0);
      return;
    }
    let alive = true;
    nexcallManager.fetchCallHistory?.()
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        let seenAt = 0;
        try { seenAt = new Date(localStorage.getItem(seenKey) || 0).getTime() || 0; } catch {}
        const missed = list.filter((c) => {
          const isMissed = c.status === 'missed' || c.status === 'declined' || c.status === 'failed';
          const isIncoming = c.direction === 'incoming' || (c.calleeId && c.calleeId === user.id);
          const ts = new Date(c.startedAt || c.createdAt || 0).getTime() || 0;
          return isMissed && isIncoming && ts > seenAt;
        }).length;
        setMissedCallsCount(Math.min(missed, 99));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [user, activeTab]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen nx-bg flex flex-col items-center justify-center gap-4 px-4">
        <NexusLogoAnimated size="hero" />
        <div className="text-xs font-semibold uppercase tracking-[0.2em] nx-text-muted animate-pulse">
          Connecting to Nexus
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        darkMode={activeThemeInfo.isDark}
        onToggleTheme={cycleQuickTheme}
        onLoginSuccess={(loggedInUser) => {
          reconnectSharedSocket();
          localStorage.setItem('nexus_cached_user', JSON.stringify(loggedInUser));
          if (loggedInUser.role === 'user') {
            ensureRelaySession(loggedInUser.id);
            setStealthLocked(loadDisguiseSettings(loggedInUser.id).enabled);
          } else {
            setStealthLocked(false);
          }
          setUser(loggedInUser);
          if (loggedInUser.preferences) applyAccountPreferences(loggedInUser.preferences, loggedInUser.id);
          setActiveTab(loggedInUser.role === 'admin' ? 'admin' : 'home');
          try {
            if (localStorage.getItem(WELCOME_TOUR_HIDE_KEY) !== 'true') {
              setShowWelcomeTour(true);
            }
          } catch {
            setShowWelcomeTour(true);
          }
        }}
      />
    );
  }

  activeMusicPlayerRef.current = activeMusicPlayer;
  videoPlayerModeRef.current = videoPlayerMode;

  const handleVideoPlayerModeChange = (nextMode) => {
    const target = nextMode === 'inline' ? 'inline' : 'nextube';
    setVideoPlayerMode(target);
    try { localStorage.setItem('nexus_video_player_mode', target); } catch {}
    apiFetch('/api/nextube/preferences', {
      method: 'PUT',
      body: JSON.stringify({ videoPlayerMode: target })
    }).catch(() => {});
  };

  const handleSwitchMusicPlayer = (nextPlayer) => {
    const target = nextPlayer === 'nextune' ? 'nextune' : 'original';
    if (target === activeMusicPlayer) return;
    // Pause active engine to prevent simultaneous playback
    try { audioRef.current?.pause(); } catch {}
    try { ytPlayerRef.current?.pauseVideo?.(); } catch {}
    setIsPlaying(false);
    setActiveMusicPlayer(target);
    try { localStorage.setItem('nexus_active_music_player', target); } catch {}
    apiFetch('/api/nextune/preferences', {
      method: 'PUT',
      body: JSON.stringify({ activePlayer: target })
    }).catch(() => {});
  };

  activeNextubeVideoRef.current = activeNextubeVideo;

  const isStealth = user.role === 'user' && stealthLocked;
  const isFullScreenTab = user.role === 'user' && (activeTab === 'chat' || activeTab === 'music' || activeTab === 'nextube' || activeTab === 'reels' || activeTab === 'admin-chat' || activeTab === 'nexai');
  const isTopBarLayout = appLayout === 'command' || appLayout === 'bento' || appLayout === 'cyberhud';
  const isDockLayout = appLayout === 'macos' || appLayout === 'minimal' || appLayout === 'pocket';
  const isRailLayout = appLayout === 'rail';
  const activeLayoutInfo = NEXUS_LAYOUTS.find((l) => l.id === appLayout) || NEXUS_LAYOUTS[0];
  const disguiseCfg = user?.id ? (void disguiseVersion, loadDisguiseSettings(user.id)) : null;
  disguiseCfgRef.current = disguiseCfg;
  userRef.current = user;

  const desktopNav =
    user.role === 'user'
      ? [
          { id: 'home', label: 'Home', icon: Home },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
          { id: 'calls', label: 'Calls', icon: Phone },
          { id: 'nexai', label: 'NexAI', icon: Sparkles },
          { id: 'reels', label: 'Reels', icon: Film },
          { id: 'music', label: 'NexTune', icon: Disc3 },
          { id: 'nextube', label: 'Nextube', icon: Tv },
          { id: 'jellyfin', label: 'Jellyfin', icon: Film },
          { id: 'games', label: 'Games', icon: Gamepad2 },
          { id: 'together', label: 'Together', icon: Heart },
          { id: 'journey', label: 'Journey', icon: Sparkles },
          { id: 'plans', label: 'Plans', icon: Calendar },
          { id: 'collections', label: 'Collections', icon: LayoutGrid },
          { id: 'gallery', label: 'Gallery', icon: Images },
          ...(user.nexecoAllowed ? [{ id: 'nexeco', label: 'NexEco', icon: Layers }] : []),
          ...(user.activityAllowed ? [{ id: 'activity', label: 'Activity', icon: Eye }] : []),
          { id: 'settings', label: 'Settings', icon: Settings }
        ]
      : [
          { id: 'admin', label: 'Admin', icon: Shield },
          { id: 'nexeco', label: 'NexEco', icon: Layers },
          { id: 'security', label: 'Security', icon: ShieldCheck },
          { id: 'settings', label: 'Settings', icon: Settings }
        ];

  if (activeTab === 'nexeco' && (user.role === 'admin' || user.nexecoAllowed)) {
    return (
      <Suspense fallback={<div className="h-[100dvh] w-full flex items-center justify-center nx-bg text-sm nx-text-muted">Opening NexEco…</div>}>
        <NexEcoShell
          initialModule={nexEcoInitialMod}
          onBackToNexus={() => setActiveTab(user.role === 'user' ? 'home' : 'admin')}
        />
      </Suspense>
    );
  }

  return (
    <div className={`h-[100dvh] flex ${
      !isStealth && !isFullScreenTab && appLayout === 'rail'
        ? 'flex-row'
        : !isStealth && !isFullScreenTab && appLayout === 'righthand'
          ? 'flex-row-reverse'
          : 'flex-col'
    } ${
      appLayout === 'command' || appLayout === 'bento' || appLayout === 'cyberhud'
        ? 'md:flex-col'
        : appLayout === 'righthand'
          ? 'md:flex-row-reverse'
          : 'md:flex-row'
    } overflow-hidden nx-bg`}>
      {!isStealth && !customWallpaper?.dataUrl && activeTab !== 'reels' && (
        <ThemeGlassBackdrop themeId={effectiveTheme} />
      )}
      {!isStealth && !isFullScreenTab && customWallpaper?.dataUrl && (
        <div
          className="fixed inset-0 z-0 pointer-events-none bg-cover bg-center"
          style={{ backgroundImage: `url(${customWallpaper.dataUrl})` }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-0"
            style={{ backgroundColor: `rgba(0, 0, 0, ${customWallpaper.dim ?? 0.55})` }}
          />
        </div>
      )}
      {!isStealth && appEffect !== 'none' && activeTab !== 'reels' && (
        <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden" aria-hidden="true">
          <ChatEffects effect={appEffect} />
        </div>
      )}
      {/* Desktop Top Command Bar (command, bento, cyberhud) */}
      {!isStealth && isTopBarLayout && (
        <header className="relative z-10 hidden md:flex shrink-0 items-center justify-between gap-3 border-b nx-surface px-4 py-2.5">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="nx-icon-badge h-8 w-8 rounded-xl bg-gradient-to-br from-emerald-400 via-sky-500 to-violet-500 text-white flex items-center justify-center shadow-md shadow-sky-500/25">
              <InfinityIcon className="h-4 w-4" />
            </div>
            <span className="font-bold text-sm tracking-tight">Nexus</span>
          </div>
          <nav className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto">
            {desktopNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`group flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    active ? 'nx-accent-bg shadow-sm' : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  {renderServiceIconBadge(item.id, Icon, { active, size: 'sm' })}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name} (click to switch)`}
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LayoutTemplate className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name} (click to switch)`}
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Palette className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>
      )}

      {/* Persistent Desktop Sidebar (classic, rail, righthand, split) */}
      {!isStealth && !isTopBarLayout && !isDockLayout && (
      <aside className={`relative z-10 hidden md:flex shrink-0 flex-col justify-between h-full min-h-0 overflow-y-auto nx-surface ${
        appLayout === 'righthand' ? 'border-l' : 'border-r'
      } ${isRailLayout ? 'md:w-[74px] p-2.5 items-center' : 'md:w-60 p-3.5'}`}>
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 px-1">
            <NexusLogoAnimated size="sm" />
            {!isRailLayout && (
              <div className="min-w-0">
                <div className="font-bold text-sm tracking-tight">Nexus</div>
                <div className="text-[11px] nx-text-muted truncate">
                  Your little corner, together ♡
                </div>
              </div>
            )}
          </div>

          <nav className="space-y-0.5">
            {desktopNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const groupLabel = !isRailLayout && user.role === 'user'
                ? item.id === 'home'
                  ? 'Connect'
                  : item.id === 'reels'
                    ? 'Watch & Listen'
                    : item.id === 'together'
                      ? 'Space & Memories'
                      : (item.id === 'nexeco' || (item.id === 'activity' && !user.nexecoAllowed) || (item.id === 'settings' && !user.nexecoAllowed && !user.activityAllowed))
                        ? 'System'
                        : null
                : null;
              return (
                <div key={item.id}>
                  {groupLabel && (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider nx-text-muted opacity-65">
                      {groupLabel}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`group w-full flex items-center ${isRailLayout ? 'justify-center px-1.5' : 'gap-2.5 px-2.5'} py-1.5 rounded-xl text-sm font-medium transition-all ${
                      active
                        ? 'nx-accent-bg shadow-sm font-semibold'
                        : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {renderServiceIconBadge(item.id, Icon, { active, size: isRailLayout ? 'lg' : 'md' })}
                    {!isRailLayout && <span>{item.label}</span>}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--nx-border)]">
          {!isRailLayout && (
            <div className="px-2 py-1 text-[11px] nx-text-muted flex items-center justify-between gap-2">
              <span className="truncate">
                Signed in as <strong className="text-[var(--nx-text)]">@{user.username}</strong>
              </span>
              <button
                type="button"
                onClick={() => setShowWelcomeTour(true)}
                title="View Nexus features & version"
                className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-md border border-[var(--nx-border)] hover:bg-black/5 dark:hover:bg-white/5"
              >
                {APP_VERSION}
              </button>
            </div>
          )}
          <div className={`flex items-center gap-1.5 ${isRailLayout ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name} (click to switch)`}
              aria-label="Switch layout"
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LayoutTemplate className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name} (click to switch)`}
              aria-label="Switch theme"
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Palette className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              className={`${isRailLayout ? 'p-2' : 'flex-1 px-3 py-2'} flex items-center justify-center gap-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5`}
            >
              <LogOut className="h-3.5 w-3.5" />
              {!isRailLayout && 'Log out'}
            </button>
          </div>
        </div>
      </aside>
      )}

      {/* Mobile Vertical Icon Rail (rail & righthand layouts on phone) */}
      {!isStealth && !isFullScreenTab && (appLayout === 'rail' || appLayout === 'righthand') && user.role === 'user' && (
        <aside className={`relative z-10 md:hidden shrink-0 w-14 h-full min-h-0 overflow-y-auto flex flex-col items-center justify-between py-2.5 nx-surface ${
          appLayout === 'righthand' ? 'border-l' : 'border-r'
        }`}>
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileSidebar(true)}
              aria-label="Open Nexus menu"
              title="Open Nexus menu"
              className="h-8 w-8 rounded-xl nx-accent-bg flex items-center justify-center shadow-sm active:scale-95 transition-transform"
            >
              <InfinityIcon className="h-4 w-4" />
            </button>
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'music', label: 'NexTune', icon: Disc3 },
              { id: 'nextube', label: 'Nextube', icon: Tv }
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`p-2.5 rounded-xl transition-all ${
                    active ? 'nx-accent-bg shadow-sm' : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <span className="relative inline-flex">
                    <Icon className="h-4 w-4" />
                    {item.id === 'home' && unreadAnnCount > 0 && (
                      <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-rose-500 animate-pulse ring-2 ring-[var(--nx-surface)]" title="New announcement" />
                    )}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              title="Reels"
              className={`p-2.5 rounded-xl transition-all ${
                activeTab === 'reels' ? 'nx-accent-bg shadow-sm' : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Film className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name}`}
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name}`}
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Top Header (hidden in full-screen tabs, rail/righthand, top-bar, and Disguise mode) */}
      {!isStealth && !isFullScreenTab && !isTopBarLayout && (
        <header style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }} className={`relative z-10 md:hidden shrink-0 nx-surface px-3 flex items-center justify-between gap-2 transition-[max-height,opacity,padding,transform] duration-300 overflow-hidden will-change-transform ${hideMobileTopBar ? "max-h-0 py-0 opacity-0 -translate-y-2 border-b-0 pointer-events-none" : "max-h-14 py-1 opacity-100 translate-y-0 border-b"}`}>
          <button
            type="button"
            onClick={() => setShowMobileSidebar(true)}
            aria-label="Open Nexus menu"
            title="Tap for all Nexus apps & tools"
            className="flex items-center gap-2 min-w-0 text-left rounded-xl pr-2 py-0.5 -ml-0.5 active:scale-[0.98] hover:bg-black/5 dark:hover:bg-white/5 transition-all"
          >
            <span className="relative shrink-0">
              <NexusLogoAnimated size="sm" />
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[var(--nx-surface,#0f172a)] border border-[var(--nx-border)] flex flex-col items-center justify-center gap-[1.5px] shadow-xs" aria-hidden="true">
                <span className="w-1.5 h-[1px] rounded-full bg-[var(--nx-text)] opacity-80" />
                <span className="w-1.5 h-[1px] rounded-full bg-[var(--nx-text)] opacity-80" />
              </span>
            </span>
            <div className="min-w-0 flex items-center">
              <span className="font-semibold text-sm leading-tight">Nexus</span>
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name}`}
              aria-label="Switch layout"
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <LayoutTemplate className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name}`}
              aria-label="Switch theme"
              className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <Palette className="h-4 w-4" />
            </button>
          </div>
        </header>
      )}

      {/* Mobile Top Command Strip (command, bento, cyberhud layouts on phone) */}
      {!isStealth && !isFullScreenTab && isTopBarLayout && user.role === 'user' && (
        <nav className="relative z-10 md:hidden shrink-0 border-b nx-surface px-2 py-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => setShowMobileSidebar(true)}
              aria-label="Open Nexus menu"
              title="Open Nexus menu"
              className="shrink-0 rounded-xl active:scale-95 transition-transform"
            >
              <NexusLogoAnimated size="sm" />
            </button>
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'nexai', label: 'NexAI', icon: Sparkles },
              { id: 'music', label: 'Music', icon: Disc3 }
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-all shrink-0 ${
                    active ? 'nx-accent-bg shadow-xs' : 'nx-text-muted'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 ${
                activeTab === 'reels' ? 'nx-accent-bg shadow-xs' : 'nx-text-muted'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              <span>Reels</span>
            </button>
          </div>
          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--nx-border)]">
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name}`}
              aria-label="Switch layout"
              className="p-1.5 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name}`}
              aria-label="Switch theme"
              className="p-1.5 rounded-xl border border-[var(--nx-border)] nx-text-muted"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
          </div>
        </nav>
      )}

      {/* Main Content Area */}
      <main
        onTouchStart={handleMainTouchStart}
        onTouchMove={handleMainTouchMove}
        onTouchEnd={handleMainTouchEnd}
        onTouchCancel={() => {
          modeSwipeRef.current.active = false;
          setSwipeHint(null);
        }}
        style={{
          transform: swipeHint?.offset ? `translateX(${swipeHint.offset}px)` : undefined,
          transition: swipeHint ? 'none' : 'transform 180ms ease-out'
        }}
        className={`relative z-10 flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden ${!isStealth && isDockLayout && !isFullScreenTab ? "pb-20" : ""}`}
      >
        {swipeHint && (
          <div
            className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-50 px-3 py-1.5 rounded-full nx-accent-bg text-xs font-semibold shadow-lg ${
              swipeHint.dir === 'left' ? 'right-3' : 'left-3'
            }`}
          >
            {swipeHint.dir === 'left' ? `${swipeHint.label} →` : `← ${swipeHint.label}`}
          </div>
        )}
        {isStealth ? (
          <DisguiseShell
            currentUser={user}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onTogglePlay={handleTogglePlay}
            activeNextubeVideo={activeNextubeVideo}
            onExternalVideoChange={handleExternalNextubeVideoChange}
            nextubeVideoPos={nextubeVideoPos}
            onExternalVideoProgress={(sec) => setNextubeVideoPos(sec)}
            nextubePipMinimized={nextubePipMinimized}
            onMinimizePip={() => setNextubePipMinimized(true)}
            onRestorePip={() => setNextubePipMinimized(false)}
            unlockCode={disguiseCfg?.code || 7}
            onUnlockStealth={() => {
              try { sessionStorage.setItem(`nexus_stealth_unlocked_${user.id}`, '1'); } catch {}
              setStealthLocked(false);
            }}
          />
        ) : (
          <div
            key={activeTab}
            className={`nx-service-stage ${isFullScreenTab ? "is-fullscreen" : "is-scrollable"}`}
            style={{
              '--nx-service-beam': (SERVICE_ACCENTS[activeTab] || SERVICE_ACCENTS.home).beam,
              '--nx-service-glow': (SERVICE_ACCENTS[activeTab] || SERVICE_ACCENTS.home).glow,
              '--nx-service-ambient': (SERVICE_ACCENTS[activeTab] || SERVICE_ACCENTS.home).ambient
            }}
          >
        {user.role === 'user' && activeTab === 'home' && (
          studioExperience === 'studio' ? (
            <StudioHome currentUser={user} onNavigate={setActiveTab} />
          ) : (
            <HomePage currentUser={user} onNavigate={setActiveTab} newJellyfinItem={newJellyfinItem} layout={appLayout} />
          )
        )}
        {user.role === 'user' && activeTab === 'chat' && <ChatView currentUser={user} onBack={() => setActiveTab('home')} onOpenCalls={() => setActiveTab('calls')} />}
        {user.role === 'user' && activeTab === 'calls' && <NexCallHistoryView currentUser={user} />}
        {user.role === 'user' && activeTab === 'journey' && <JourneyView currentUser={user} onBack={() => setActiveTab('home')} />}
        {user.role === 'user' && activeTab === 'reels' && (
          <ReelsView
            currentUser={user}
            onBack={() => setActiveTab('home')}
            onShareVideo={handleShareVideoToChat}
            onShareToChat={async (text) => {
              try {
                await apiFetch('/api/messages', { method: 'POST', body: JSON.stringify({ body: text }) });
                return true;
              } catch {
                try { navigator.clipboard?.writeText(text); } catch {}
                setActiveTab('chat');
                return false;
              }
            }}
          />
        )}
        {user.role === 'user' && user.activityAllowed && activeTab === 'activity' && (
          <ActivityView onBack={() => setActiveTab('home')} />
        )}
        {user.role === 'user' && activeTab === 'music' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
            <div className="shrink-0 border-b border-[var(--nx-border)] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3 nx-surface">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('home')}
                  title="Back to Home (music keeps playing)"
                  aria-label="Back to Home"
                  className="p-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] transition-colors"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="text-xs font-semibold nx-text-muted hidden sm:block">Music Player Mode</div>
              </div>
              <div className="inline-flex items-center p-1 rounded-2xl border border-[var(--nx-border)] nx-subtle">
                <button
                  type="button"
                  onClick={() => handleSwitchMusicPlayer('nextune')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    activeMusicPlayer === 'nextune'
                      ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-sm'
                      : 'nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  NexTune
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMusicPlayer('original')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    activeMusicPlayer === 'original'
                      ? 'nx-accent-bg shadow-sm'
                      : 'nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  Manual Player
                </button>
              </div>
            </div>

            {activeMusicPlayer === 'original' ? (
              <MusicView
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                onPlayTrack={handlePlayTrack}
                onTogglePlay={handleTogglePlay}
                onSyncQueue={(q) => {
                  if (q.length > 0 && playList.length === 0) setPlayList(q);
                }}
                listenTogether={listenTogether}
                onToggleListenTogether={handleToggleListenTogether}
                onSyncPlayTrack={handleSyncPlayTrack}
              />
            ) : (
              <NexTuneView
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                onPlayTrack={handlePlayTrack}
                onTogglePlay={handleTogglePlay}
                listenTogether={listenTogether}
                onToggleListenTogether={handleToggleListenTogether}
                onSyncPlayTrack={handleSyncPlayTrack}
              />
            )}
          </div>
        )}
        {user.role === 'user' && activeTab === 'nextube' && (
          <NextubeView
            initialVideo={pendingNextubeVideo}
            onConsumeInitialVideo={() => setPendingNextubeVideo(null)}
            externalVideo={activeNextubeVideo}
            onExternalVideoChange={handleExternalNextubeVideoChange}
            externalVideoPos={nextubeVideoPos}
            onExternalVideoProgress={(sec) => setNextubeVideoPos(sec)}
            watchTogether={nextubeWatchTogether}
            onSyncVideo={handleSyncNextubeVideo}
            isPipMinimized={nextubePipMinimized}
            onMinimizePip={() => setNextubePipMinimized(true)}
            onRestorePip={() => setNextubePipMinimized(false)}
            onBack={() => setActiveTab('home')}
            onShareToChat={handleShareVideoToChat}
            remoteSync={nextubeRemoteSync}
            onPlaybackState={handleNextubePlaybackState}
          />
        )}
        {user.role === 'user' && activeTab === 'jellyfin' && <JellyfinView currentUser={user} />}
        {user.role === 'user' && activeTab === 'gallery' && <GalleryView currentUser={user} onBack={() => setActiveTab('home')} />}
        {user.role === 'user' && activeTab === 'cloud-files' && <CloudFilesView user={user} />}
        {user.role === 'user' && activeTab === 'nextcloud' && <NextcloudView onBack={() => setActiveTab('home')} />}
        {user.role === 'user' && activeTab === 'admin-chat' && <AdminChatView currentUser={user} onBack={() => setActiveTab('home')} />}
        {user.role === 'user' && activeTab === 'nexai' && (
          <NexAIView
            currentUser={user}
            onBack={() => setActiveTab('home')}
            onNavigate={(tab) => {
              if (!isStealthRef.current && tab) setActiveTab(tab);
            }}
            onStartCall={async (callType = 'video') => {
              if (isStealthRef.current) return;
              try {
                const res = await apiFetch('/api/messages/partner');
                if (res?.partner) {
                  nexcallManager.startCall({ partner: res.partner, callType, conversationId: 'direct' });
                }
              } catch {}
            }}
            onPlayMusic={(track) => {
              if (isStealthRef.current || !track) return;
              handlePlayTrack(track, [track], { fromRemote: false, startAt: 0, autoPlay: true });
            }}
            onPlayVideo={(video) => {
              if (isStealthRef.current || !video) return;
              setPendingNextubeVideo(video);
              setActiveNextubeVideo(video);
              setActiveTab('nextube');
            }}
          />
        )}
        {user.role === 'user' && activeTab === 'games' && <GamesView currentUser={user} />}
        {user.role === 'user' && activeTab === 'plans' && <PlansView currentUser={user} />}
        {user.role === 'user' && activeTab === 'collections' && <CollectionsView currentUser={user} />}
        {user.role === 'user' && activeTab === 'together' && <TogetherView currentUser={user} />}
        {user.role === 'user' && activeTab === 'settings' && (
          <SettingsPrivacyView
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
            themeMode={themeMode}
            effectiveTheme={effectiveTheme}
            onThemeChange={handleThemeChange}
            appEffect={appEffect}
            onEffectChange={handleEffectChange}
            appLayout={appLayout}
            onLayoutChange={handleLayoutChange}
            activeMusicPlayer={activeMusicPlayer}
            onSwitchMusicPlayer={handleSwitchMusicPlayer}
            videoPlayerMode={videoPlayerMode}
            onVideoPlayerModeChange={handleVideoPlayerModeChange}
            onLogout={handleLogout}
            onEnterDisguise={() => {
              try { sessionStorage.removeItem(`nexus_stealth_unlocked_${user.id}`); } catch {}
              setStealthLocked(true);
              setActiveTab('home');
            }}
          />
        )}
        {user.role === 'user' && activeTab === 'security' && <SecurityDashboard />}

        {user.role === 'admin' && activeTab === 'admin' && <AdminDashboard />}
        {user.role === 'admin' && activeTab === 'security' && <SecurityDashboard />}
        {user.role === 'admin' && activeTab === 'settings' && (
          <AccountSettings
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
            themeMode={themeMode}
            onThemeChange={handleThemeChange}
            onOpenSecurity={() => setActiveTab('security')}
            onLogout={handleLogout}
          />
        )}
          </div>
        )}
        {user.role === 'user' && (
          <MusicPlayerBar
            track={currentTrack}
            isPlaying={isPlaying}
            audioEl={audioRef.current}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            shuffle={shuffle}
            repeat={repeat}
            onTogglePlay={handleTogglePlay}
            onNext={handleNextTrack}
            onPrev={handlePrevTrack}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onToggleShuffle={() => setShuffle((s) => !s)}
            onToggleRepeat={() => setRepeat((r) => !r)}
            onClose={handleClosePlayer}
            listenTogether={!isStealth && listenTogether}
            onToggleListenTogether={!isStealth ? handleToggleListenTogether : null}
            needsSyncTap={needsSyncTap}
            onRetrySyncPlay={() => {
              setNeedsSyncTap(false);
              if (currentTrack?.sourceType === 'youtube' && ytPlayerRef.current) {
                try {
                  ytPlayerRef.current.playVideo?.();
                  setIsPlaying(true);
                } catch {}
              } else if (audioRef.current) {
                audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
              }
              try {
                getSocket().emit('music:request_sync');
              } catch {}
            }}
          />
        )}
      </main>

      <EmojiBurstOverlay disabled={isStealth} />
      {!isStealth && <WelcomeTourModal open={showWelcomeTour} onClose={() => setShowWelcomeTour(false)} />}

      {/* High-Priority Chat Notification Banner */}
      {appUpdateBanner && (
        <div className="fixed top-3 inset-x-3 z-[90] max-w-xl mx-auto rounded-2xl border border-emerald-500/40 bg-zinc-950/95 backdrop-blur-md text-white shadow-2xl p-3.5 sm:p-4 flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs sm:text-sm font-bold text-emerald-400">Nexus Update Available</div>
            <button
              type="button"
              onClick={() => {
                try { localStorage.setItem('nexus_dismissed_update_id', String(appUpdateBanner.id)); } catch {}
                setAppUpdateBanner(null);
              }}
              className="text-zinc-400 hover:text-white text-xs px-1.5"
            >
              Later
            </button>
          </div>
          <p className="text-xs text-zinc-200 leading-relaxed">{appUpdateBanner.message}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try { localStorage.setItem('nexus_dismissed_update_id', String(appUpdateBanner.id)); } catch {}
                try {
                  if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  }
                  if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map((r) => r.update()));
                  }
                } catch {}
                window.location.reload();
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold"
            >
              Reload &amp; Update
            </button>
            <a
              href={appUpdateBanner.apkUrl || 'https://github.com/aditya3747484-creator/Nexus/releases/latest/download/Nexus-debug.apk'}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 rounded-xl border border-zinc-700 hover:bg-zinc-800 text-xs font-semibold text-white"
            >
              Download Latest APK
            </a>
          </div>
        </div>
      )}

      {!isStealth && highPriorityToast && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md rounded-2xl border border-rose-500/40 nx-surface shadow-2xl px-4 py-3 flex items-center justify-between gap-3 animate-modal-in">
          <button
            type="button"
            onClick={() => {
              setHighPriorityToast(null);
              setActiveTab('chat');
            }}
            className="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <span className="h-9 w-9 rounded-xl bg-gradient-to-tr from-rose-500 to-fuchsia-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <MessageSquare className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                New Message
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-500 text-[9px] font-bold">
                  HIGH
                </span>
              </div>
              <div className="text-xs nx-text-muted truncate">{highPriorityToast.preview}</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setHighPriorityToast(null)}
            className="p-1 rounded-lg nx-text-muted hover:opacity-80"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Low-Priority Jellyfin New Content Pill */}
      {!isStealth && !highPriorityToast && lowPriorityToast && (
        <div className="fixed top-3 right-3 z-40 max-w-xs rounded-2xl border border-[var(--nx-border)] nx-surface shadow-lg px-3.5 py-2.5 flex items-center gap-2.5 animate-modal-in">
          <Film className="h-4 w-4 nx-accent-text shrink-0" />
          <button
            type="button"
            onClick={() => {
              setLowPriorityToast(null);
              setActiveTab('jellyfin');
            }}
            className="text-left min-w-0 flex-1"
          >
            <div className="text-[11px] font-semibold">New in Jellyfin</div>
            <div className="text-[10px] nx-text-muted truncate">{lowPriorityToast}</div>
          </button>
          <button
            type="button"
            onClick={() => setLowPriorityToast(null)}
            className="p-0.5 nx-text-muted"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="fixed bottom-0 right-0 h-[120px] w-[200px] overflow-hidden pointer-events-none opacity-[0.001] -z-10" aria-hidden="true">
        <div id="nexus-yt-player-host" />
      </div>

      <audio
        ref={audioRef}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => {
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else {
            handleNextTrack();
          }
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Draggable Floating Quick Disguise Button (hidden once disguised) */}
      {user.role === 'user' && !isStealth && (
        <FloatingDisguiseButton currentUser={user} onTrigger={() => {
          nexcallManager.endCall('disguised').catch(() => {});
          try { sessionStorage.removeItem(`nexus_stealth_unlocked_${user.id}`); } catch {}
          setNextubePipMinimized(false);
          setStealthLocked(true);
        }} />
      )}

      <ServerSwitchOverlay />

      {/* Draggable Floating Picture-in-Picture Nextube Window */}
      {user.role === 'user' && !isStealth && activeNextubeVideo && (activeTab !== 'nextube' || nextubePipMinimized) && (
        <div
          style={{ left: `${nextubePipPos.x}px`, top: `${nextubePipPos.y}px` }}
          className="fixed z-40 w-[300px] sm:w-[328px] rounded-2xl border border-[var(--nx-border)] nx-surface/95 backdrop-blur-xl shadow-2xl overflow-hidden"
        >
          <div
            onPointerDown={(e) => {
              if (e.target.closest('button')) return;
              nextubePipDragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: nextubePipPos.x,
                origY: nextubePipPos.y
              };
            }}
            className="flex items-center justify-between gap-2 px-3 py-2 bg-black/30 border-b border-[var(--nx-border)] cursor-grab active:cursor-grabbing select-none touch-none"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <GripHorizontal className="h-3.5 w-3.5 nx-text-muted shrink-0" />
              <span className="text-[11px] font-bold truncate">{activeNextubeVideo.title || 'Nextube'}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleSyncNextubeVideo(activeNextubeVideo)}
                title={nextubeWatchTogether ? 'Synced with partner' : 'Sync with partner'}
                className={`p-1 rounded-lg transition-colors ${
                  nextubeWatchTogether ? 'bg-sky-500/20 text-sky-400' : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${nextubeWatchTogether ? 'animate-pulse' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setNextubePipMinimized(false);
                  setActiveTab('nextube');
                }}
                title="Expand in Nextube"
                className="p-1 rounded-lg nx-text-muted hover:text-[var(--nx-text)]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveNextubeVideo(null);
                  setNextubeVideoPos(0);
                  setNextubePipMinimized(false);
                  if (nextubeWatchTogetherRef.current) {
                    emitNextubeSync(null, false, 0, true);
                    setNextubeWatchTogether(false);
                  }
                }}
                title="Close PiP"
                className="p-1 rounded-lg nx-text-muted hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="aspect-video w-full bg-black">
            <NextubePlayer
              video={activeNextubeVideo}
              startSeconds={nextubeVideoPos}
              remoteSync={nextubeRemoteSync}
              onPlaybackState={handleNextubePlaybackState}
              onProgress={(sec) => setNextubeVideoPos(sec)}
            />
          </div>
        </div>
      )}

      {/* Global Floating Notes Widget (for messaging users) */}
      {user.role === 'user' && !isStealth && showNewYearSurprise && (
        <NewYearSurpriseModal
          userName={user.displayName || ''}
          onClose={() => setShowNewYearSurprise(false)}
          onOpenChat={() => setActiveTab('chat')}
        />
      )}
      {!isStealth && !showWelcomeTour && !showNewYearSurprise && showProjectComplete && (
        <ProjectCompleteModal
          open={showProjectComplete}
          versionLabel={APP_VERSION}
          onClose={() => setShowProjectComplete(false)}
        />
      )}
      {!isStealth && <DedicationWatermark />}
      {user.role === 'user' && !isStealth && <NexCallOverlay />}
      {!isStealth && user?.role === 'user' && (
        <BuzzerRingOverlay socket={getSocket()} onOpenChat={() => setActiveTab('chat')} />
      )}

      {user.role === 'user' && !isStealth && (
        <FloatingNotesWidget
          currentUser={user}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onNextTrack={handleNextTrack}
          onPrevTrack={handlePrevTrack}
          onPlayTrack={handlePlayTrack}
          activeMusicPlayer={activeMusicPlayer}
          onOpenMusic={() => setActiveTab('music')}
          onOpenChat={() => setActiveTab('chat')}
          activeTab={activeTab}
          onOpenPlans={() => setActiveTab('plans')}
        />
      )}

      {/* Floating Glass Dock (macos, minimal, pocket) */}
      {!isStealth && isDockLayout && !isFullScreenTab && (
        <>
          {/* Desktop Floating Glass Dock */}
          <nav className="hidden md:flex fixed bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[95vw] overflow-x-auto rounded-full border border-[var(--nx-border)] nx-surface/90 backdrop-blur-xl shadow-2xl px-2.5 py-1.5 items-center gap-1">
            {desktopNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`group flex items-center gap-1.5 pl-1.5 pr-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    active ? 'nx-accent-bg shadow-sm scale-105' : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {renderServiceIconBadge(item.id, Icon, { active, size: 'sm' })}
                  <span>{item.label}</span>
                </button>
              );
            })}
            <span className="h-5 w-px bg-[var(--nx-border)] mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name} (click to switch)`}
              aria-label="Switch layout"
              className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <LayoutTemplate className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name} (click to switch)`}
              aria-label="Switch theme"
              className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <Palette className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="inline-flex p-2 rounded-full nx-text-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </nav>

          {/* Mobile Compact Floating Glass Dock */}
          <nav className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 max-w-[94vw] rounded-full border border-[var(--nx-border)] nx-surface/95 backdrop-blur-xl shadow-2xl px-2 py-1.5 flex items-center gap-1">
            {(user.role === 'user'
              ? [
                  { id: 'home', label: 'Home', icon: Home },
                  { id: 'chat', label: 'Chat', icon: MessageSquare },
                  { id: 'nexai', label: 'NexAI', icon: Sparkles },
                  { id: 'music', label: 'NexTune', icon: Disc3 }
                ]
              : desktopNav
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`group p-1.5 rounded-full transition-all shrink-0 ${
                    active ? 'ring-2 ring-white/40 scale-110' : 'hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <span className="relative inline-flex">
                    {renderServiceIconBadge(item.id, Icon, { active, size: 'md' })}
                    {item.id === 'calls' && missedCallsCount > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                      {missedCallsCount}
                    </span>
                  )}
                  {item.id === 'chat' && unreadChatCount > 0 && (
                      <span className="absolute -top-1 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-[var(--nx-surface,#0d0d12)] shadow-sm">
                        {unreadChatCount > 9 ? '9+' : unreadChatCount}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {user.role === 'user' && (
              <button
                type="button"
                onClick={() => setActiveTab('reels')}
                title="Reels"
                className={`group p-1.5 rounded-full transition-all shrink-0 ${
                  activeTab === 'reels' ? 'ring-2 ring-white/40 scale-110' : 'hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                {renderServiceIconBadge('reels', Film, { active: activeTab === 'reels', size: 'md' })}
              </button>
            )}
            <span className="h-5 w-px bg-[var(--nx-border)] mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={cycleQuickLayout}
              title={`Layout: ${activeLayoutInfo.name}`}
              aria-label="Switch layout"
              className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <LayoutTemplate className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleQuickTheme}
              title={`Theme: ${activeThemeInfo.name}`}
              aria-label="Switch theme"
              className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <Palette className="h-4 w-4" />
            </button>
          </nav>
        </>
      )}

      {/* Mobile Bottom Navigation (hidden in full-screen Chat/NexTune/Nextube and Disguise mode) */}
      {!isStealth && !isDockLayout && !isTopBarLayout && appLayout !== 'rail' && appLayout !== 'righthand' && (user.role === 'user' ? (
        !isFullScreenTab && (
        <nav className="relative z-10 md:hidden shrink-0 border-t nx-surface px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around">
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'music', label: 'NexTune', icon: Disc3 },
            { id: 'nextube', label: 'Nextube', icon: Tv }
          ].map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`group flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all ${
                  active ? 'text-[var(--nx-text)]' : 'nx-text-muted'
                }`}
              >
                <span className="relative inline-flex">
                  {renderServiceIconBadge(item.id, item.icon, { active, size: 'md' })}
                  {item.id === 'chat' && unreadChatCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-[var(--nx-surface,#0d0d12)] shadow-sm">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveTab('reels')}
            className={`group flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all ${
              activeTab === 'reels' ? 'text-[var(--nx-text)]' : 'nx-text-muted'
            }`}
          >
            {renderServiceIconBadge('reels', Film, {
              active: activeTab === 'reels',
              size: 'md'
            })}
            <span>Reels</span>
          </button>
        </nav>
        )
      ) : (
        <nav className="relative z-10 md:hidden shrink-0 border-t nx-surface px-2 py-1.5 flex items-center justify-around">
          {desktopNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`group flex flex-col items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-semibold ${
                  activeTab === item.id ? 'text-[var(--nx-text)]' : 'nx-text-muted'
                }`}
              >
                {renderServiceIconBadge(item.id, Icon, { active: activeTab === item.id, size: 'sm' })}
                <span>{item.label}</span>
              </button>
            );
          })}
          <span className="h-5 w-px bg-[var(--nx-border)] mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={cycleQuickLayout}
            title={`Layout: ${activeLayoutInfo.name} (click to switch)`}
            aria-label="Switch layout"
            className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <LayoutTemplate className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={cycleQuickTheme}
            title={`Theme: ${activeThemeInfo.name} (click to switch)`}
            aria-label="Switch theme"
            className="p-2 rounded-full nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <Palette className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="hidden sm:inline-flex p-2 rounded-full nx-text-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </nav>
      ))}

      {!isStealth && (
        <ShortcutPalette
          open={showShortcutPalette}
          onClose={() => setShowShortcutPalette(false)}
          bindings={shortcutBindings}
          onAction={runShortcutAction}
          canOpenEco={user?.role === 'admin' || user?.nexecoAllowed === true}
        />
      )}

      {/* Mobile Slide-Out Sidebar Drawer (opened by tapping Nexus logo) */}
      {showMobileSidebar && !isStealth && studioExperience === 'studio' && (
        <StudioLauncherDrawer
          user={user}
          activeTab={activeTab}
          unreadChatCount={unreadChatCount}
          onSelectTab={setActiveTab}
          onClose={() => setShowMobileSidebar(false)}
          onLogout={handleLogout}
        />
      )}

      {showMobileSidebar && !isStealth && studioExperience !== 'studio' && (
        <div
          onClick={() => setShowMobileSidebar(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex animate-fade-in"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-[82vw] max-w-[300px] h-full overflow-y-auto nx-surface border-r border-[var(--nx-border)] shadow-2xl flex flex-col justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="space-y-4">
              {/* Brand & Profile Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <NexusLogoAnimated size="sm" />
                  <div className="min-w-0">
                    <div className="font-bold text-sm tracking-tight leading-tight">Nexus</div>
                    <div className="text-[11px] nx-text-muted truncate">{APP_VERSION}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileSidebar(false)}
                  aria-label="Close menu"
                  className="p-2 rounded-xl nx-text-muted hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-[var(--nx-border)] nx-subtle">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover shrink-0 ring-2 ring-[var(--nx-accent)]/30" />
                ) : (
                  <div className="h-10 w-10 rounded-full nx-accent-bg flex items-center justify-center text-xs font-bold shrink-0">
                    {(user.displayName || user.username || '?').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">{user.displayName || user.username}</div>
                  <div className="text-[11px] nx-text-muted truncate">@{user.username}</div>
                </div>
              </div>

              {/* Grouped Navigation */}
              {user.role === 'user' ? (
                <nav className="space-y-4">
                  {[
                    {
                      title: 'Connect',
                      items: [
                        { id: 'home', label: 'Home', icon: Home },
                        { id: 'chat', label: 'Chat', icon: MessageSquare, badge: unreadChatCount > 0 ? (unreadChatCount > 9 ? '9+' : String(unreadChatCount)) : null },
                        { id: 'calls', label: 'Calls', icon: Phone },
                        { id: 'nexai', label: 'NexAI', icon: Sparkles },
                        ...(user.activityAllowed ? [{ id: 'activity', label: 'Activity', icon: Eye }] : [])
                      ]
                    },
                    {
                      title: 'Watch & Listen',
                      items: [
                        { id: 'reels', label: 'Reels', icon: Film },
                        { id: 'music', label: 'NexTune', icon: Disc3 },
                        { id: 'nextube', label: 'Nextube', icon: Tv },
                        { id: 'jellyfin', label: 'Jellyfin', icon: Film },
                        { id: 'games', label: 'Games', icon: Gamepad2 }
                      ]
                    },
                    {
                      title: 'Space & Memories',
                      items: [
                        { id: 'together', label: 'Together', icon: Heart },
                        { id: 'journey', label: 'Journey', icon: Sparkles },
                        { id: 'plans', label: 'Plans', icon: Calendar },
                        { id: 'collections', label: 'Collections', icon: LayoutGrid },
                        { id: 'gallery', label: 'Gallery', icon: Images },
                        { id: 'cloud-files', label: 'Cloud Files', icon: Cloud },
                        { id: 'nextcloud', label: 'Nextcloud', icon: Cloud }
                      ]
                    },
                    {
                      title: 'System',
                      items: [
                        ...((user.role === 'admin' || user.nexecoAllowed) ? [{ id: 'nexeco', label: 'NexEco', icon: Layers }] : []),
                        { id: 'admin-chat', label: 'Admin Support', icon: Shield },
                        { id: 'security', label: 'Security', icon: ShieldCheck },
                        { id: 'settings', label: 'Settings', icon: Settings }
                      ]
                    }
                  ].map((group) => (
                    <div key={group.title} className="space-y-1">
                      <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider nx-text-muted opacity-70">
                        {group.title}
                      </div>
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveTab(item.id);
                              setShowMobileSidebar(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                              active
                                ? 'nx-accent-bg shadow-xs'
                                : 'nx-text-muted hover:text-[var(--nx-text)] hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              {renderServiceIconBadge(item.id, Icon, { active, size: 'sm' })}
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </nav>
              ) : (
                <nav className="space-y-1">
                  {desktopNav.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setShowMobileSidebar(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                          active ? 'nx-accent-bg shadow-xs' : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        {renderServiceIconBadge(item.id, Icon, { active, size: 'sm' })}
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* Bottom Controls */}
            <div className="pt-4 mt-4 border-t border-[var(--nx-border)] space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    cycleQuickLayout();
                    setShowMobileSidebar(false);
                  }}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl nx-subtle border border-[var(--nx-border)] text-[11px] font-semibold"
                >
                  <LayoutTemplate className="h-3.5 w-3.5 nx-accent-text" />
                  <span className="truncate">{activeLayoutInfo.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cycleQuickTheme();
                    setShowMobileSidebar(false);
                  }}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl nx-subtle border border-[var(--nx-border)] text-[11px] font-semibold"
                >
                  <Palette className="h-3.5 w-3.5 nx-accent-text" />
                  <span className="truncate">{activeThemeInfo.shortName}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile "More" Drawer */}
      {showMobileMore && (
        <div
          onClick={() => setShowMobileMore(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-3xl nx-card border-t px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3.5 animate-modal-in"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-400/40 mx-auto" />
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">Explore Nexus</span>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'nexai', label: 'NexAI', icon: Sparkles, color: 'text-cyan-400 bg-cyan-500/10' },
                { id: 'calls', label: 'Call Logs', icon: Phone, color: 'text-emerald-500 bg-emerald-500/10' },
                ...(user.activityAllowed ? [{ id: 'activity', label: 'Activity', icon: Eye, color: 'text-cyan-400 bg-cyan-500/10' }] : []),
                { id: 'nextube', label: 'Nextube', icon: Tv, color: 'text-red-500 bg-red-500/10' },
                { id: 'together', label: 'Together', icon: Heart, color: 'text-rose-500 bg-rose-500/10' },
                { id: 'plans', label: 'Plans', icon: Calendar, color: 'text-amber-500 bg-amber-500/10' },
                { id: 'jellyfin', label: 'Jellyfin', icon: Film, color: 'text-indigo-400 bg-indigo-500/10' },
                { id: 'games', label: 'Games', icon: Gamepad2, color: 'text-pink-500 bg-pink-500/10' },
                { id: 'collections', label: 'Collections', icon: LayoutGrid, color: 'text-sky-500 bg-sky-500/10' },
                ...((user.role === 'admin' || user.nexecoAllowed) ? [{ id: 'nexeco', label: 'NexEco', icon: Layers, color: 'text-sky-400 bg-sky-500/10' }] : []),
                { id: 'journey', label: 'Journey', icon: Sparkles, color: 'text-violet-400 bg-violet-500/10' },
                { id: 'reels', label: 'Reels', icon: Film, color: 'text-pink-400 bg-pink-500/10' },
                { id: 'gallery', label: 'Gallery', icon: Images, color: 'text-pink-400 bg-pink-500/10' },
                { id: 'cloud-files', label: 'Cloud Files', icon: Cloud, color: 'text-sky-400 bg-sky-500/10' },
                { id: 'nextcloud', label: 'Nextcloud', icon: Cloud, color: 'text-cyan-500 bg-cyan-500/10' },
                { id: 'admin-chat', label: 'Admin Chat', icon: Shield, color: 'text-violet-400 bg-violet-500/10' },
                { id: 'security', label: 'Security', icon: ShieldCheck, color: 'text-emerald-500 bg-emerald-500/10' },
                { id: 'settings', label: 'Settings', icon: Settings, color: 'nx-accent-text nx-accent-soft' }
              ].map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setShowMobileMore(false);
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'nx-accent-bg border-transparent shadow-xs'
                        : 'nx-subtle border-[var(--nx-border)]'
                    }`}
                  >
                    {renderServiceIconBadge(item.id, Icon, { active, size: 'lg' })}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  cycleQuickLayout();
                  setShowMobileMore(false);
                }}
                className="flex items-center justify-between px-3 py-2.5 rounded-2xl nx-subtle border border-[var(--nx-border)] text-xs font-medium"
              >
                <span className="flex items-center gap-2">
                  <LayoutTemplate className="h-4 w-4 nx-accent-text" />
                  Layout
                </span>
                <span className="text-[11px] nx-text-muted truncate max-w-[70px]">{activeLayoutInfo.name}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  cycleQuickTheme();
                  setShowMobileMore(false);
                }}
                className="flex items-center justify-between px-3 py-2.5 rounded-2xl nx-subtle border border-[var(--nx-border)] text-xs font-medium"
              >
                <span className="flex items-center gap-2">
                  <Palette className="h-4 w-4 nx-accent-text" />
                  Theme
                </span>
                <span className="text-[11px] nx-text-muted truncate max-w-[70px]">{activeThemeInfo.shortName}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-rose-500/10 text-rose-500 text-xs font-semibold"
            >
              <LogOut className="h-4 w-4" />
              Log out (@{user.username})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
