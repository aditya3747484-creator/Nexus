import { useState } from 'react';
import {
  UserCog,
  ShieldCheck,
  Laptop,
  Bell,
  Palette,
  ArrowLeft,
  ChevronRight,
  Sun,
  Moon,
  Monitor
} from 'lucide-react';
import AccountSettings from './AccountSettings.jsx';
import SecurityDashboard from './SecurityDashboard.jsx';

export default function SettingsPrivacyView({
  user,
  onUserUpdated,
  themeMode,
  onThemeChange,
  onLogout
}) {
  const [activeSection, setActiveSection] = useState(null); // null | 'account' | 'privacy' | 'sessions' | 'notifications' | 'appearance'
  const [soundChime, setSoundChime] = useState(() => localStorage.getItem('nexus_sound_chime') !== 'false');

  const cards = [
    {
      id: 'account',
      title: 'Account',
      desc: 'Profile name, avatar, password & sign out',
      icon: UserCog
    },
    {
      id: 'privacy',
      title: 'Privacy',
      desc: 'Read receipts, online status & security',
      icon: ShieldCheck
    },
    {
      id: 'sessions',
      title: 'Active Sessions',
      desc: 'Manage logged-in devices & sessions',
      icon: Laptop
    },
    {
      id: 'notifications',
      title: 'Notifications',
      desc: 'Message chimes and alert preferences',
      icon: Bell
    },
    {
      id: 'appearance',
      title: 'Appearance',
      desc: 'Light, dark or system theme',
      icon: Palette
    }
  ];

  const activeMeta = cards.find((c) => c.id === activeSection);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Personalise Nexus, privacy, and your account
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setActiveSection(card.id)}
                    className="group text-left rounded-3xl border border-zinc-200/90 dark:border-violet-900/40 bg-white dark:bg-[#12101e] hover:border-violet-500/60 hover:bg-violet-50/40 dark:hover:bg-[#18142b] p-5 sm:p-6 shadow-xs hover:shadow-lg hover:shadow-violet-950/20 transition-all flex flex-col justify-between gap-5 min-h-[168px]"
                  >
                    <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-500/15 border border-violet-500/25 text-violet-600 dark:text-violet-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Icon className="h-7 w-7" />
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{card.title}</h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0 group-hover:bg-violet-600 group-hover:text-white transition-colors">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-4 py-3">
            <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:text-violet-500 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs text-zinc-400 hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          {activeSection === 'account' && (
            <AccountSettings
              user={user}
              onUserUpdated={onUserUpdated}
              themeMode={themeMode}
              onThemeChange={onThemeChange}
              onOpenSecurity={() => setActiveSection('privacy')}
              onLogout={onLogout}
            />
          )}

          {(activeSection === 'privacy' || activeSection === 'sessions') && <SecurityDashboard />}

          {activeSection === 'notifications' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-2xl mx-auto rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-6 space-y-4">
                <h2 className="text-base font-semibold">Notification Preferences</h2>
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <p className="text-sm font-medium">Message Sound Chime</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Play a soft chime when your partner sends a message
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundChime;
                      setSoundChime(next);
                      localStorage.setItem('nexus_sound_chime', String(next));
                    }}
                    className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      soundChime
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {soundChime ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'appearance' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-2xl mx-auto rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-6 space-y-4">
                <h2 className="text-base font-semibold">Theme Mode</h2>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor }
                  ].map((t) => {
                    const TIcon = t.icon;
                    const selected = themeMode === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onThemeChange(t.id)}
                        className={`flex flex-col items-center gap-2 p-4 rounded-2xl border text-xs font-medium transition-all ${
                          selected
                            ? 'border-violet-500 bg-violet-500/15 text-violet-500'
                            : 'border-zinc-200 dark:border-zinc-800 hover:border-violet-500/40'
                        }`}
                      >
                        <TIcon className="h-5 w-5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
