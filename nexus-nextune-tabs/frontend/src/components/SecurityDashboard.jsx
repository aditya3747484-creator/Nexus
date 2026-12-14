import { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  Smartphone,
  Laptop,
  Tablet,
  Bell,
  Clock,
  CheckCircle2,
  XCircle,
  LogOut,
  Info,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

function DeviceIcon({ type = '' }) {
  const lower = type.toLowerCase();
  if (lower.includes('mobile') || lower.includes('phone')) {
    return <Smartphone className="h-4 w-4 nx-text-muted" />;
  }
  if (lower.includes('tablet')) {
    return <Tablet className="h-4 w-4 nx-text-muted" />;
  }
  return <Laptop className="h-4 w-4 nx-text-muted" />;
}

function formatDateTime(iso) {
  if (!iso) return 'Unknown';
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function SecurityDashboard() {
  const [data, setData] = useState({ sessions: [], loginEvents: [], notifications: [], unreadCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/security/overview');
      setData(res);
      if (res.unreadCount > 0) {
        apiFetch('/api/security/notifications/read', { method: 'POST' }).catch(() => {});
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleRevokeSession = async (sid) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/security/sessions/${encodeURIComponent(sid)}`, {
        method: 'DELETE'
      });
      setNotice('Session revoked.');
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevokeOthers = async () => {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/api/security/sessions/revoke-others', {
        method: 'POST'
      });
      setNotice(`Revoked ${res.revokedCount} other session(s).`);
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm nx-text-muted">
        Loading security dashboard...
      </div>
    );
  }

  const activeSessions = data.sessions.filter((s) => !s.isRevoked);

  return (
    <main className="flex-1 overflow-y-auto max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-500" />
          <h1 className="text-base font-semibold">Security &amp; Sessions</h1>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs nx-card-interactive"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Transparency Notice */}
      <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-4 flex items-start gap-3 text-xs text-zinc-600 dark:text-zinc-300">
        <Info className="h-4 w-4 shrink-0 mt-0.5 nx-text-muted" />
        <p className="leading-relaxed">
          Nexus Chat only records standard browser session metadata (device category, operating system, browser name, approximate IP subnet, and login timestamps). Neither user can inspect files, screenshots, or activity outside this application. Sharing security alerts with your partner is controlled in Account Settings.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Active Sessions */}
      <section className="rounded-2xl border border-[var(--nx-border)] nx-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Active Sessions ({activeSessions.length})</h2>
          {activeSessions.length > 1 && (
            <button
              type="button"
              onClick={handleRevokeOthers}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              Revoke all other sessions
            </button>
          )}
        </div>

        <div className="divide-y divide-[var(--nx-border)]">
          {data.sessions.map((s) => (
            <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl nx-subtle">
                  <DeviceIcon type={s.deviceType} />
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm font-medium flex items-center gap-2">
                    <span>
                      {s.deviceType} · {s.browserName}
                    </span>
                    {s.isCurrent && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-medium">
                        Current session
                      </span>
                    )}
                    {s.isRevoked && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full nx-subtle nx-text-muted">
                        Revoked
                      </span>
                    )}
                  </div>
                  <div className="text-xs nx-text-muted">
                    OS: {s.osName} · Network: {s.ipApprox}
                  </div>
                  <div className="text-[11px] nx-text-muted">
                    Signed in {formatDateTime(s.createdAt)} · Last active {formatDateTime(s.lastActiveAt)}
                  </div>
                </div>
              </div>

              {!s.isCurrent && !s.isRevoked && (
                <button
                  type="button"
                  onClick={() => handleRevokeSession(s.id)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs nx-card-interactive"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Security Notifications */}
      <section className="rounded-2xl border border-[var(--nx-border)] nx-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 nx-text-muted" />
          <h2 className="text-sm font-semibold">Security Notifications</h2>
        </div>

        {data.notifications.length === 0 ? (
          <p className="text-xs nx-text-muted">No security notifications recorded yet.</p>
        ) : (
          <div className="divide-y divide-[var(--nx-border)]">
            {data.notifications.map((n) => (
              <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium flex items-center gap-2">
                    <span>{n.title}</span>
                    {!n.isOwn && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full nx-subtle text-zinc-600 dark:text-zinc-300">
                        Shared by {n.actorName}
                      </span>
                    )}
                  </div>
                  <p className="text-xs nx-text-muted">{n.message}</p>
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0">
                  {formatDateTime(n.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Login Activity */}
      <section className="rounded-2xl border border-[var(--nx-border)] nx-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 nx-text-muted" />
          <h2 className="text-sm font-semibold">Recent Login Activity</h2>
        </div>

        <div className="divide-y divide-[var(--nx-border)]">
          {data.loginEvents.map((ev) => (
            <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                {ev.success ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                )}
                <div>
                  <div className="font-medium">
                    {ev.success ? 'Successful login' : `Failed login (${ev.failure_reason || 'Error'})`}
                  </div>
                  <div className="nx-text-muted">
                    {ev.device_type} · {ev.browser_name} on {ev.os_name} · {ev.ip_approx}
                  </div>
                </div>
              </div>
              <span className="text-[11px] text-zinc-400 shrink-0">
                {formatDateTime(ev.created_at)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
