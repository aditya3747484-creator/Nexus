import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  Download,
  FileText,
  Globe,
  HardDrive,
  RefreshCw,
  Server,
  Trash2,
  Zap,
  Cloud,
  ShieldCheck,
  Play
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getActiveServerTarget, getSecondaryConfig } from '../utils/serverConfig.js';

function formatUptime(sec = 0) {
  const s = Math.max(0, Number(sec) || 0);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export default function AdminDiagnosisPanel() {
  const [diag, setDiag] = useState(null);
  const [reports, setReports] = useState([]);
  const [liveMarkdown, setLiveMarkdown] = useState('');
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [expandedErrId, setExpandedErrId] = useState(null);
  const [errFilter, setErrFilter] = useState('all'); // 'all' | 'error' | 'warn'
  const [feedback, setFeedback] = useState(null);
  const [runningScriptId, setRunningScriptId] = useState('');
  const [scriptResult, setScriptResult] = useState(null);
  const [cacheScan, setCacheScan] = useState(null);
  const [securityInfo, setSecurityInfo] = useState(null);
  const [cleanerBusy, setCleanerBusy] = useState(false);

  const handleScanCache = async () => {
    setCleanerBusy(true);
    try {
      const res = await apiFetch('/api/admin/cleaner/scan');
      setCacheScan(res?.scan || null);
      setSecurityInfo(res?.security || null);
      setFeedback({ type: 'ok', text: `Scan done: ${res?.scan?.totalItems ?? 0} cleanable item(s) found.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err?.message || 'Cache scan failed.' });
    } finally {
      setCleanerBusy(false);
    }
  };

  const handleRunCleaner = async () => {
    setCleanerBusy(true);
    try {
      const res = await apiFetch('/api/admin/cleaner/run', { method: 'POST' });
      setCacheScan(res?.scan || null);
      setSecurityInfo(res?.security || null);
      const s = res?.summary;
      setFeedback({
        type: 'ok',
        text: `Cleaned ${s?.totalRemoved ?? 0} stale item(s)${s?.freedMb ? ` (${s.freedMb} MB freed)` : ''}!`
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err?.message || 'Cleanup failed.' });
    } finally {
      setCleanerBusy(false);
    }
  };
  const activeTarget = getActiveServerTarget();
  const secondaryCfg = getSecondaryConfig();

  const DIAGNOSTIC_SCRIPTS = [
    { id: 'full_audit', label: 'Full Audit', desc: 'Checks everything at once', icon: ShieldCheck, color: 'text-emerald-400' },
    { id: 'secondary_check', label: 'Secondary Server', desc: 'Ping Render & bridge route', icon: Server, color: 'text-sky-400' },
    { id: 'b2_storage', label: 'Backblaze B2', desc: 'Keys + live bucket test', icon: Cloud, color: 'text-violet-400' },
    { id: 'database_deep', label: 'Database', desc: 'Speed, size & connections', icon: Database, color: 'text-cyan-400' },
    { id: 'errors_summary', label: 'Error Scan', desc: 'Last 24h repeating issues', icon: AlertCircle, color: 'text-rose-400' },
    { id: 'services_probe', label: 'Services & Workers', desc: 'Frontend, Relay & NexAI', icon: Globe, color: 'text-indigo-400' },
    { id: 'disk_memory', label: 'RAM & Disk', desc: 'Low space & memory alerts', icon: HardDrive, color: 'text-amber-400' },
    { id: 'env_audit', label: 'Env Keys Audit', desc: 'SET/MISSING (no secrets)', icon: Zap, color: 'text-teal-400' }
  ];

  const handleRunScript = async (scriptId) => {
    setRunningScriptId(scriptId);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/admin/diagnostics/run-script', {
        method: 'POST',
        body: JSON.stringify({ scriptId, secondaryUrl: secondaryCfg.secondaryUrl })
      });
      if (res?.result) {
        setScriptResult(res.result);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Could not run diagnostic script.' });
    } finally {
      setRunningScriptId('');
    }
  };

  const loadDiagnostics = useCallback(async (isManual = false) => {
    if (isManual) setScanning(true);
    else setLoading(true);
    try {
      const [dRes, rRes] = await Promise.all([
        apiFetch('/api/admin/diagnostics'),
        apiFetch('/api/admin/diagnostics/weekly-reports')
      ]);
      setDiag(dRes.diagnostics || null);
      setReports(rRes.reports || []);
      setLiveMarkdown(rRes.liveMarkdown || '');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to run server diagnostics.' });
    } finally {
      setLoading(false);
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    loadDiagnostics(false);
  }, [loadDiagnostics]);

  const handleGenerateWeekly = async () => {
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/admin/diagnostics/weekly-reports/generate', { method: 'POST' });
      if (res.diagnostics) setDiag(res.diagnostics);
      if (res.report) {
        setReports((prev) => [res.report, ...prev.filter((r) => r.id !== res.report.id)]);
        setLiveMarkdown(res.report.report_markdown || '');
      }
      setFeedback({ type: 'success', text: 'Weekly health report generated and saved.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to generate weekly report.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleClearErrors = async () => {
    try {
      await apiFetch('/api/admin/diagnostics/errors', { method: 'DELETE' });
      setFeedback({ type: 'success', text: 'Backend error logs cleared.' });
      await loadDiagnostics(true);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to clear error logs.' });
    }
  };

  const copyText = (key, text) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    }).catch(() => {});
  };

  const downloadMarkdown = (md, filename = `nexus-health-report-${new Date().toISOString().slice(0, 10)}.md`) => {
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading && !diag) {
    return (
      <div className="rounded-2xl border nx-card p-8 text-center text-sm nx-text-muted">
        Running deep server diagnosis...
      </div>
    );
  }

  const score = diag?.score ?? 0;
  const status = diag?.status || 'healthy';
  const filteredErrors = (diag?.errors?.recent7d || []).filter((e) =>
    errFilter === 'all' ? true : e.level === errFilter
  );

  const promSnippet = `# Prometheus / Grafana scrape config for Nexus\nscrape_configs:\n  - job_name: 'nexus-server'\n    metrics_path: '/api/admin/metrics'\n    scrape_interval: 30s\n    static_configs:\n      - targets: ['${typeof window !== 'undefined' ? window.location.host : 'fedora.tailb01a30.ts.net:8443'}']`;

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">Dismiss</button>
        </div>
      )}

      {/* Top Health Score & Action Bar */}
      <section className="rounded-2xl border nx-card p-4 sm:p-5 space-y-4 overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div
              className={`h-14 w-14 rounded-2xl flex flex-col items-center justify-center shrink-0 font-bold border ${
                status === 'healthy'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : status === 'warning'
                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
              }`}
            >
              <span className="text-xl leading-none">{score}</span>
              <span className="text-[9px] uppercase tracking-wider mt-0.5">/100</span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold">Server Diagnosis Mode</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    activeTarget === 'secondary'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                  }`}
                >
                  {activeTarget === 'secondary' ? 'Viewing: Render Secondary' : 'Viewing: Fedora Primary'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    status === 'healthy'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : status === 'warning'
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {status}
                </span>
              </div>
              <p className="text-xs nx-text-muted truncate mt-0.5">
                {diag?.host?.hostname} · {diag?.host?.platform} · Node {diag?.host?.nodeVersion} · Up {formatUptime(diag?.host?.hostUptimeSeconds)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadDiagnostics(true)}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-[var(--nx-accent)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning...' : 'Deep Scan'}</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateWeekly}
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{generating ? 'Saving...' : 'Run Weekly Check'}</span>
            </button>
            <button
              type="button"
              onClick={() => copyText('report', liveMarkdown)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-cyan-500/40"
            >
              {copiedKey === 'report' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'report' ? 'Copied Report!' : 'Copy Report for AI'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadMarkdown(liveMarkdown)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.md</span>
            </button>
          </div>
        </div>

        {/* Security Shield & Automatic Cache Cleaner */}
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold truncate">Security Shield & Cache Cleaner</h3>
                <p className="text-[11px] text-zinc-400 truncate">
                  Auto-cleans expired cache every 6h · Blocks bots, probes & brute-force logins
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleScanCache}
                disabled={cleanerBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${cleanerBusy ? 'animate-spin' : ''}`} />
                Scan Cache
              </button>
              <button
                type="button"
                onClick={handleRunCleaner}
                disabled={cleanerBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clean Now
              </button>
            </div>
          </div>

          {securityInfo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-xl border border-emerald-500/20 bg-black/20 px-2.5 py-2">
                <div className="text-zinc-400">Rate Limiting</div>
                <div className="font-bold text-emerald-400">{securityInfo.rateLimitingActive ? 'Active' : 'Off'}</div>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-black/20 px-2.5 py-2">
                <div className="text-zinc-400">Probe Blocker</div>
                <div className="font-bold text-emerald-400">{securityInfo.probeBlockerActive ? 'Active' : 'Off'}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 px-2.5 py-2">
                <div className="text-zinc-400">Blocked Probes</div>
                <div className="font-bold text-white">{securityInfo.blockedProbes ?? 0}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 px-2.5 py-2">
                <div className="text-zinc-400">Rate-Limited</div>
                <div className="font-bold text-white">{securityInfo.rateLimited ?? 0}</div>
              </div>
            </div>
          )}

          {cacheScan && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              {(cacheScan.buckets || []).map((b) => (
                <div key={b.id} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-100 truncate">{b.label}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{b.safeNote}</div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/10 font-bold text-emerald-300">
                    {b.count}{b.sizeMb ? ` (${b.sizeMb} MB)` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* One-Click Diagnostic Script Pack */}
      <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Play className="h-3.5 w-3.5 text-emerald-400" />
              Diagnostic Script Pack (One-Click)
            </h3>
            <p className="text-[11px] nx-text-muted mt-0.5">
              Tap any check to run an instant safe report — checks Primary Fedora, Secondary Render, Backblaze B2, DB, errors & env keys.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {DIAGNOSTIC_SCRIPTS.map((sc) => {
            const Icon = sc.icon;
            const running = runningScriptId === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={Boolean(runningScriptId)}
                onClick={() => handleRunScript(sc.id)}
                className="text-left rounded-xl border border-[var(--nx-border)] nx-card hover:border-[var(--nx-accent)] px-3 py-2.5 transition-colors disabled:opacity-60 flex items-start gap-2"
              >
                <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${running ? 'animate-spin' : sc.color}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{running ? 'Running…' : sc.label}</div>
                  <div className="text-[10px] nx-text-muted truncate">{sc.desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        {scriptResult && (
          <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold">{scriptResult.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      scriptResult.summary?.verdict === 'healthy'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : scriptResult.summary?.verdict === 'warning'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {scriptResult.summary?.verdictLabel}
                  </span>
                </div>
                <p className="text-xs nx-text-muted mt-0.5">{scriptResult.summary?.summary}</p>
                <p className="text-[10px] nx-text-muted mt-0.5">{scriptResult.hostLabel} · {new Date(scriptResult.ranAt).toLocaleTimeString()}</p>
              </div>
              <button
                type="button"
                onClick={() => copyText('script', scriptResult.markdown)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-[11px] font-semibold hover:border-cyan-500/40 shrink-0"
              >
                {copiedKey === 'script' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'script' ? 'Copied!' : 'Copy Report'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(scriptResult.checks || []).map((c, idx) => (
                <div
                  key={`${c.name}-${idx}`}
                  className={`rounded-xl border p-2.5 text-xs space-y-0.5 ${
                    c.status === 'fail'
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : c.status === 'warn'
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : 'border-emerald-500/30 bg-emerald-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold truncate">
                      {c.status === 'fail' ? '❌ ' : c.status === 'warn' ? '⚠️ ' : '✅ '}
                      {c.name}
                    </span>
                    <span className="text-[10px] font-mono opacity-85 shrink-0">{c.metric}</span>
                  </div>
                  <div className="text-[11px] opacity-90">{c.detail}</div>
                  {c.advice && <div className="text-[10px] opacity-75 italic">Tip: {c.advice}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Automated Issue Analyzer Findings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(diag?.findings || []).map((f, idx) => (
            <div
              key={`${f.area}-${idx}`}
              className={`rounded-xl border p-3 flex items-start gap-2.5 text-xs ${
                f.severity === 'critical'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : f.severity === 'warning'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : f.severity === 'info'
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {f.severity === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-bold">[{f.area}] {f.title}</div>
                <div className="text-[11px] opacity-90 mt-0.5">{f.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CPU, RAM & Storage Disks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              CPU &amp; Memory Analysis
            </h3>
            <span className="text-[11px] nx-text-muted">{diag?.host?.cpuCores} cores · Load {diag?.host?.loadAvg?.join(' / ')}</span>
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>System RAM</span>
                <span className="font-semibold">
                  {diag?.host?.memory?.usedGb} / {diag?.host?.memory?.totalGb} GB ({diag?.host?.memory?.usedPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/20 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    (diag?.host?.memory?.usedPct || 0) >= 85 ? 'bg-rose-500' : 'bg-cyan-500'
                  }`}
                  style={{ width: `${Math.min(100, diag?.host?.memory?.usedPct || 0)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl nx-subtle p-2.5">
                <div className="text-[10px] nx-text-muted">Process RSS</div>
                <div className="text-sm font-bold">{diag?.host?.memory?.processRssMb} MB</div>
              </div>
              <div className="rounded-xl nx-subtle p-2.5">
                <div className="text-[10px] nx-text-muted">Heap Used</div>
                <div className="text-sm font-bold">{diag?.host?.memory?.processHeapMb} MB</div>
              </div>
              <div className="rounded-xl nx-subtle p-2.5">
                <div className="text-[10px] nx-text-muted">Socket Clients</div>
                <div className="text-sm font-bold">{diag?.realtime?.socketClients ?? 0}</div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
              Storage &amp; Disk Mounts
            </h3>
            <span className="text-[11px] nx-text-muted">{diag?.storage?.length || 0} mounts</span>
          </div>

          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
            {(diag?.storage || []).map((m) => (
              <div key={m.mount} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-mono truncate">{m.mount}</span>
                  <span className="shrink-0 font-semibold">
                    {m.usedGb}/{m.totalGb} GB ({m.usedPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-black/20 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      m.usedPct >= 90 ? 'bg-rose-500' : m.usedPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, m.usedPct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Live External Service Probes & PostgreSQL Internals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            Live Service &amp; Worker Probes
          </h3>
          <div className="space-y-2">
            {(diag?.probes || []).map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-2 rounded-xl nx-subtle px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{p.name}</div>
                  <div className="text-[10px] nx-text-muted truncate">{p.url}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    p.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {p.ok ? `${p.status} · ${p.latencyMs}ms` : p.error || 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-indigo-400" />
              PostgreSQL Internals
            </h3>
            <span className="text-[11px] nx-text-muted">
              Hit {diag?.database?.cacheHitPct}% · {diag?.database?.connections?.active_connections ?? 0} active
            </span>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--nx-border)] text-xs">
            {(diag?.database?.topTables || []).map((t) => (
              <div key={t.name} className="py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono truncate">{t.name}</span>
                <span className="text-[11px] nx-text-muted shrink-0">
                  {t.sizeMb} MB · {t.liveRows} rows {t.deadRows > 1000 ? `(${t.deadRows} dead)` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 7-Day Backend Error Log & Stack Inspector */}
      <section className="rounded-2xl border nx-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-rose-400" />
              Backend Error &amp; Slow-Request Log (Last 7 Days)
            </h3>
            <p className="text-[11px] nx-text-muted mt-0.5">
              {diag?.errors?.last24h?.error_count ?? 0} errors &amp; {diag?.errors?.last24h?.warn_count ?? 0} slow-request warnings in last 24h
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {['all', 'error', 'warn'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setErrFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize ${
                  errFilter === f ? 'nx-accent-bg' : 'nx-subtle nx-text-muted'
                }`}
              >
                {f}
              </button>
            ))}
            <button
              type="button"
              onClick={handleClearErrors}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-400 text-[11px] font-semibold hover:bg-rose-500/10"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {filteredErrors.length === 0 ? (
          <div className="py-6 text-center text-xs nx-text-muted">
            Zero {errFilter === 'all' ? 'errors or warnings' : errFilter} recorded in the last 7 days.
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {filteredErrors.map((err) => (
              <div key={err.id} className="rounded-xl border border-[var(--nx-border)] nx-subtle p-2.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                        err.level === 'error' ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {err.status_code || err.level}
                    </span>
                    <span className="font-mono text-[11px] truncate">
                      {err.method ? `${err.method} ${err.route}` : err.source}
                    </span>
                  </div>
                  <span className="text-[10px] nx-text-muted shrink-0">
                    {new Date(err.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs break-words [overflow-wrap:anywhere]">{err.message}</p>
                {err.stack && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setExpandedErrId((id) => (id === err.id ? null : err.id))}
                      className="text-[10px] nx-accent-text hover:underline"
                    >
                      {expandedErrId === err.id ? 'Hide stack trace' : 'Show stack trace'}
                    </button>
                    {expandedErrId === err.id && (
                      <pre className="mt-1.5 p-2 rounded-lg bg-black/40 text-[10px] font-mono overflow-x-auto text-slate-300">
                        {err.stack}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Weekly Health Check Reports + Open-Source Prometheus Integration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-violet-400" />
            Weekly Health Check History ({reports.length})
          </h3>
          {reports.length === 0 ? (
            <p className="text-xs nx-text-muted">Click "Run Weekly Check" above to save your first weekly snapshot.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {reports.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl nx-subtle px-3 py-2 text-xs">
                  <div>
                    <div className="font-semibold">
                      Score {r.health_score}/100 ({String(r.status || '').toUpperCase()})
                    </div>
                    <div className="text-[10px] nx-text-muted">
                      {new Date(r.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyText(`rep-${r.id}`, r.report_markdown)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--nx-border)] text-[11px] font-medium"
                    >
                      {copiedKey === `rep-${r.id}` ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMarkdown(r.report_markdown, `nexus-weekly-${r.id}.md`)}
                      className="px-2 py-1 rounded-lg border border-[var(--nx-border)] text-[11px]"
                      title="Download Markdown"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border nx-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-amber-400" />
              Open-Source Monitoring (Prometheus / Grafana)
            </h3>
            <button
              type="button"
              onClick={() => copyText('prom', promSnippet)}
              className="inline-flex items-center gap-1 text-[11px] nx-accent-text hover:underline"
            >
              {copiedKey === 'prom' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedKey === 'prom' ? 'Copied' : 'Copy Config'}</span>
            </button>
          </div>
          <p className="text-[11px] nx-text-muted leading-relaxed">
            Nexus exposes an OpenMetrics endpoint at <code className="px-1 py-0.5 rounded bg-black/20">/api/admin/metrics</code> for Prometheus, Grafana, Netdata, or Uptime Kuma.
          </p>
          <pre className="p-2.5 rounded-xl bg-black/35 border border-[var(--nx-border)] text-[10px] font-mono overflow-x-auto text-slate-300">
            {promSnippet}
          </pre>
        </section>
      </div>
    </div>
  );
}
