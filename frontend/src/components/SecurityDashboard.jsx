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
  RefreshCw,
  KeyRound,
  Copy,
  Lock,
  AlertTriangle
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
  const [twoFa, setTwoFa] = useState({ enabled: false, enabledAt: null, recoveryCodesLeft: 0, hardening: null });
  const [twoFaSetup, setTwoFaSetup] = useState(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [disablePass, setDisablePass] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaMsg, setTwoFaMsg] = useState({ type: '', text: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [backupStatus, setBackupStatus] = useState(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/security/overview');
      setData(res);
      apiFetch('/api/security/2fa/status').then((s) => { if (s) setTwoFa(s); }).catch(() => {});
      apiFetch('/api/security/backup-status').then((b) => { if (b) setBackupStatus(b); }).catch(() => setBackupStatus(null));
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

  const start2FASetup = async () => {
    setTwoFaBusy(true);
    setTwoFaMsg({ type: '', text: '' });
    setRecoveryCodes(null);
    try {
      const res = await apiFetch('/api/security/2fa/setup', { method: 'POST' });
      setTwoFaSetup(res);
      setTwoFaCode('');
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Could not start 2FA setup.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirm2FASetup = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setTwoFaMsg({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/security/2fa/verify-enable', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCode.trim() })
      });
      setTwoFaSetup(null);
      setTwoFaCode('');
      setRecoveryCodes(res.recoveryCodes || []);
      setTwoFa((prev) => ({ ...prev, enabled: true, enabledAt: new Date().toISOString(), recoveryCodesLeft: (res.recoveryCodes || []).length }));
      setTwoFaMsg({ type: 'ok', text: 'Two-factor authentication is now ON! Save your recovery codes somewhere safe.' });
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Invalid code.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const submitDisable2FA = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setTwoFaMsg({ type: '', text: '' });
    try {
      await apiFetch('/api/security/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePass, code: disableCode.trim() })
      });
      setShowDisableForm(false);
      setDisablePass('');
      setDisableCode('');
      setRecoveryCodes(null);
      setTwoFa((prev) => ({ ...prev, enabled: false, enabledAt: null, recoveryCodesLeft: 0 }));
      setTwoFaMsg({ type: 'ok', text: 'Two-factor authentication turned off.' });
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Could not disable 2FA.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const copyText = (text, label) => {
    try {
      navigator.clipboard?.writeText(text);
      setTwoFaMsg({ type: 'ok', text: `${label} copied!` });
    } catch {}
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

      {/* Two-Factor Authentication & Live Hardening Status */}
      <section className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold">Two-Factor Authentication (2FA)</h2>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${twoFa.enabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-500/15 nx-text-muted'}`}>
              {twoFa.enabled ? 'ON' : 'OFF'}
            </span>
          </div>
          {!twoFa.enabled && !twoFaSetup && (
            <button
              type="button"
              disabled={twoFaBusy}
              onClick={start2FASetup}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
            >
              {twoFaBusy ? 'Preparing...' : 'Enable 2FA'}
            </button>
          )}
          {twoFa.enabled && !showDisableForm && (
            <button
              type="button"
              onClick={() => { setShowDisableForm(true); setTwoFaMsg({ type: '', text: '' }); }}
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-medium"
            >
              Turn Off 2FA
            </button>
          )}
        </div>

        <p className="text-xs nx-text-muted">
          Protect your account with a 6-digit code from Google Authenticator, Authy, Bitwarden, or 1Password. Existing accounts stay untouched until you turn it on.
        </p>

        {twoFa.enabled && (
          <div className="text-xs text-emerald-600 dark:text-emerald-400">
            Active{twoFa.enabledAt ? ` since ${formatDateTime(twoFa.enabledAt)}` : ''} · Recovery codes left: <strong>{twoFa.recoveryCodesLeft}</strong>
          </div>
        )}

        {twoFaMsg.text && (
          <div className={`rounded-xl px-3 py-2 text-xs ${twoFaMsg.type === 'error' ? 'bg-rose-500/10 text-rose-500 border border-rose-500/30' : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'}`}>
            {twoFaMsg.text}
          </div>
        )}

        {twoFaSetup && (
          <form onSubmit={confirm2FASetup} className="rounded-xl border border-[var(--nx-border)] nx-subtle p-3.5 space-y-3">
            <div className="text-xs font-medium">Step 1: Add this key to your authenticator app</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="px-2.5 py-1.5 rounded-lg bg-black/20 font-mono text-xs break-all select-all">
                {twoFaSetup.secret}
              </code>
              <button
                type="button"
                onClick={() => copyText(twoFaSetup.secret, 'Secret key')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs nx-card-interactive"
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
              <a
                href={twoFaSetup.otpauthUri}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
              >
                Open in Authenticator App
              </a>
            </div>
            <div className="text-xs font-medium">Step 2: Enter the 6-digit code shown in the app</div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="123456"
                value={twoFaCode}
                onChange={(e) => setTwoFaCode(e.target.value)}
                className="w-36 px-3 py-1.5 rounded-lg border border-[var(--nx-border)] bg-transparent font-mono text-sm tracking-widest outline-none"
              />
              <button
                type="submit"
                disabled={twoFaBusy}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
              >
                {twoFaBusy ? 'Verifying...' : 'Verify & Enable'}
              </button>
              <button
                type="button"
                onClick={() => { setTwoFaSetup(null); setTwoFaCode(''); }}
                className="px-3 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {recoveryCodes && recoveryCodes.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Save These 8 One-Time Recovery Codes (Shown Once)
              </div>
              <button
                type="button"
                onClick={() => copyText(recoveryCodes.join('\n'), 'Recovery codes')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-500/40 text-xs"
              >
                <Copy className="h-3 w-3" /> Copy All
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
              {recoveryCodes.map((c) => (
                <div key={c} className="px-2 py-1 rounded bg-black/20 text-center select-all">{c}</div>
              ))}
            </div>
          </div>
        )}

        {showDisableForm && (
          <form onSubmit={submitDisable2FA} className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3.5 space-y-2.5">
            <div className="text-xs font-medium text-rose-500">Confirm password and 2FA code to turn off 2FA</div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                required
                placeholder="Current password"
                value={disablePass}
                onChange={(e) => setDisablePass(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--nx-border)] bg-transparent text-xs outline-none"
              />
              <input
                type="text"
                required
                placeholder="6-digit or recovery code"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--nx-border)] bg-transparent font-mono text-xs outline-none"
              />
              <button
                type="submit"
                disabled={twoFaBusy}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium disabled:opacity-50"
              >
                {twoFaBusy ? 'Turning off...' : 'Confirm Off'}
              </button>
              <button
                type="button"
                onClick={() => setShowDisableForm(false)}
                className="px-3 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {twoFa.hardening && (
          <div className="pt-2 border-t border-[var(--nx-border)] flex flex-wrap gap-2 text-[11px]">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${twoFa.hardening.dedicatedSyncSecret ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
              {twoFa.hardening.dedicatedSyncSecret ? <Lock className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              Sync Secret: {twoFa.hardening.dedicatedSyncSecret ? 'Dedicated' : 'Fallback (set FEDORA_SYNC_SECRET)'}
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${twoFa.hardening.dbTlsEnabled || twoFa.hardening.dbIsLocal ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
              <Lock className="h-3 w-3" />
              DB TLS: {twoFa.hardening.dbTlsEnabled ? (twoFa.hardening.dbTlsVerified ? 'Verified TLS' : 'TLS (unverified)') : twoFa.hardening.dbIsLocal ? 'Local Podman' : 'Off'}
            </span>
          </div>
        )}
      </section>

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

      {backupStatus && (
        <section className="nx-card border border-[var(--nx-border)] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className={`h-4 w-4 ${backupStatus.ok ? 'text-emerald-500' : 'text-amber-500'}`} />
              <h2 className="text-sm font-semibold">Latest Backup Verification</h2>
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={async () => {
                setBackupBusy(true);
                try {
                  const b = await apiFetch('/api/security/backup-status');
                  setBackupStatus(b);
                } catch {
                  // ignore
                } finally {
                  setBackupBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--nx-border)] text-xs font-medium nx-card-interactive disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${backupBusy ? 'animate-spin' : ''}`} />
              <span>{backupBusy ? 'Checking...' : 'Check Now'}</span>
            </button>
          </div>
          {backupStatus.found ? (
            <div className={`rounded-xl border px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              backupStatus.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}>
              <div className="flex items-center gap-2">
                {backupStatus.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
                <span>
                  {backupStatus.ok ? 'Backup verified OK' : 'Backup needs review'}
                  {backupStatus.timestamp ? ` · ${formatDateTime(backupStatus.timestamp)}` : ''}
                  {typeof backupStatus.ageHours === 'number' ? ` (${backupStatus.ageHours}h ago)` : ''}
                </span>
              </div>
              {backupStatus.dbSizeBytes ? (
                <span className="font-mono text-[11px] opacity-90">
                  DB: {(Number(backupStatus.dbSizeBytes) / (1024 * 1024)).toFixed(1)} MB
                </span>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--nx-border)] bg-black/10 px-3 py-2.5 text-xs nx-text-muted">
              {backupStatus.message || 'No backup status file found yet.'}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
