import { useEffect, useState, useCallback } from 'react';
import {
  Infinity as InfinityIcon,
  Home,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  MessageSquare,
  Settings,
  Shield,
  Image,
  BookOpen
} from 'lucide-react';
import { apiFetch, setCsrfToken } from './api/client.js';
import LoginPage from './components/LoginPage.jsx';
import HomeDashboard from './components/HomeDashboard.jsx';
import ChatView from './components/ChatView.jsx';
import MemoriesView from './components/MemoriesView.jsx';
import JournalView from './components/JournalView.jsx';
import SecurityDashboard from './components/SecurityDashboard.jsx';
import AccountSettings from './components/AccountSettings.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

export default function App() {
  const [themeMode, setThemeMode] = useState('dark'); // 'light' | 'dark' | 'system'
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'chat' | 'security' | 'settings' | 'admin'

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

  const navItems =
    user.role === 'user'
      ? [
          { id: 'home', label: 'Home', icon: Home },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
          { id: 'memories', label: 'Memories', icon: Image },
          { id: 'journal', label: 'Journal', icon: BookOpen },
          { id: 'security', label: 'Security', icon: ShieldCheck },
          { id: 'settings', label: 'Settings', icon: Settings }
        ]
      : [
          { id: 'admin', label: 'Admin', icon: Shield },
          { id: 'security', label: 'Security', icon: ShieldCheck },
          { id: 'settings', label: 'Settings', icon: Settings }
        ];

  return (
    <div className="h-[100dvh] flex flex-col md:flex-row overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-56 shrink-0 flex-col justify-between border-r border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-1">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-violet-600/20">
              <InfinityIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight">Nexus</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Together, always
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                    active
                      ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-violet-950/40'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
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

      {/* Mobile Top Header */}
      <header className="md:hidden shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-8 w-8 shrink-0 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center">
            <InfinityIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight">Nexus</div>
            <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
              @{user.username}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleQuickTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
          >
            {themeMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {user.role === 'user' && activeTab === 'home' && (
          <HomeDashboard currentUser={user} onNavigate={setActiveTab} />
        )}
        {user.role === 'user' && activeTab === 'chat' && <ChatView currentUser={user} />}
        {user.role === 'user' && activeTab === 'memories' && <MemoriesView currentUser={user} />}
        {user.role === 'user' && activeTab === 'journal' && <JournalView currentUser={user} />}
        {user.role === 'admin' && activeTab === 'admin' && <AdminDashboard />}
        {activeTab === 'security' && <SecurityDashboard />}
        {activeTab === 'settings' && (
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

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden shrink-0 border-t border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-2 py-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium transition-colors ${
                active
                  ? 'text-violet-600 dark:text-violet-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
