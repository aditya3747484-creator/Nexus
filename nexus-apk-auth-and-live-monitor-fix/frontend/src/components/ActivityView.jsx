import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Cloud,
  Disc3,
  Eye,
  EyeOff,
  Film,
  Gamepad2,
  Heart,
  Home,
  LayoutGrid,
  MessageSquare,
  Phone,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Tv
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getSocket } from '../utils/socket.js';

const TAB_META = {
  home: { label: 'Home Hub', icon: Home, color: 'text-indigo-400 bg-indigo-500/15' },
  chat: { label: 'Chat', icon: MessageSquare, color: 'text-emerald-400 bg-emerald-500/15' },
  calls: { label: 'Calls (NexCall)', icon: Phone, color: 'text-emerald-400 bg-emerald-500/15' },
  nexai: { label: 'NexAI', icon: Sparkles, color: 'text-cyan-400 bg-cyan-500/15' },
  music: { label: 'NexTune', icon: Disc3, color: 'text-rose-400 bg-rose-500/15' },
  nextube: { label: 'Nextube', icon: Tv, color: 'text-red-400 bg-red-500/15' },
  jellyfin: { label: 'Jellyfin', icon: Film, color: 'text-indigo-400 bg-indigo-500/15' },
  games: { label: 'Couple Games', icon: Gamepad2, color: 'text-pink-400 bg-pink-500/15' },
  together: { label: 'Together', icon: Heart, color: 'text-rose-400 bg-rose-500/15' },
  plans: { label: 'Plans', icon: Calendar, color: 'text-amber-400 bg-amber-500/15' },
  collections: { label: 'Collections', icon: LayoutGrid, color: 'text-sky-400 bg-sky-500/15' },
  nextcloud: { label: 'Nextcloud', icon: Cloud, color: 'text-cyan-400 bg-cyan-500/15' },
  'admin-chat': { label: 'Admin Chat', icon: Shield, color: 'text-violet-400 bg-violet-500/15' },
  settings: { label: 'Settings', icon: Settings, color: 'text-zinc-400 bg-zinc-500/15' },
  security: { label: 'Security', icon: Shield, color: 'text-emerald-400 bg-emerald-500/15' },
  activity: { label: 'Activity', icon: Eye, color: 'text-cyan-400 bg-cyan-500/15' },
  disguised: { label: 'In Disguised Mode', icon: EyeOff, color: 'text-amber-400 bg-amber-500/15' }
};

function getTabInfo(tab, disguised) {
  if (disguised || tab === 'disguised') return TAB_META.disguised;
  return TAB_META[tab] || { label: tab || 'Home Hub', icon: Eye, color: 'text-sky-400 bg-sky-500/15' };
}

export default function ActivityView({ onBack }) {
  const [partner, setPartner] = useState(null);
  const [live, setLive] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadActivity = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await apiFetch('/api/activity/partner');
      setPartner(res.partner || null);
      setLive(res.live || null);
      setHistory(res.history || []);
      setError('');
    } catch (err) {
      if (!silent) setError(err.message || 'Unable to load partner activity.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActivity({ silent: false });
    const pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadActivity({ silent: true });
      }
    }, 4000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadActivity({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);

    const socket = getSocket();
    const onUpdate = (entry) => {
      if (!entry) return;
      setLive(entry);
      setPartner((prev) => (prev && prev.id === entry.userId ? { ...prev, isOnline: true } : prev));
      setHistory((prev) => {
        const top = prev[0];
        if (
          top &&
          top.tab === entry.tab &&
          (top.detail || '') === (entry.detail || '') &&
          Boolean(top.disguised) === Boolean(entry.disguised)
        ) {
          return prev;
        }
        const next = [
          {
            id: `live-${Date.now()}`,
            tab: entry.tab,
            detail: entry.detail,
            disguised: entry.disguised,
            created_at: entry.updatedAt || new Date().toISOString()
          },
          ...prev
        ];
        return next.slice(0, 35);
      });
    };
    const onPresence = ({ userId, isOnline, lastSeenAt }) => {
      setPartner((prev) => {
        if (!prev || prev.id !== userId) return prev;
        return { ...prev, isOnline, lastSeenAt: lastSeenAt || prev.lastSeenAt };
      });
    };
    socket.on('activity:update', onUpdate);
    socket.on('presence:update', onPresence);
    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
      socket.off('activity:update', onUpdate);
      socket.off('presence:update', onPresence);
    };
  }, [loadActivity]);

  const liveInfo = getTabInfo(live?.tab, live?.disguised);
  const LiveIcon = liveInfo.icon;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden nx-bg">
      <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5 pb-24 md:pb-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl border border-[var(--nx-border)] nx-card hover:border-[var(--nx-accent)]"
                aria-label="Back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2">
                <Eye className="h-5 w-5 nx-accent-text" />
                Live Activity
              </h1>
              <p className="text-xs nx-text-muted">See where your partner is in Nexus right now</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadActivity({ silent: false })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] nx-card text-xs font-semibold hover:border-[var(--nx-accent)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error ? (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-300">
            {error}
          </div>
        ) : !partner ? (
          <div className="rounded-2xl border nx-card p-6 text-center text-xs nx-text-muted">
            No paired partner linked yet.
          </div>
        ) : (
          <>
            {/* Live Now Card */}
            <section className="rounded-2xl sm:rounded-3xl border nx-banner p-4 sm:p-6 space-y-4 shadow-md">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-12 rounded-2xl nx-accent-bg flex items-center justify-center font-bold text-base shrink-0 overflow-hidden">
                    {partner.avatarUrl ? (
                      <img src={partner.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      (partner.displayName || partner.username || '?').slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold truncate">{partner.displayName || partner.username}</h2>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          partner.isOnline
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-zinc-500/20 text-zinc-400'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${partner.isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-400'}`} />
                        {partner.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-xs nx-banner-sub mt-0.5">
                      {live?.updatedAt
                        ? `Last activity: ${new Date(live.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : 'No activity recorded yet'}
                    </p>
                  </div>
                </div>
              </div>

              <div
                className={`rounded-2xl border p-4 flex items-center gap-3.5 ${
                  live?.disguised
                    ? 'border-amber-500/40 bg-amber-500/15'
                    : 'border-white/15 bg-black/20'
                }`}
              >
                <span className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${liveInfo.color}`}>
                  <LiveIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider font-semibold opacity-75">
                    {live?.disguised ? 'Stealth Status' : 'Currently In'}
                  </div>
                  <div className="text-base font-bold">
                    {live?.disguised ? 'In Disguised Mode' : liveInfo.label}
                  </div>
                  {live?.detail && !live?.disguised && (
                    <div className="text-xs opacity-85 truncate mt-0.5">{live.detail}</div>
                  )}
                </div>
              </div>
            </section>

            {/* Recent Timeline */}
            <section className="rounded-2xl sm:rounded-3xl border nx-card p-4 sm:p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">
                Recent Activity Timeline
              </h3>
              {history.length === 0 ? (
                <p className="text-xs nx-text-muted py-4 text-center">No recent activity yet.</p>
              ) : (
                <div className="divide-y divide-[var(--nx-border)]">
                  {history.map((item) => {
                    const info = getTabInfo(item.tab, item.disguised);
                    const Icon = info.icon;
                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${info.color}`}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {item.disguised ? 'In Disguised Mode' : info.label}
                            </div>
                            {item.detail && !item.disguised && (
                              <div className="text-[11px] nx-text-muted truncate">{item.detail}</div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] nx-text-muted shrink-0">
                          {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
