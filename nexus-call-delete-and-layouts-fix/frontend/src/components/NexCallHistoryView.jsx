import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Phone,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  RefreshCw,
  Clock,
  Cloud,
  CheckCircle2,
  Shield,
  Trash2
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { nexcallManager } from '../utils/nexcallManager.js';

function formatCallDuration(sec = 0) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return 'No answer';
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${rem}s`;
}

function formatTimeShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateGroup(iso) {
  if (!iso) return 'Earlier';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function NexCallHistoryView({ currentUser }) {
  const [calls, setCalls] = useState(() => nexcallManager.getCachedCallHistory());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'missed' | 'video' | 'audio'
  const [confirmClear, setConfirmClear] = useState(false);
  const [partner, setPartner] = useState(() => {
    try {
      const raw = localStorage.getItem('nexus_cached_partner');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const loadHistory = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const list = await nexcallManager.fetchCallHistory();
      setCalls(list);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHistory(false);
    apiFetch('/api/messages/partner', { timeoutMs: 4000 })
      .then((res) => {
        if (res?.partner) {
          setPartner(res.partner);
          try {
            localStorage.setItem('nexus_cached_partner', JSON.stringify(res.partner));
          } catch {}
        }
      })
      .catch(() => {});

    const onUpdated = () => loadHistory(false);
    const onSignal = (ev) => {
      if (ev?.detail?.type === 'call:ended') loadHistory(false);
    };
    window.addEventListener('nexus:call-history-updated', onUpdated);
    window.addEventListener('nexus:call-signal', onSignal);
    return () => {
      window.removeEventListener('nexus:call-history-updated', onUpdated);
      window.removeEventListener('nexus:call-signal', onSignal);
    };
  }, [loadHistory]);

  const filteredCalls = useMemo(() => {
    return calls.filter((c) => {
      if (filter === 'missed') {
        return c.status === 'missed' || c.status === 'declined' || c.status === 'failed' || (c.status === 'completed' && c.durationSec === 0);
      }
      if (filter === 'video') return c.callType === 'video';
      if (filter === 'audio') return c.callType !== 'video';
      return true;
    });
  }, [calls, filter]);

  const groupedCalls = useMemo(() => {
    const groups = [];
    const map = new Map();
    for (const c of filteredCalls) {
      const label = formatDateGroup(c.startedAt);
      if (!map.has(label)) {
        const arr = [];
        map.set(label, arr);
        groups.push({ label, items: arr });
      }
      map.get(label).push(c);
    }
    return groups;
  }, [filteredCalls]);

  const startQuickCall = (callType) => {
    if (!partner?.id) return;
    nexcallManager.startCall({ partner, callType, conversationId: 'direct' });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto nx-bg px-4 sm:px-6 py-5 pb-24 md:pb-8">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Phone className="h-5 w-5 text-emerald-500" />
              NexCall Logs
            </h1>
            <p className="text-xs nx-text-muted flex items-center gap-1.5 mt-0.5">
              <Shield className="h-3 w-3 text-emerald-500" />
              Encrypted voice &amp; video call history across Relay and Fedora
            </p>
          </div>

          <div className="flex items-center gap-2">
            {partner?.id && (
              <>
                <button
                  type="button"
                  onClick={() => startQuickCall('audio')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 text-xs font-semibold transition-colors"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() => startQuickCall('video')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 text-xs font-semibold transition-colors"
                >
                  <Video className="h-3.5 w-3.5" />
                  Video
                </button>
              </>
            )}
            {calls.length > 0 && (
              confirmClear ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmClear(false);
                      setCalls([]);
                      await nexcallManager.clearCallHistory();
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 rounded-xl border nx-card-interactive text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  title="Clear all call logs"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => loadHistory(true)}
              disabled={refreshing}
              title="Refresh call logs"
              className="p-2 rounded-xl border nx-card-interactive text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'all', label: `All (${calls.length})` },
            { id: 'missed', label: 'Missed / Declined' },
            { id: 'video', label: 'Video' },
            { id: 'audio', label: 'Voice' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                filter === tab.id
                  ? 'nx-accent-bg shadow-xs'
                  : 'border border-[var(--nx-border)] nx-subtle nx-text-muted hover:text-[var(--nx-text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Call List */}
        {loading && calls.length === 0 ? (
          <div className="text-center py-16 text-xs nx-text-muted">Loading call logs...</div>
        ) : groupedCalls.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--nx-border)] nx-card p-10 text-center space-y-3">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
              <Phone className="h-6 w-6" />
            </div>
            <div className="text-sm font-semibold">No calls recorded yet</div>
            <p className="text-xs nx-text-muted max-w-sm mx-auto">
              Start an encrypted NexCall voice or video call from here or inside Chat. All calls sync automatically between Relay and Fedora.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedCalls.map((group) => (
              <div key={group.label} className="space-y-2">
                <div className="px-1 text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                  {group.label}
                </div>
                <div className="rounded-3xl border nx-card divide-y divide-[var(--nx-border)] overflow-hidden shadow-xs">
                  {group.items.map((c) => {
                    const isOutgoing = String(c.callerId) === String(currentUser?.id);
                    const isMissed = c.status === 'missed' || c.status === 'declined' || c.status === 'failed' || (c.durationSec === 0 && !isOutgoing);
                    const isVideo = c.callType === 'video';
                    const peerName = partner?.displayName || (isOutgoing ? c.calleeName : c.callerName) || 'Partner';

                    const DirIcon = isMissed ? PhoneMissed : isOutgoing ? PhoneOutgoing : PhoneIncoming;
                    const dirColor = isMissed
                      ? 'text-rose-500 bg-rose-500/10'
                      : isOutgoing
                        ? 'text-sky-500 bg-sky-500/10'
                        : 'text-emerald-500 bg-emerald-500/10';

                    const statusLabel =
                      c.status === 'declined'
                        ? 'Declined'
                        : c.status === 'missed'
                          ? 'Missed'
                          : c.status === 'failed'
                            ? 'Failed'
                            : isOutgoing
                              ? `Outgoing ${isVideo ? 'Video' : 'Voice'}`
                              : `Incoming ${isVideo ? 'Video' : 'Voice'}`;

                    return (
                      <div
                        key={c.callId}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${dirColor}`}>
                            <DirIcon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`text-sm font-semibold truncate ${isMissed ? 'text-rose-500' : ''}`}>
                                {peerName}
                              </span>
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium nx-subtle nx-text-muted">
                                {isVideo ? <Video className="h-2.5 w-2.5" /> : <Phone className="h-2.5 w-2.5" />}
                                {isVideo ? 'Video' : 'Voice'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] nx-text-muted mt-0.5">
                              <span>{statusLabel}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatCallDuration(c.durationSec)}
                              </span>
                              <span>·</span>
                              <span>{formatTimeShort(c.startedAt)}</span>
                              <span className="inline-flex items-center gap-0.5 text-[10px]">
                                {c.syncStatus === 'synchronised' ? (
                                  <CheckCircle2 className="h-3 w-3 text-emerald-500" title="Synced to Fedora" />
                                ) : (
                                  <Cloud className="h-3 w-3 text-sky-400" title="Stored on Relay" />
                                )}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {partner?.id && (
                            <>
                            <button
                              type="button"
                              onClick={() => startQuickCall('audio')}
                              title="Call back (Voice)"
                              className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 transition-colors"
                            >
                              <Phone className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startQuickCall('video')}
                              title="Call back (Video)"
                              className="p-2 rounded-xl hover:bg-sky-500/15 text-sky-600 dark:text-sky-400 transition-colors"
                            >
                              <Video className="h-4 w-4" />
                            </button>
                            </>
                          )}
                            <button
                              type="button"
                              onClick={async () => {
                                setCalls((prev) => prev.filter((x) => x.callId !== c.callId));
                                await nexcallManager.deleteCallLog(c.callId);
                              }}
                              title="Delete call log"
                              className="p-2 rounded-xl hover:bg-rose-500/15 text-zinc-400 hover:text-rose-500 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
