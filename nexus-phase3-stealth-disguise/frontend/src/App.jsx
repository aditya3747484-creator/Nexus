import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Infinity as InfinityIcon,
  LogOut,
  Palette,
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
  Disc3,
  Gamepad2,
  Film,
  EyeOff
} from 'lucide-react';
import { apiFetch, setCsrfToken } from './api/client.js';
import { ensureRelaySession } from './utils/relayClient.js';
import { loadCustomWallpaper } from './utils/wallpaper.js';
import { loadDisguiseSettings } from './utils/disguise.js';
import {
  NEXUS_THEMES,
  normalizeThemeMode,
  resolveEffectiveTheme
} from './utils/themes.js';
import LoginPage from './components/LoginPage.jsx';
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
import MusicPlayerBar from './components/MusicPlayerBar.jsx';
import GamesView from './components/GamesView.jsx';
import JellyfinView from './components/JellyfinView.jsx';
import FloatingNotesWidget from './components/FloatingNotesWidget.jsx';
import WelcomeTourModal, { APP_VERSION, WELCOME_TOUR_HIDE_KEY } from './components/WelcomeTourModal.jsx';

export default function App() {
  const [themeMode, setThemeMode] = useState(() =>
    normalizeThemeMode(localStorage.getItem('nexus_theme') || 'midnight')
  );
  const [effectiveTheme, setEffectiveTheme] = useState(() =>
    resolveEffectiveTheme(localStorage.getItem('nexus_theme') || 'midnight')
  );
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return sessionStorage.getItem('nexus_active_tab') || 'home';
    } catch {
      return 'home';
    }
  });
  const [showMobileMore, setShowMobileMore] = useState(false);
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
  const [customWallpaper, setCustomWallpaper] = useState(() => loadCustomWallpaper());
  const [stealthLocked, setStealthLocked] = useState(false);

  // Global Persistent Music Player State (HTML5 Audio + YouTube Music IFrame API)
  const audioRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [playList, setPlayList] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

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

  const handleThemeChange = useCallback((nextMode) => {
    const normalized = normalizeThemeMode(nextMode);
    localStorage.setItem('nexus_theme', normalized);
    setThemeMode(normalized);
  }, []);

  const SWIPE_MODES = ['home', 'chat', 'together', 'plans'];
  const SWIPE_LABELS = { home: 'Home', chat: 'Chat', together: 'Together', plans: 'Plans' };

  const handleMainTouchStart = (e) => {
    if (user?.role !== 'user' || !SWIPE_MODES.includes(activeTab) || showMobileMore || showWelcomeTour) return;
    if (e.touches.length !== 1) return;
    const target = e.target;
    if (target?.closest?.('input, textarea, select, [role="slider"], [data-no-tab-swipe]')) return;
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
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.35) {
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
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx < 0 || nextIdx >= SWIPE_MODES.length) {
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
    const shouldSwitch = Math.abs(swipeHint.dx) >= 65 || (Math.abs(swipeHint.dx) >= 36 && velocity >= 0.35);
    if (shouldSwitch) {
      const idx = SWIPE_MODES.indexOf(activeTab);
      const nextIdx = swipeHint.dir === 'left' ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < SWIPE_MODES.length) {
        setActiveTab(SWIPE_MODES[nextIdx]);
      }
    }
    setSwipeHint(null);
  };

  const activeTabRef = useRef(activeTab);
  const navigatingFromPopRef = useRef(false);

  useEffect(() => {
    const prevTab = activeTabRef.current;
    activeTabRef.current = activeTab;
    try {
      sessionStorage.setItem('nexus_active_tab', activeTab);
    } catch {
      // ignore storage errors
    }
    if (navigatingFromPopRef.current) {
      navigatingFromPopRef.current = false;
      return;
    }
    if (user?.role === 'user' && prevTab === 'home' && activeTab !== 'home') {
      try {
        window.history.pushState({ nexusTab: activeTab }, '');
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
        setUser(data.user);
        localStorage.setItem('nexus_cached_user', JSON.stringify(data.user));
        if (data.user.role === 'user') {
          ensureRelaySession(data.user.id);
          setStealthLocked(loadDisguiseSettings(data.user.id).enabled);
        } else {
          setStealthLocked(false);
        }
        setActiveTab((prev) => {
          const adminTabs = ['admin', 'security', 'settings'];
          const userTabs = ['home', 'chat', 'music', 'jellyfin', 'games', 'together', 'plans', 'collections', 'settings'];
          const allowed = data.user.role === 'admin' ? adminTabs : userTabs;
          return allowed.includes(prev) ? prev : (data.user.role === 'admin' ? 'admin' : 'home');
        });
      } else {
        setCsrfToken(null);
        setStealthLocked(false);
      setUser(null);
        localStorage.removeItem('nexus_cached_user');
      }
    } catch {
      try {
        const cached = localStorage.getItem('nexus_cached_user');
        if (cached) {
          const parsed = JSON.parse(cached);
          setUser(parsed);
          setStealthLocked(parsed?.role === 'user' && loadDisguiseSettings(parsed.id).enabled);
          setActiveTab((prev) => {
            const adminTabs = ['admin', 'security', 'settings'];
            const userTabs = ['home', 'chat', 'music', 'jellyfin', 'games', 'together', 'plans', 'collections', 'settings'];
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
    loadSession();
  }, []);

  useEffect(() => {
    const syncWp = () => setCustomWallpaper(loadCustomWallpaper());
    window.addEventListener('nexus:wallpaper-changed', syncWp);
    return () => window.removeEventListener('nexus:wallpaper-changed', syncWp);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('has-wallpaper', Boolean(customWallpaper?.dataUrl));
  }, [customWallpaper]);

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
      }
    });
  }, []);

  const handlePlayTrack = useCallback((track, list) => {
    if (!track) return;
    if (Array.isArray(list) && list.length > 0) {
      setPlayList(list);
    }
    setCurrentTrack(track);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(true);

    if (track.sourceType === 'youtube' && track.youtubeVideoId) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      ensureYtApi().then((YT) => {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
          ytPlayerRef.current.setVolume(Math.round(volume * 100));
          ytPlayerRef.current.loadVideoById(track.youtubeVideoId);
        } else {
          ytPlayerRef.current = new YT.Player('nexus-yt-player-host', {
            height: '200',
            width: '200',
            videoId: track.youtubeVideoId,
            playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
            events: {
              onReady: (ev) => {
                ev.target.setVolume(Math.round(volume * 100));
                ev.target.playVideo();
              },
              onStateChange: (ev) => {
                if (ev.data === 1) {
                  setIsPlaying(true);
                  const d = ev.target.getDuration?.();
                  if (d) setDuration(d);
                } else if (ev.data === 2) {
                  setIsPlaying(false);
                } else if (ev.data === 0) {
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
        audioRef.current.play().catch(() => setIsPlaying(false));
      }
    }, 0);
  }, [volume, ensureYtApi]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (currentTrack.sourceType === 'youtube') {
      const yt = ytPlayerRef.current;
      if (!yt) return;
      if (isPlaying) {
        yt.pauseVideo?.();
        setIsPlaying(false);
      } else {
        yt.playVideo?.();
        setIsPlaying(true);
      }
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  }, [currentTrack, isPlaying]);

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
    if (currentTrack?.sourceType === 'youtube') {
      ytPlayerRef.current?.seekTo?.(val, true);
      setCurrentTime(val);
      return;
    }
    if (!audioRef.current) return;
    audioRef.current.currentTime = val;
    setCurrentTime(val);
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
    const order = ['midnight', 'paper', 'amoled', 'warm'];
    const currentIdx = order.indexOf(effectiveTheme);
    const next = order[(currentIdx + 1) % order.length];
    handleThemeChange(next);
  };

  const activeThemeInfo = NEXUS_THEMES.find((t) => t.id === effectiveTheme) || NEXUS_THEMES[0];

  if (checkingAuth) {
    return (
      <div className="min-h-screen nx-bg flex items-center justify-center text-sm nx-text-muted">
        Loading Nexus...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        darkMode={activeThemeInfo.isDark}
        onToggleTheme={cycleQuickTheme}
        onLoginSuccess={(loggedInUser) => {
          localStorage.setItem('nexus_cached_user', JSON.stringify(loggedInUser));
          if (loggedInUser.role === 'user') {
            ensureRelaySession(loggedInUser.id);
            setStealthLocked(loadDisguiseSettings(loggedInUser.id).enabled);
          } else {
            setStealthLocked(false);
          }
          setUser(loggedInUser);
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

  const isStealth = user.role === 'user' && stealthLocked;
  const disguiseCfg = isStealth ? loadDisguiseSettings(user.id) : null;

  const desktopNav =
    user.role === 'user'
      ? [
          { id: 'home', label: 'Home', icon: Home },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
          { id: 'music', label: 'Music', icon: Disc3 },
          { id: 'jellyfin', label: 'Jellyfin', icon: Film },
          { id: 'games', label: 'Games', icon: Gamepad2 },
          { id: 'together', label: 'Together', icon: Heart },
          { id: 'plans', label: 'Plans', icon: Calendar },
          { id: 'collections', label: 'Collections', icon: LayoutGrid },
          { id: 'settings', label: 'Settings', icon: Settings }
        ]
      : [
          { id: 'admin', label: 'Admin', icon: Shield },
          { id: 'security', label: 'Security', icon: ShieldCheck },
          { id: 'settings', label: 'Settings', icon: Settings }
        ];

  return (
    <div className="h-[100dvh] flex flex-col md:flex-row overflow-hidden nx-bg">
      {/* Persistent Desktop Left Sidebar */}
      {!isStealth && (
      <aside className="relative z-10 hidden md:flex md:w-60 shrink-0 flex-col justify-between border-r nx-surface p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-1">
            <div className="h-9 w-9 rounded-xl nx-accent-bg flex items-center justify-center shadow-md shrink-0">
              <InfinityIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight">Nexus</div>
              <div className="text-[11px] nx-text-muted truncate">
                Your little corner, together ♡
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {desktopNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    active
                      ? 'nx-accent-bg shadow-sm'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--nx-border)]">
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
          <div className="flex items-center gap-1.5">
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
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>
      </aside>
      )}

      {/* Mobile Top Header (hidden in Chat and Disguise mode) */}
      {!isStealth && !(user.role === 'user' && activeTab === 'chat') && (
        <header className="md:hidden shrink-0 border-b nx-surface px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-lg nx-accent-bg flex items-center justify-center">
              <InfinityIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm leading-tight">Nexus</div>
              <div className="text-[10px] nx-text-muted truncate">
                Your little corner, together ♡
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={cycleQuickTheme}
            title={`Theme: ${activeThemeInfo.name}`}
            aria-label="Switch theme"
            className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted"
          >
            <Palette className="h-4 w-4" />
          </button>
        </header>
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
        className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden"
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
          <MusicView
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onTogglePlay={handleTogglePlay}
            onSyncQueue={(q) => {
              if (q.length > 0 && playList.length === 0) setPlayList(q);
            }}
            stealthMode
            unlockCode={disguiseCfg?.code || 7}
            onUnlockStealth={() => setStealthLocked(false)}
          />
        ) : (
          <>
        {user.role === 'user' && activeTab === 'home' && (
          <HomePage currentUser={user} onNavigate={setActiveTab} />
        )}
        {user.role === 'user' && activeTab === 'chat' && <ChatView currentUser={user} onBack={() => setActiveTab('home')} />}
        {user.role === 'user' && activeTab === 'music' && (
          <MusicView
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onTogglePlay={handleTogglePlay}
            onSyncQueue={(q) => {
              if (q.length > 0 && playList.length === 0) setPlayList(q);
            }}
          />
        )}
        {user.role === 'user' && activeTab === 'jellyfin' && <JellyfinView />}
        {user.role === 'user' && activeTab === 'games' && <GamesView currentUser={user} />}
        {user.role === 'user' && activeTab === 'plans' && <PlansView />}
        {user.role === 'user' && activeTab === 'collections' && <CollectionsView currentUser={user} />}
        {user.role === 'user' && activeTab === 'together' && <TogetherView currentUser={user} />}
        {user.role === 'user' && activeTab === 'settings' && (
          <SettingsPrivacyView
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
            themeMode={themeMode}
            effectiveTheme={effectiveTheme}
            onThemeChange={handleThemeChange}
            onLogout={handleLogout}
            onEnterDisguise={() => {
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
          </>
        )}
        {user.role === 'user' && (
          <MusicPlayerBar
            track={currentTrack}
            isPlaying={isPlaying}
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
          />
        )}
      </main>

      {!isStealth && <WelcomeTourModal open={showWelcomeTour} onClose={() => setShowWelcomeTour(false)} />}

      <div className="fixed -left-[9999px] top-0 h-1 w-1 overflow-hidden pointer-events-none opacity-0" aria-hidden="true">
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

      {/* Always-visible Quick Disguise Button (hidden once disguised) */}
      {user.role === 'user' && !isStealth && (
        <button
          type="button"
          onClick={() => setStealthLocked(true)}
          title="Quick Hide in Nexus Music"
          aria-label="Quick Hide in Nexus Music"
          className="fixed bottom-20 left-3 z-40 h-10 w-10 rounded-full border border-[var(--nx-border)] nx-card shadow-lg flex items-center justify-center nx-text-muted hover:nx-accent-text hover:scale-105 active:scale-95 transition-all opacity-80 hover:opacity-100"
        >
          <EyeOff className="h-4 w-4" />
        </button>
      )}

      {/* Global Floating Notes Widget (for messaging users) */}
      {user.role === 'user' && !isStealth && (
        <FloatingNotesWidget
          currentUser={user}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onNextTrack={handleNextTrack}
          onPrevTrack={handlePrevTrack}
          onPlayTrack={handlePlayTrack}
          onOpenMusic={() => setActiveTab('music')}
        />
      )}

      {/* Mobile Bottom Navigation (hidden in full-screen Chat and Disguise mode) */}
      {!isStealth && (user.role === 'user' ? (
        activeTab !== 'chat' && (
        <nav className="md:hidden shrink-0 border-t nx-surface px-1 py-1.5 flex items-center justify-around">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'home' ? 'nx-accent-text' : 'nx-text-muted'
            }`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'chat' ? 'nx-accent-text' : 'nx-text-muted'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('together')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'together' ? 'nx-accent-text' : 'nx-text-muted'
            }`}
          >
            <Heart className="h-5 w-5" />
            <span>Together</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'plans' ? 'nx-accent-text' : 'nx-text-muted'
            }`}
          >
            <Calendar className="h-5 w-5" />
            <span>Plans</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMobileMore(true)}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'collections' || activeTab === 'security' || activeTab === 'settings' || showMobileMore
                ? 'nx-accent-text'
                : 'nx-text-muted'
            }`}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span>More</span>
          </button>
        </nav>
        )
      ) : (
        <nav className="md:hidden shrink-0 border-t nx-surface px-2 py-1.5 flex items-center justify-around">
          {desktopNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium ${
                  activeTab === item.id ? 'nx-accent-text' : 'nx-text-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      ))}

      {/* Mobile "More" Drawer */}
      {showMobileMore && (
        <div
          onClick={() => setShowMobileMore(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl nx-card border-t p-5 space-y-3 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">More Options</span>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('music');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <Disc3 className="h-5 w-5 nx-accent-text" />
              Nexus Music
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('jellyfin');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <Film className="h-5 w-5 text-indigo-400" />
              Jellyfin (Movies &amp; Shows)
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('games');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <Gamepad2 className="h-5 w-5 text-pink-500" />
              Couple Games
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('collections');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <LayoutGrid className="h-5 w-5 text-sky-500" />
              Collections
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('security');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              Privacy &amp; Security
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <Settings className="h-5 w-5 nx-accent-text" />
              Settings
            </button>

            <button
              type="button"
              onClick={() => {
                cycleQuickTheme();
                setShowMobileMore(false);
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-2xl nx-subtle text-sm font-medium"
            >
              <span className="flex items-center gap-3">
                <Palette className="h-4 w-4 nx-accent-text" />
                Switch Theme
              </span>
              <span className="text-xs nx-text-muted">{activeThemeInfo.shortName}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 text-rose-500 text-sm font-medium"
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
