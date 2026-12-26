import { useState, useMemo } from 'react';
import {
  X,
  Search,
  Home,
  MessageSquare,
  Phone,
  Sparkles,
  Activity,
  Film,
  Disc3,
  Tv,
  Gamepad2,
  Heart,
  Calendar,
  Images,
  Cloud,
  Layers,
  Shield,
  ShieldCheck,
  Settings,
  LogOut,
  Compass
} from 'lucide-react';
import { loadStudioPrefs, saveStudioPrefs } from '../utils/uiExperience.js';

export default function StudioLauncherDrawer({
  user,
  activeTab,
  unreadChatCount = 0,
  onSelectTab,
  onClose,
  onLogout
}) {
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    if (user?.role === 'admin') {
      return [
        {
          title: 'Admin Console',
          items: [
            { id: 'admin', label: 'Admin', icon: Shield, tint: 'from-violet-500/25 to-indigo-500/10 text-violet-400' },
            { id: 'admin-chat', label: 'Support', icon: MessageSquare, tint: 'from-sky-500/25 to-blue-500/10 text-sky-400' },
            { id: 'nexeco', label: 'NexEco', icon: Layers, tint: 'from-emerald-500/25 to-teal-500/10 text-emerald-400' },
            { id: 'security', label: 'Security', icon: ShieldCheck, tint: 'from-amber-500/25 to-orange-500/10 text-amber-400' },
            { id: 'settings', label: 'Settings', icon: Settings, tint: 'from-slate-500/25 to-zinc-500/10 text-slate-300' }
          ]
        }
      ];
    }

    return [
      {
        title: 'Connect',
        items: [
          { id: 'home', label: 'Home', icon: Home, tint: 'from-indigo-500/25 to-blue-500/10 text-indigo-400' },
          {
            id: 'chat',
            label: 'Chat',
            icon: MessageSquare,
            tint: 'from-sky-500/25 to-cyan-500/10 text-sky-400',
            badge: unreadChatCount > 0 ? (unreadChatCount > 9 ? '9+' : String(unreadChatCount)) : null
          },
          { id: 'calls', label: 'Calls', icon: Phone, tint: 'from-emerald-500/25 to-green-500/10 text-emerald-400' },
          { id: 'nexai', label: 'NexAI', icon: Sparkles, tint: 'from-violet-500/25 to-purple-500/10 text-violet-400' },
          { id: 'activity', label: 'Activity', icon: Activity, tint: 'from-amber-500/25 to-yellow-500/10 text-amber-400' }
        ]
      },
      {
        title: 'Watch & Listen',
        items: [
          { id: 'reels', label: 'Reels', icon: Film, tint: 'from-pink-500/25 to-rose-500/10 text-pink-400' },
          { id: 'music', label: 'NexTune', icon: Disc3, tint: 'from-fuchsia-500/25 to-violet-500/10 text-fuchsia-400' },
          { id: 'nextube', label: 'Nextube', icon: Tv, tint: 'from-rose-500/25 to-red-500/10 text-rose-400' },
          { id: 'jellyfin', label: 'Jellyfin', icon: Compass, tint: 'from-blue-500/25 to-indigo-500/10 text-blue-400' },
          { id: 'games', label: 'Games', icon: Gamepad2, tint: 'from-purple-500/25 to-indigo-500/10 text-purple-400' }
        ]
      },
      {
        title: 'Memories & Drive',
        items: [
          { id: 'together', label: 'Together', icon: Heart, tint: 'from-red-500/25 to-pink-500/10 text-red-400' },
          { id: 'journey', label: 'Journey', icon: Calendar, tint: 'from-amber-500/25 to-orange-500/10 text-amber-400' },
          { id: 'gallery', label: 'Gallery', icon: Images, tint: 'from-emerald-500/25 to-teal-500/10 text-emerald-400' },
          { id: 'cloud-files', label: 'Cloud Files', icon: Cloud, tint: 'from-cyan-500/25 to-sky-500/10 text-cyan-400' }
        ]
      },
      {
        title: 'System',
        items: [
          ...(user?.nexecoAllowed ? [{ id: 'nexeco', label: 'NexEco', icon: Layers, tint: 'from-teal-500/25 to-emerald-500/10 text-teal-400' }] : []),
          { id: 'admin-chat', label: 'Support', icon: Shield, tint: 'from-indigo-500/25 to-sky-500/10 text-indigo-400' },
          { id: 'security', label: 'Security', icon: ShieldCheck, tint: 'from-amber-500/25 to-orange-500/10 text-amber-400' },
          { id: 'settings', label: 'Settings', icon: Settings, tint: 'from-slate-500/25 to-zinc-500/10 text-slate-300' }
        ]
      }
    ];
  }, [user, unreadChatCount]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, items: g.items.filter((it) => it.label.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const switchToClassic = () => {
    const prefs = loadStudioPrefs();
    saveStudioPrefs({ ...prefs, experience: 'classic' });
  };

  return (
    <div
      onClick={onClose}
      className="md:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[88vh] rounded-t-3xl border-t border-[var(--nx-border)] nx-surface flex flex-col overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {/* Drag handle + header */}
        <div className="pt-2.5 pb-3 px-4 space-y-3 border-b border-[var(--nx-border)] shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--nx-border-strong)] mx-auto" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl nx-accent-bg flex items-center justify-center text-xs font-bold shrink-0">
                {(user?.displayName || user?.username || 'N').slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate leading-tight">
                  {user?.displayName || user?.username}
                </div>
                <div className="text-[11px] nx-text-muted truncate">Nexus Studio Launcher</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close launcher"
              className="h-9 w-9 rounded-full border border-[var(--nx-border)] flex items-center justify-center nx-text-muted hover:text-[var(--nx-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="h-4 w-4 nx-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to any app..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-subtle)] text-xs outline-none"
            />
          </div>
        </div>

        {/* Categorized 3-column App Tile Grid */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {filteredGroups.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-widest nx-text-muted px-0.5">
                {group.title}
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        onClose();
                      }}
                      className={`relative rounded-2xl border p-3 flex flex-col items-center justify-center gap-2 transition-all active:scale-95 ${
                        active
                          ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                          : 'border-[var(--nx-border)] nx-card'
                      }`}
                    >
                      {item.badge && (
                        <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                          {item.badge}
                        </span>
                      )}
                      <span className={`h-10 w-10 rounded-xl bg-gradient-to-br ${item.tint} flex items-center justify-center`}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-[11px] font-semibold truncate w-full text-center">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer: Quick switch to Classic + Logout */}
        <div className="px-4 pt-3 border-t border-[var(--nx-border)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={switchToClassic}
            className="px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted hover:text-[var(--nx-text)]"
          >
            Switch to Classic UI
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout?.();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-semibold"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </div>
    </div>
  );
}
