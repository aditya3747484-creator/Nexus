import { useEffect, useState, useCallback } from 'react';
import {
  Infinity as InfinityIcon,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  MessageSquare,
  Settings,
  Shield,
  Heart,
  MoreHorizontal,
  X,
  Home,
  Calendar,
  LayoutGrid
} from 'lucide-react';
import { apiFetch, setCsrfToken } from './api/client.js';
import LoginPage from './components/LoginPage.jsx';
import HomePage from './components/HomePage.jsx';
import ChatView from './components/ChatView.jsx';
import TogetherView from './components/TogetherView.jsx';
import SettingsPrivacyView from './components/SettingsPrivacyView.jsx';
import SecurityDashboard from './components/SecurityDashboard.jsx';
import AccountSettings from './components/AccountSettings.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import FloatingNotesWidget from './components/FloatingNotesWidget.jsx';

export default function App() {
  const [themeMode, setThemeMode] = useState('dark'); // 'light' | 'dark' | 'system'
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'chat' | 'together' | 'plans' | 'collections' | 'settings' | 'admin' | 'security'
  const [showMobileMore, setShowMobileMore] = useState(false);

  const applyTheme = useCallback((mode) => {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  useEffect(() => {
    applyTheme(themeMode);
  }, [themeMode, applyTheme]);

  const loadSession = async () => {
    setCheckingAuth(true);
    try {
      const data = await apiFetch('/api/auth/me');
      if (data.authenticated) {
        setCsrfToken(data.csrfToken);
        setUser(data.user);
        setActiveTab(data.user.role === 'admin' ? 'admin' : 'home');
      } else {
        setCsrfToken(null);
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setCsrfToken(null);
      setUser(null);
      setActiveTab('home');
      setShowMobileMore(false);
    }
  };

  const toggleQuickTheme = () => {
    setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-zinc-500">
        Loading Nexus...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        darkMode={themeMode === 'dark'}
        onToggleTheme={toggleQuickTheme}
        onLoginSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveTab(loggedInUser.role === 'admin' ? 'admin' : 'home');
        }}
      />
    );
  }

  const desktopNav =
    user.role === 'user'
      ? [
          { id: 'home', label: 'Home', icon: Home },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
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
    <div className="h-[100dvh] flex flex-col md:flex-row overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {/* Persistent Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col justify-between border-r border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-1">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-violet-600/20 shrink-0">
              <InfinityIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight">Nexus</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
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
                      ? 'bg-gradient-to-r from-violet-600/90 to-indigo-600/90 text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-violet-950/40'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
          <div className="px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            Signed in as <strong className="text-zinc-800 dark:text-zinc-200">@{user.username}</strong>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleQuickTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              {themeMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header (hidden in Chat for full-screen conversation) */}
      {!(user.role === 'user' && activeTab === 'chat') && (
        <header className="md:hidden shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-8 w-8 shrink-0 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center">
            <InfinityIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight">Nexus</div>
            <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
              Your little corner, together ♡
            </div>
          </div>
        </div>
      </header>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {user.role === 'user' && activeTab === 'home' && (
          <HomePage currentUser={user} onNavigate={setActiveTab} />
        )}
        {user.role === 'user' && activeTab === 'chat' && <ChatView currentUser={user} />}
        {user.role === 'user' && activeTab === 'plans' && (
          <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
            <div className="max-w-md text-center space-y-3 rounded-3xl border border-zinc-200 dark:border-violet-900/40 bg-white dark:bg-[#131120] p-8">
              <Calendar className="h-10 w-10 mx-auto text-violet-500" />
              <h2 className="text-lg font-semibold">Plans</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Calendar, Reminders, and Bucket List will be added in Phase 4.
              </p>
            </div>
          </div>
        )}
        {user.role === 'user' && activeTab === 'collections' && (
          <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
            <div className="max-w-md text-center space-y-3 rounded-3xl border border-zinc-200 dark:border-violet-900/40 bg-white dark:bg-[#131120] p-8">
              <LayoutGrid className="h-10 w-10 mx-auto text-indigo-500" />
              <h2 className="text-lg font-semibold">Collections</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Playlist, Saved Photos, Favourite Messages, Saved Links, and Shared Files will be organised here in Phase 4.
              </p>
            </div>
          </div>
        )}
        {user.role === 'user' && activeTab === 'together' && <TogetherView currentUser={user} />}
        {user.role === 'user' && activeTab === 'settings' && (
          <SettingsPrivacyView
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
            themeMode={themeMode}
            onThemeChange={setThemeMode}
            onLogout={handleLogout}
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
            onThemeChange={setThemeMode}
            onOpenSecurity={() => setActiveTab('security')}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Global Floating Notes Widget (for messaging users) */}
      {user.role === 'user' && <FloatingNotesWidget currentUser={user} />}

      {/* Mobile Bottom Navigation */}
      {user.role === 'user' ? (
        <nav className="md:hidden shrink-0 border-t border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-1 py-1.5 flex items-center justify-around">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'home' ? 'text-violet-500' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'chat' ? 'text-violet-500' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('together')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'together' ? 'text-violet-500' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Heart className="h-5 w-5" />
            <span>Together</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              activeTab === 'plans' ? 'text-violet-500' : 'text-zinc-500 dark:text-zinc-400'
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
                ? 'text-violet-500'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span>More</span>
          </button>
        </nav>
      ) : (
        <nav className="md:hidden shrink-0 border-t border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-2 py-1.5 flex items-center justify-around">
          {desktopNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium ${
                  activeTab === item.id ? 'text-violet-500' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Mobile "More" Drawer */}
      {showMobileMore && (
        <div
          onClick={() => setShowMobileMore(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-white dark:bg-[#12111c] border-t border-zinc-200 dark:border-violet-900/50 p-5 space-y-3 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">More Options</span>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('collections');
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-50 dark:bg-[#0b0a12] text-sm font-medium"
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
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-50 dark:bg-[#0b0a12] text-sm font-medium"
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
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-50 dark:bg-[#0b0a12] text-sm font-medium"
            >
              <Settings className="h-5 w-5 text-violet-500" />
              Settings
            </button>

            <button
              type="button"
              onClick={() => {
                toggleQuickTheme();
                setShowMobileMore(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-50 dark:bg-[#0b0a12] text-sm font-medium"
            >
              {themeMode === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-500" />
              )}
              Switch to {themeMode === 'dark' ? 'Light' : 'Dark'} Mode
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
