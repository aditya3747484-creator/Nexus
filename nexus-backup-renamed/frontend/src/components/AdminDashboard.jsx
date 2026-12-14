import { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  UserPlus,
  KeyRound,
  Activity,
  Database,
  Cpu,
  RefreshCw,
  Power,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Laptop,
  Tablet,
  MonitorSmartphone,
  LogIn,
  XCircle,
  LogOut,
  Users,
  Clock,
  Globe,
  Trash2,
  Sparkles,
  HardDrive,
  ShieldCheck
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

function DeviceIcon({ type = '' }) {
  const lower = type.toLowerCase();
  if (lower.includes('mobile') || lower.includes('phone')) {
    return <Smartphone className="h-4 w-4 nx-accent-text" />;
  }
  if (lower.includes('tablet')) {
    return <Tablet className="h-4 w-4 nx-accent-text" />;
  }
  return <Laptop className="h-4 w-4 nx-accent-text" />;
}

function formatDateTime(iso) {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatUptime(seconds = 0) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${seconds % 60}s`;
}

export default function AdminDashboard() {
  const [subTab, setSubTab] = useState('overview'); // 'overview' | 'sessions' | 'accounts' | 'database'
  const [users, setUsers] = useState([]);
  const [system, setSystem] = useState(null);
  const [sessionsData, setSessionsData] = useState({ sessions: [], activeDevicesByUser: [] });
  const [loginData, setLoginData] = useState({
    loginEvents: [],
    summary: { total_24h: 0, success_24h: 0, failed_24h: 0 }
  });
  const [dbData, setDbData] = useState(null);
  const [loginFilter, setLoginFilter] = useState('all'); // 'all' | 'success' | 'failed'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cleaningAction, setCleaningAction] = useState('');
  const [backingUp, setBackingUp] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);
  const [confirmAction, setConfirmAction] = useState('');
  const [newUserForm, setNewUserForm] = useState({ username: '', displayName: '', email: '', password: '' });
  const [recoveryOutput, setRecoveryOutput] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadAll = useCallback(async (filter = loginFilter) => {
    setRefreshing(true);
    try {
      const [uRes, sRes, sessRes, loginRes, dbRes] = await Promise.all([
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/system'),
        apiFetch('/api/admin/sessions'),
        apiFetch(`/api/admin/login-events?status=${encodeURIComponent(filter)}&limit=100`),
        apiFetch('/api/admin/database')
      ]);
      setUsers(uRes.users || []);
      setSystem(sRes);
      setSessionsData({
        sessions: sessRes.sessions || [],
        activeDevicesByUser: sessRes.activeDevicesByUser || []
      });
      setLoginData({
        loginEvents: loginRes.loginEvents || [],
        summary: loginRes.summary || { total_24h: 0, success_24h: 0, failed_24h: 0 }
      });
      setDbData(dbRes);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loginFilter]);

  useEffect(() => {
    loadAll(loginFilter);
  }, [loadAll, loginFilter]);

  const handleRestartServer = async () => {
    if (restarting) return;
    setRestarting(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/restart-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Server restarting... Reconnecting shortly.' });
      setTimeout(() => {
        setRestarting(false);
        loadAll();
      }, 5000);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      setRestarting(false);
    }
  };

  const handleShutdownServer = async () => {
    if (shuttingDown) return;
    if (!window.confirm('Shut down Nexus server? Connected users will switch to Relay/Offline until you click Restart Server.')) {
      return;
    }
    setShuttingDown(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/shutdown-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Nexus server shut down.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setShuttingDown(false);
    }
  };

  const handlePendriveBackup = async () => {
    if (backingUp) return;
    setBackingUp(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/admin/backup-pendrive', {
        method: 'POST',
        timeoutMs: 180000
      });
      const mb = res.sizeBytes ? ` (${(res.sizeBytes / (1024 * 1024)).toFixed(2)} MB)` : '';
      setFeedback({ type: 'success', text: `${res.message || 'Backup complete!'}${mb}` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBackingUp(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(newUserForm)
      });
      setNewUserForm({ username: '', displayName: '', email: '', password: '' });
      setFeedback({ type: 'success', text: 'Messaging account created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleToggleStatus = async (targetUser) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/users/${targetUser.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !targetUser.is_active })
      });
      setFeedback({
        type: 'success',
        text: `@${targetUser.username} ${!targetUser.is_active ? 'enabled' : 'disabled'}.`
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleGenerateRecoveryCode = async (targetUser) => {
    setFeedback({ type: '', text: '' });
    try {
      const data = await apiFetch(`/api/admin/users/${targetUser.id}/recovery-code`, {
        method: 'POST'
      });
      setRecoveryOutput(data);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRevokeSession = async (sid, username) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/sessions/${encodeURIComponent(sid)}`, {
        method: 'DELETE'
      });
      setFeedback({ type: 'success', text: `Session revoked for @${username}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDbCleanup = async (action) => {
    setFeedback({ type: '', text: '' });
    setCleaningAction(action);
    setConfirmAction('');
    try {
      const res = await apiFetch('/api/admin/database/cleanup', {
        method: 'POST',
        body: JSON.stringify({ action })
      });
      setFeedback({ type: 'success', text: res.message || 'Database cleanup completed.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCleaningAction('');
    }
  };

  const activeSessions = sessionsData.sessions.filter((s) => !s.isRevoked);
  const revokedSessions = sessionsData.sessions.filter((s) => s.isRevoked);

  const safeCacheCount = dbData?.cleanable
    ? (dbData.cleanable.expired_or_revoked_sessions || 0) +
      (dbData.cleanable.expired_statuses || 0) +
      (dbData.cleanable.used_or_expired_tokens || 0) +
      (dbData.cleanable.finished_scheduled_messages || 0) +
      (dbData.cleanable.old_read_notifications || 0) +
      (dbData.cleanable.old_login_events || 0)
    : 0;

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'sessions', label: `Sessions & Logins (${activeSessions.length})`, icon: MonitorSmartphone },
    { id: 'accounts', label: `Accounts (${users.length})`, icon: Users },
    { id: 'database', label: 'Database & Cleanup', icon: Database }
  ];

  if (loading && !system) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm nx-text-muted">
        Loading administration panel...
      </div>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-5 pb-24 md:pb-8">
      {/* Header Banner */}
      <section className="rounded-2xl border nx-banner p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl nx-accent-bg flex items-center justify-center shadow-sm shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-tight">Nexus Administration</h1>
            <p className="text-xs nx-banner-sub">
              System health, active devices, login audit, accounts, and safe database maintenance
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShutdownServer}
            disabled={shuttingDown}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Power className="h-3.5 w-3.5" />
            {shuttingDown ? 'Shutting Down...' : 'Shutdown Server'}
          </button>
          <button
            type="button"
            onClick={handleRestartServer}
            disabled={restarting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${restarting ? 'animate-spin' : ''}`} />
            {restarting ? 'Restarting...' : 'Restart Server'}
          </button>
          <button
            type="button"
            onClick={() => loadAll()}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-medium transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {/* Organized Sub-Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap border transition-all ${
                active
                  ? 'nx-accent-bg border-transparent shadow-sm'
                  : 'nx-card-interactive nx-text-muted'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback.text && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* ==================== OVERVIEW TAB ==================== */}
      {subTab === 'overview' && system && (
        <div className="space-y-5">
          {/* Quick KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Active Devices</div>
              <div className="text-xl font-bold">{system.database.counts?.active_sessions ?? 0}</div>
              <div className="text-[11px] nx-accent-text">Across all accounts</div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">24h Logins</div>
              <div className="text-xl font-bold">{system.database.counts?.logins_24h ?? 0}</div>
              <div className="text-[11px] text-rose-400">
                {system.database.counts?.failed_logins_24h ?? 0} failed
              </div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Total Messages</div>
              <div className="text-xl font-bold">{system.database.counts?.total_messages ?? 0}</div>
              <div className="text-[11px] nx-text-muted">Stored in PostgreSQL</div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Database Size</div>
              <div className="text-xl font-bold">{system.database.sizeMb} MB</div>
              <div className="text-[11px] nx-text-muted">Latency: {system.database.latencyMs} ms</div>
            </div>
          </div>

          {/* System Health Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Activity className="h-3.5 w-3.5 text-emerald-500" />
                Application
              </div>
              <div className="text-sm font-semibold">
                {system.application.status.toUpperCase()} ({system.application.nodeVersion})
              </div>
              <div className="text-xs nx-text-muted">
                Uptime: {formatUptime(system.application.uptimeSeconds)} · RSS: {system.application.processMemoryMb} MB
              </div>
            </div>

            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Database className="h-3.5 w-3.5 text-sky-500" />
                PostgreSQL
              </div>
              <div className="text-sm font-semibold">
                {system.database.connected ? `Connected (${system.database.latencyMs} ms)` : 'Disconnected'}
              </div>
              <div className="text-xs nx-text-muted">
                Size: {system.database.sizeMb} MB · Users: {system.database.counts?.messaging_users ?? 0}/2
              </div>
            </div>

            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Cpu className="h-3.5 w-3.5 text-amber-500" />
                Container Host
              </div>
              <div className="text-sm font-semibold">
                RAM: {system.server.memoryUsedPercent}% of {system.server.totalMemoryGb} GB
              </div>
              <div className="text-xs nx-text-muted">
                Load avg: {system.server.loadAvg.join(', ')}
              </div>
            </div>
          </div>

          {/* Active Devices Per Account */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorSmartphone className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">Active Devices per Account</h2>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('sessions')}
                className="text-xs nx-accent-text hover:underline"
              >
                Inspect all sessions →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(system.activeDevicesByUser || []).map((entry) => (
                <div
                  key={entry.user_id}
                  className="rounded-xl border nx-subtle p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{entry.display_name}</div>
                    <div className="text-xs nx-text-muted truncate">
                      @{entry.username} · {entry.role}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold nx-accent-pill shrink-0">
                    {entry.active_devices} {entry.active_devices === 1 ? 'device' : 'devices'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Audit Logs */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 nx-accent-text" />
              <h2 className="text-sm font-semibold">Recent Admin &amp; System Audit Logs</h2>
            </div>
            {(system.auditLogs || []).length === 0 ? (
              <p className="text-xs nx-text-muted">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {system.auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md nx-subtle font-mono text-[10px]">
                        {log.actor_type}
                      </span>
                      <span className="font-medium truncate">{log.action}</span>
                      {log.target_type && (
                        <span className="nx-text-muted">({log.target_type})</span>
                      )}
                    </div>
                    <div className="nx-text-muted text-[11px] flex items-center gap-2">
                      {log.ip_approx && <span>{log.ip_approx}</span>}
                      <span>· {formatDateTime(log.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== SESSIONS & LOGINS TAB ==================== */}
      {subTab === 'sessions' && (
        <div className="space-y-5">
          {/* Active Devices Summary Bar */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorSmartphone className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">
                  Active Devices ({activeSessions.length} total online/valid)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sessionsData.activeDevicesByUser.map((u) => (
                  <span
                    key={u.user_id}
                    className="text-[11px] px-2.5 py-1 rounded-full nx-accent-pill font-medium"
                  >
                    @{u.username}: {u.active_count} active
                  </span>
                ))}
              </div>
            </div>

            {activeSessions.length === 0 ? (
              <p className="text-xs nx-text-muted">No active sessions found.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {activeSessions.map((s) => (
                  <div key={s.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="p-2.5 rounded-xl nx-subtle shrink-0">
                        <DeviceIcon type={s.deviceType} />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span>
                            {s.displayName} <span className="text-xs nx-text-muted">(@{s.username})</span>
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full nx-subtle nx-text-muted uppercase">
                            {s.role}
                          </span>
                          {s.isCurrent && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-medium">
                              Current session
                            </span>
                          )}
                        </div>
                        <div className="text-xs nx-text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            <strong className="text-[var(--nx-text)]">{s.deviceType}</strong> · {s.browserName}
                          </span>
                          <span>OS: <strong className="text-[var(--nx-text)]">{s.osName}</strong></span>
                          <span className="inline-flex items-center gap-1">
                            <Globe className="h-3 w-3" /> {s.ipApprox}
                          </span>
                        </div>
                        <div className="text-[11px] nx-text-muted">
                          Signed in {formatDateTime(s.createdAt)} · Last active {formatDateTime(s.lastActiveAt)} · Expires {formatDateTime(s.expiresAt)}
                        </div>
                        {s.userAgent && (
                          <div className="text-[10px] font-mono nx-text-muted break-all opacity-80 pt-0.5">
                            UA: {s.userAgent}
                          </div>
                        )}
                      </div>
                    </div>

                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id, s.username)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs text-rose-400 hover:bg-rose-500/10 shrink-0 transition-colors"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {revokedSessions.length > 0 && (
              <details className="pt-2">
                <summary className="text-xs nx-text-muted cursor-pointer hover:underline">
                  Show {revokedSessions.length} recently revoked session(s)
                </summary>
                <div className="mt-2 divide-y divide-[var(--nx-border)] opacity-75">
                  {revokedSessions.map((s) => (
                    <div key={s.id} className="py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium">@{s.username}</span> · {s.deviceType} · {s.osName} · {s.browserName} · {s.ipApprox}
                      </div>
                      <span className="text-[11px] nx-text-muted">
                        Last active {formatDateTime(s.lastActiveAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>

          {/* All Login Attempts (Success & Failed) */}
          <section className="rounded-2xl border nx-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <LogIn className="h-4 w-4 nx-accent-text" />
                  <h2 className="text-sm font-semibold">All Login Attempts (Success &amp; Failed)</h2>
                </div>
                <p className="text-[11px] nx-text-muted mt-0.5">
                  Last 24h: {loginData.summary.total_24h} total ·{' '}
                  <span className="text-emerald-400">{loginData.summary.success_24h} succeeded</span> ·{' '}
                  <span className="text-rose-400">{loginData.summary.failed_24h} failed</span>
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'success', label: 'Success' },
                  { id: 'failed', label: 'Failed' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLoginFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      loginFilter === opt.id
                        ? 'nx-accent-bg border-transparent'
                        : 'nx-card-interactive nx-text-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {loginData.loginEvents.length === 0 ? (
              <p className="text-xs nx-text-muted">No login attempts match this filter.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {loginData.loginEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {ev.success ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          <span>@{ev.username_attempted}</span>
                          {ev.matched_display_name ? (
                            <span className="nx-text-muted font-normal">
                              ({ev.matched_display_name} · {ev.matched_role})
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
                              Unknown username
                            </span>
                          )}
                          {ev.success ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                              Signed in
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400">
                              Failed: {ev.failure_reason || 'Denied'}
                            </span>
                          )}
                        </div>
                        <div className="nx-text-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>{ev.device_type || 'Unknown device'}</span>
                          <span>OS: {ev.os_name || 'Unknown OS'}</span>
                          <span>Browser: {ev.browser_name || 'Unknown browser'}</span>
                          <span>IP: {ev.ip_approx || 'Unknown'}</span>
                        </div>
                        {ev.user_agent && (
                          <div className="text-[10px] font-mono nx-text-muted break-all opacity-75">
                            UA: {ev.user_agent}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] nx-text-muted shrink-0">
                      {formatDateTime(ev.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== ACCOUNTS TAB ==================== */}
      {subTab === 'accounts' && (
        <div className="space-y-5">
          <section className="rounded-2xl border nx-card p-5 space-y-4">
            <h2 className="text-sm font-semibold">Registered Accounts (Max 2 Messaging Users)</h2>
            <div className="divide-y divide-[var(--nx-border)]">
              {users.map((u) => (
                <div key={u.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium flex flex-wrap items-center gap-2">
                      <span>{u.display_name}</span>
                      <span className="text-xs nx-text-muted">(@{u.username})</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full nx-accent-pill font-medium">
                        {u.active_device_count ?? 0} active {(u.active_device_count ?? 0) === 1 ? 'device' : 'devices'}
                      </span>
                    </div>
                    <div className="text-xs nx-text-muted">
                      Role: {u.role} · Status: {u.is_active ? 'Active' : 'Disabled'} · Last seen: {formatDateTime(u.last_seen_at)}
                    </div>
                  </div>

                  {u.role === 'user' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerateRecoveryCode(u)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Recovery Code
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        className="px-3 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {recoveryOutput && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1">
                <p className="font-medium">One-time recovery code for @{recoveryOutput.username}:</p>
                <p className="font-mono text-sm font-semibold tracking-wider">{recoveryOutput.recoveryCode}</p>
                <p className="nx-text-muted">{recoveryOutput.note}</p>
              </div>
            )}
          </section>

          {users.filter((u) => u.role === 'user').length < 2 && (
            <section className="rounded-2xl border nx-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">Create Messaging Account</h2>
              </div>
              <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Username"
                  value={newUserForm.username}
                  onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Display name"
                  value={newUserForm.displayName}
                  onChange={(e) => setNewUserForm({ ...newUserForm, displayName: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={10}
                  placeholder="Password (min 10 chars)"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 rounded-xl nx-accent-bg py-2.5 text-sm font-medium hover:opacity-95 transition-opacity"
                >
                  Create Account
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* ==================== DATABASE & CLEANUP TAB ==================== */}
      {subTab === 'database' && dbData && (
        <div className="space-y-5">
          {/* One-Click Pendrive Backup */}
          <div className="rounded-2xl border border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <HardDrive className="h-4 w-4 nx-accent-text" />
                <span>One-Click Pendrive Backup (clickmeuqt)</span>
              </div>
              <p className="text-xs nx-text-muted">
                Saves the entire Nexus project, .env secrets &amp; PostgreSQL database to <span className="font-mono">clickmeuqt/dont touch this/</span>.
              </p>
            </div>
            <button
              type="button"
              disabled={backingUp}
              onClick={handlePendriveBackup}
              className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
            >
              {backingUp ? 'Backing up to pendrive...' : 'Back Up to Pendrive Now'}
            </button>
          </div>
          {/* Safety Guarantee */}
          <div className="rounded-2xl border nx-card p-4 flex items-start gap-3 text-xs">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <p className="nx-text-muted leading-relaxed">
              <strong className="text-[var(--nx-text)]">System-Safe Cleanup:</strong> These actions never delete user accounts, settings, active sessions, memories, journal entries, music tracks, games, or Jellyfin config. Database size:{' '}
              <strong className="text-[var(--nx-text)]">{dbData.databaseSizeMb} MB</strong>.
            </p>
          </div>

          {/* One-Click Safe Cache Cleanup + VACUUM */}
          <section className="rounded-2xl border nx-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">One-Click Safe Cache Cleanup</h2>
              </div>
              <p className="text-xs nx-text-muted">
                Clears {safeCacheCount} unnecessary item(s): expired/revoked sessions, expired 24h statuses, used recovery tokens, sent scheduled entries, read alerts (14d+), and old login events (30d+).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(cleaningAction)}
                onClick={() => handleDbCleanup('safe_cache')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {cleaningAction === 'safe_cache' ? 'Cleaning...' : `Clear Cache (${safeCacheCount})`}
              </button>
              <button
                type="button"
                disabled={Boolean(cleaningAction)}
                onClick={() => handleDbCleanup('vacuum')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-medium disabled:opacity-60"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {cleaningAction === 'vacuum' ? 'Optimizing...' : 'Reclaim Space (VACUUM)'}
              </button>
            </div>
          </section>

          {/* Targeted Cleanup Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                action: 'expired_sessions',
                title: 'Expired & Revoked Sessions',
                desc: 'Removes stale session rows while keeping every active device signed in.',
                count: dbData.cleanable?.expired_or_revoked_sessions ?? 0,
                warn: false
              },
              {
                action: 'expired_statuses',
                title: 'Expired 24h Statuses',
                desc: 'Removes 24-hour stories that have already expired.',
                count: dbData.cleanable?.expired_statuses ?? 0,
                warn: false
              },
              {
                action: 'old_logs',
                title: 'Old Logs & Read Alerts',
                desc: 'Clears login logs (30d+), read alerts (14d+), and audit logs (60d+).',
                count:
                  (dbData.cleanable?.old_login_events || 0) +
                  (dbData.cleanable?.old_read_notifications || 0) +
                  (dbData.cleanable?.old_audit_logs || 0),
                warn: false
              },
              {
                action: 'deleted_messages',
                title: 'Soft-Deleted Chat Messages',
                desc: 'Permanently purges messages already deleted in chat (and their attachments).',
                count: dbData.cleanable?.soft_deleted_messages ?? 0,
                warn: false
              },
              {
                action: 'old_messages_90d',
                title: 'Old Messages (90+ days)',
                desc: 'Clears chat messages older than 90 days to free database space.',
                count: dbData.cleanable?.old_messages_90d ?? 0,
                warn: true
              },
              {
                action: 'old_messages_30d',
                title: 'Old Messages (30+ days)',
                desc: 'Clears chat messages older than 30 days (keeps the last 30 days intact).',
                count: dbData.cleanable?.old_messages_30d ?? 0,
                warn: true
              }
            ].map((item) => {
              const isConfirming = confirmAction === item.action;
              return (
                <div key={item.action} className="rounded-2xl border nx-card p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{item.title}</h3>
                      <span className="text-[11px] px-2 py-0.5 rounded-full nx-accent-pill font-medium">
                        {item.count} rows
                      </span>
                    </div>
                    <p className="text-xs nx-text-muted">{item.desc}</p>
                  </div>

                  {item.warn && !isConfirming ? (
                    <button
                      type="button"
                      disabled={item.count === 0 || Boolean(cleaningAction)}
                      onClick={() => setConfirmAction(item.action)}
                      className="self-start px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                    >
                      Clear {item.count} message(s)...
                    </button>
                  ) : isConfirming ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(cleaningAction)}
                        onClick={() => handleDbCleanup(item.action)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-500"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('')}
                        className="px-3 py-1.5 rounded-xl border nx-card-interactive text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={item.count === 0 || Boolean(cleaningAction)}
                      onClick={() => handleDbCleanup(item.action)}
                      className="self-start px-3 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium disabled:opacity-40"
                    >
                      {cleaningAction === item.action ? 'Cleaning...' : `Clean (${item.count})`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Storage Breakdown */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 nx-accent-text" />
              <h2 className="text-sm font-semibold">Table Storage Breakdown</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] nx-text-muted">
                    <th className="py-2 pr-4 font-medium">Table</th>
                    <th className="py-2 pr-4 font-medium">Rows (est.)</th>
                    <th className="py-2 font-medium text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border)]">
                  {(dbData.tables || []).map((t) => (
                    <tr key={t.name}>
                      <td className="py-2 pr-4 font-mono">{t.name}</td>
                      <td className="py-2 pr-4">{t.rows}</td>
                      <td className="py-2 text-right">
                        {t.sizeKb >= 1024 ? `${(t.sizeKb / 1024).toFixed(2)} MB` : `${t.sizeKb} KB`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
