import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Activity,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Lock,
  Cpu,
  HardDrive,
  Database,
  LogOut,
  Eye,
  Clock,
  Pause,
  Play,
  FileWarning
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

function badgeForClassification(cls) {
  if (cls === 'SAFE') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (cls === 'REVIEW_REQUIRED') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
}

function alertTone(sev) {
  if (sev === 'critical') return 'border-rose-500/40 bg-rose-500/10 text-rose-200';
  if (sev === 'warn') return 'border-amber-500/40 bg-amber-500/10 text-amber-200';
  return 'border-sky-500/30 bg-sky-500/10 text-sky-200';
}

function fmtDate(val) {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleString();
  } catch {
    return String(val);
  }
}

export default function NexusGuardianPanel() {
  const [tab, setTab] = useState('overview'); // 'overview' | 'cleaning' | 'security' | 'monitoring'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const [overview, setOverview] = useState(null);
  const [scan, setScan] = useState(null);
  const [preview, setPreview] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [cleanHistory, setCleanHistory] = useState([]);

  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [watchHistory, setWatchHistory] = useState([]);
  const [settings, setSettings] = useState(null);

  const flash = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/guardian/overview');
      setOverview(data);
      setScan(data?.clean || null);
      setSettings(data?.clean?.settings || null);
      setCleanHistory(data?.history || []);
      const safeDefaults = (data?.clean?.findings || [])
        .filter((f) => f.classification === 'SAFE' && f.count > 0)
        .map((f) => f.id);
      setSelectedIds(safeDefaults);
    } catch (err) {
      flash('err', err?.message || 'Could not load Nexus Guardian.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTabDetails = useCallback(async (targetTab) => {
    try {
      if (targetTab === 'cleaning') {
        const h = await apiFetch('/api/admin/guardian/clean/history?limit=25');
        setCleanHistory(h?.history || []);
      } else if (targetTab === 'security') {
        const s = await apiFetch('/api/admin/guardian/security/sessions');
        setSessions(s?.sessions || []);
        setCurrentSessionId(s?.currentSessionId || null);
      } else if (targetTab === 'monitoring') {
        const w = await apiFetch('/api/admin/guardian/watch/status');
        if (w?.watch) setOverview((prev) => ({ ...(prev || {}), watch: w.watch }));
        setWatchHistory(w?.history || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab !== 'overview') loadTabDetails(tab);
  }, [tab, loadTabDetails]);

  const handleScanNow = async () => {
    setBusy(true);
    setPreview(null);
    setConfirmChecked(false);
    try {
      const res = await apiFetch('/api/admin/guardian/clean/scan', { method: 'POST' });
      setScan(res?.scan || null);
      setSettings(res?.scan?.settings || settings);
      const safeIds = (res?.scan?.findings || [])
        .filter((f) => f.classification === 'SAFE' && f.count > 0)
        .map((f) => f.id);
      setSelectedIds(safeIds);
      flash('ok', `Scan complete: ${res?.scan?.pendingSafeCount ?? 0} SAFE item(s) found.`);
    } catch (err) {
      flash('err', err?.message || 'Scan failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewCleanup = async () => {
    setBusy(true);
    setConfirmChecked(false);
    try {
      const res = await apiFetch('/api/admin/guardian/clean/preview', {
        method: 'POST',
        body: JSON.stringify({ approvedIds: selectedIds })
      });
      setPreview(res?.preview || null);
      flash('ok', `Dry-run preview ready: ${res?.preview?.wouldRemoveCount ?? 0} item(s) would be cleaned.`);
    } catch (err) {
      flash('err', err?.message || 'Preview failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteCleanup = async () => {
    if (!confirmChecked) {
      flash('err', 'Tick the confirmation checkbox first.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/guardian/clean/execute', {
        method: 'POST',
        body: JSON.stringify({ approvedIds: selectedIds, confirm: true })
      });
      setScan(res?.scan || scan);
      setCleanHistory(res?.history || cleanHistory);
      setPreview(null);
      setConfirmChecked(false);
      flash(
        'ok',
        `Cleaned ${res?.result?.totalRemoved ?? 0} item(s)${res?.result?.freedMb ? ` (${res.result.freedMb} MB freed)` : ''}.`
      );
      loadOverview();
    } catch (err) {
      flash('err', err?.message || 'Cleanup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSetting = async (key) => {
    if (!settings) return;
    setBusy(true);
    try {
      const next = { ...settings, [key]: !settings[key] };
      const res = await apiFetch('/api/admin/guardian/settings', {
        method: 'POST',
        body: JSON.stringify(next)
      });
      setSettings(res?.settings || next);
      flash('ok', 'Guardian policy updated.');
    } catch (err) {
      flash('err', err?.message || 'Could not update policy.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (id) => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/admin/guardian/security/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
      setSessions(res?.sessions || []);
      flash('ok', 'Session revoked.');
    } catch (err) {
      flash('err', err?.message || 'Could not revoke session.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOthers = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/guardian/security/sessions/revoke-others', { method: 'POST' });
      setSessions(res?.sessions || []);
      flash('ok', `Terminated ${res?.count ?? 0} other session(s).`);
    } catch (err) {
      flash('err', err?.message || 'Could not terminate sessions.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSnapshot = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/guardian/watch/snapshot', { method: 'POST' });
      if (res?.watch) setOverview((prev) => ({ ...(prev || {}), watch: res.watch }));
      setWatchHistory(res?.history || []);
      flash('ok', 'Monitoring snapshot saved.');
    } catch (err) {
      flash('err', err?.message || 'Snapshot failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleId = (id) => {
    setPreview(null);
    setConfirmChecked(false);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const watch = overview?.watch;
  const security = overview?.security;
  const alerts = watch?.alerts || [];
  const healthLabel =
    watch?.healthStatus === 'action_needed'
      ? 'Action Needed'
      : watch?.healthStatus === 'attention'
      ? 'Attention'
      : 'Healthy';
  const healthTone =
    watch?.healthStatus === 'action_needed'
      ? 'text-rose-400'
      : watch?.healthStatus === 'attention'
      ? 'text-amber-400'
      : 'text-emerald-400';

  if (loading && !overview) {
    return (
      <div className="p-8 text-center text-xs nx-text-muted">
        <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-emerald-400" />
        Loading Nexus Guardian…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-sky-500/5 to-violet-500/10 p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shrink-0">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold truncate">Nexus Guardian</h2>
            <p className="text-xs nx-text-muted truncate">
              Nexus Clean · Nexus Shield · Nexus Watch — integrated server infrastructure
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading || busy}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Toast */}
      {toast && (
        <div className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
          toast.type === 'err' ? 'border-rose-500/40 bg-rose-500/15 text-rose-200' : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
        }`}>
          {toast.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview', icon: ShieldCheck },
          { id: 'cleaning', label: 'Cleaning', icon: Trash2 },
          { id: 'security', label: 'Security', icon: Lock },
          { id: 'monitoring', label: 'Monitoring', icon: Activity }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border shrink-0 transition-colors ${
              tab === t.id
                ? 'nx-accent-bg border-transparent shadow'
                : 'border-[var(--nx-border)] nx-subtle nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* ================= OVERVIEW ================= */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-1">
              <div className="text-[11px] nx-text-muted flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> Overall Health</div>
              <div className={`text-lg font-bold ${healthTone}`}>{healthLabel}</div>
              <div className="text-[11px] nx-text-muted">{alerts.length} active notice(s)</div>
            </div>
            <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-1">
              <div className="text-[11px] nx-text-muted flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Shield Status</div>
              <div className="text-lg font-bold text-emerald-400">Active</div>
              <div className="text-[11px] nx-text-muted">{security?.hardening?.blockedProbes ?? 0} probes blocked</div>
            </div>
            <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-1">
              <div className="text-[11px] nx-text-muted flex items-center gap-1.5"><HardDrive className="h-3.5 w-3.5" /> Disk Usage</div>
              <div className="text-lg font-bold">{watch?.disk ? `${watch.disk.usedPct}%` : 'n/a'}</div>
              <div className="text-[11px] nx-text-muted">{watch?.disk ? `${watch.disk.availGb} GB free` : 'df unavailable'}</div>
            </div>
            <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-1">
              <div className="text-[11px] nx-text-muted flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> Pending Cleanup</div>
              <div className="text-lg font-bold text-amber-300">{scan?.pendingSafeCount ?? 0} items</div>
              <div className="text-[11px] nx-text-muted">{scan?.recoverableMb ?? 0} MB temp recoverable</div>
            </div>
          </div>

          {/* Automation Controls */}
          {settings && (
            <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-bold">Background Automation</p>
                <p className="nx-text-muted">Dry-run is default for manual runs · Personal trash auto-empty is locked OFF.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleSetting('autoCleanEnabled')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                    settings.autoCleanEnabled ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300'
                  }`}
                >
                  {settings.autoCleanEnabled ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  Auto-Clean: {settings.autoCleanEnabled ? 'ON' : 'PAUSED'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleSetting('watchEnabled')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                    settings.watchEnabled ? 'border-sky-500/40 bg-sky-500/15 text-sky-300' : 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300'
                  }`}
                >
                  {settings.watchEnabled ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  Watch: {settings.watchEnabled ? 'ON' : 'PAUSED'}
                </button>
              </div>
            </div>
          )}

          {/* Alerts */}
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">Active Alerts & Notices</h3>
            {alerts.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> All checked metrics are healthy.
              </div>
            ) : (
              <div className="space-y-2">
                {alerts.map((a) => (
                  <div key={a.id} className={`rounded-xl border p-3 text-xs space-y-0.5 ${alertTone(a.severity)}`}>
                    <div className="font-bold flex items-center gap-1.5">
                      {a.severity === 'critical' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
                      {a.title}
                    </div>
                    <p className="opacity-90">{a.reason}</p>
                    <p className="opacity-75 text-[11px]">Fix: {a.action}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= CLEANING ================= */}
      {tab === 'cleaning' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--nx-border)] nx-card p-3.5">
            <div className="text-xs">
              <p className="font-bold">3-Stage Safe Cleanup Workflow</p>
              <p className="nx-text-muted">1. Scan → 2. Preview (dry-run default) → 3. Confirm Cleanup. Protected data is locked.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleScanNow} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold">
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Scan Now
              </button>
              <button type="button" onClick={handlePreviewCleanup} disabled={busy || selectedIds.length === 0} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-40">
                <Eye className="h-3.5 w-3.5" /> Preview Cleanup
              </button>
            </div>
          </div>

          {/* Findings List */}
          <div className="space-y-2">
            {(scan?.findings || []).map((f) => {
              const isSafe = f.classification === 'SAFE';
              const checked = selectedIds.includes(f.id);
              return (
                <div key={f.id} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isSafe ? (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleId(f.id)}
                          className="mt-1 accent-emerald-500 h-4 w-4 shrink-0"
                        />
                      ) : (
                        <Lock className="h-4 w-4 mt-0.5 text-sky-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold">{f.label}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${badgeForClassification(f.classification)}`}>
                            {f.classification.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] nx-text-muted">{f.location} — {f.reason}</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold shrink-0 px-2.5 py-1 rounded-xl nx-subtle">
                      {f.count}{f.bytes > 0 ? ` (${(f.bytes / (1024 * 1024)).toFixed(2)} MB)` : ''}
                    </span>
                  </div>

                  {Array.isArray(f.samples) && f.samples.length > 0 && (
                    <div className="mt-2 rounded-xl bg-black/20 border border-white/10 p-2.5 text-[11px] space-y-1">
                      <p className="font-semibold text-amber-300">Duplicate candidates (review manually — never auto-deleted):</p>
                      {f.samples.slice(0, 6).map((d, i) => (
                        <div key={i} className="flex justify-between gap-2 text-zinc-300">
                          <span className="truncate">{d.name}</span>
                          <span className="shrink-0">{d.copies} copies · {(d.sizeBytes / 1024).toFixed(0)} KB</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Preview & Explicit Confirmation Box */}
          {preview && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
              <div className="text-xs space-y-1">
                <p className="font-bold text-amber-200">Dry-Run Preview Ready</p>
                <p className="text-amber-100/90">
                  Will remove <strong>{preview.wouldRemoveCount}</strong> SAFE item(s) ({preview.wouldFreeMb} MB temp files).
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-100 cursor-pointer">
                <input type="checkbox" checked={confirmChecked} onChange={(e) => setConfirmChecked(e.target.checked)} className="accent-emerald-500 h-4 w-4" />
                I confirm executing this SAFE cleanup (protected user data will not be touched).
              </label>
              <button
                type="button"
                onClick={handleExecuteCleanup}
                disabled={busy || !confirmChecked}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" /> Confirm Cleanup
              </button>
            </div>
          )}

          {/* Cleanup History */}
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" /> Cleanup History
            </h3>
            {cleanHistory.length === 0 ? (
              <p className="text-xs nx-text-muted">No cleanup operations recorded yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {cleanHistory.map((h) => (
                  <div key={h.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-black/20 border border-white/10 px-3 py-2">
                    <span><strong>{h.mode}</strong> · {h.status} · {h.itemsAffected} item(s) ({h.freedMb} MB)</span>
                    <span className="nx-text-muted">{fmtDate(h.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SECURITY ================= */}
      {tab === 'security' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              ['Helmet & CSP', security?.protections?.helmetCsp],
              ['CSRF Protection', security?.protections?.csrfProtection],
              ['Rate Limiting', security?.protections?.rateLimiting],
              ['Probe Blocker', security?.protections?.probeBlocker],
              ['File Magic-Byte Check', security?.protections?.magicByteValidator],
              ['Malware Scanner (ClamAV)', security?.protections?.malwareScanner]
            ].map(([label, ok]) => (
              <div key={label} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3 flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {ok ? 'ACTIVE' : 'UNSCANNED'}
                </span>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs flex items-start gap-2 text-amber-100">
            <FileWarning className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>File scanner honesty notice:</strong> {security?.scanner?.label || 'ClamAV not installed — uploads are signature-checked only, never falsely marked malware-clean.'}
            </span>
          </div>

          {/* Active Sessions Management (never exposes raw tokens!) */}
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">Active Sessions ({sessions.length})</h3>
              <button
                type="button"
                onClick={handleRevokeOthers}
                disabled={busy || sessions.length <= 1}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-semibold disabled:opacity-40"
              >
                <LogOut className="h-3.5 w-3.5" /> Revoke Other Sessions
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {sessions.length === 0 ? (
                <p className="nx-text-muted">No active sessions returned.</p>
              ) : sessions.map((s) => (
                <div key={s.id} className="rounded-xl border border-white/10 bg-black/20 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold flex items-center gap-2">
                      <span>{s.displayName} ({s.role})</span>
                      {String(s.id) === String(currentSessionId) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">THIS DEVICE</span>
                      )}
                    </div>
                    <p className="text-[11px] nx-text-muted truncate max-w-md">{s.userAgent}</p>
                    <p className="text-[10px] nx-text-muted">Last active: {fmtDate(s.lastActiveAt)} · IP: {s.ipAddress || 'n/a'}</p>
                  </div>
                  {String(s.id) !== String(currentSessionId) && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      disabled={busy}
                      className="px-2.5 py-1.5 rounded-xl border border-rose-500/40 text-rose-300 hover:bg-rose-500/15 text-[11px] font-semibold"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Security Events */}
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">Recent Security Events</h3>
            {(security?.recentEvents || []).length === 0 ? (
              <p className="text-xs nx-text-muted">No security events recorded yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {security.recentEvents.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-black/20 border border-white/10 px-3 py-2">
                    <span><strong className="uppercase text-[10px] mr-1.5 text-amber-300">{ev.severity}</strong>{ev.summary}</span>
                    <span className="nx-text-muted">{fmtDate(ev.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MONITORING ================= */}
      {tab === 'monitoring' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3">
                <div className="text-[11px] nx-text-muted flex items-center gap-1"><Cpu className="h-3 w-3" /> CPU Load (1m)</div>
                <div className="text-base font-bold">{watch?.cpuLoad1m ?? 'n/a'}</div>
              </div>
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3">
                <div className="text-[11px] nx-text-muted">RAM Used</div>
                <div className="text-base font-bold">{watch?.ramUsedPct ?? 'n/a'}%</div>
                <div className="text-[10px] nx-text-muted">Node RSS {watch?.rssMb ?? 0} MB</div>
              </div>
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3">
                <div className="text-[11px] nx-text-muted flex items-center gap-1"><Database className="h-3 w-3" /> Database</div>
                <div className={`text-base font-bold ${watch?.database?.connected ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {watch?.database?.connected ? 'Connected' : 'Down'}
                </div>
                <div className="text-[10px] nx-text-muted">{watch?.database?.latencyMs != null ? `${watch.database.latencyMs} ms` : '—'}</div>
              </div>
              <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3">
                <div className="text-[11px] nx-text-muted">Errors (24h)</div>
                <div className="text-base font-bold">{watch?.recentErrors24h ?? 0}</div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={handleSaveSnapshot} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-bold">
              <Activity className="h-3.5 w-3.5" /> Save Snapshot Now
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">Snapshot History</h3>
            {watchHistory.length === 0 ? (
              <p className="text-xs nx-text-muted">No snapshots saved yet. Click <strong>Save Snapshot Now</strong> or wait for the 15-minute Watch check.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="nx-text-muted border-b border-white/10">
                    <tr>
                      <th className="py-1.5 pr-3">Time</th>
                      <th className="py-1.5 pr-3">CPU</th>
                      <th className="py-1.5 pr-3">RAM</th>
                      <th className="py-1.5 pr-3">Disk</th>
                      <th className="py-1.5 pr-3">DB</th>
                      <th className="py-1.5">Alerts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {watchHistory.map((h) => (
                      <tr key={h.id} className="border-b border-white/5">
                        <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(h.createdAt)}</td>
                        <td className="py-1.5 pr-3">{h.cpuLoad1m}</td>
                        <td className="py-1.5 pr-3">{h.ramUsedPct}%</td>
                        <td className="py-1.5 pr-3">{h.diskUsedPct != null ? `${h.diskUsedPct}%` : '—'}</td>
                        <td className="py-1.5 pr-3">{h.dbConnected ? `OK (${h.dbLatencyMs ?? 0}ms)` : 'DOWN'}</td>
                        <td className="py-1.5">{h.alertsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
