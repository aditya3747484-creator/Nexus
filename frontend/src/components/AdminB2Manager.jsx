import React, { useEffect, useState } from 'react';
import {
  Cloud,
  RefreshCw,
  CheckCircle2,
  XCircle,
  HardDrive,
  Users,
  Activity,
  AlertTriangle,
  Database,
  MessageSquare,
  Loader2
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export default function AdminB2Manager() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState(null);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/b2/status');
      setData(res);
    } catch (err) {
      setError(err?.message || 'Could not load Backblaze B2 status.');
    } finally {
      setLoading(false);
    }
  };

  const runProbe = async () => {
    setProbing(true);
    try {
      const res = await apiFetch('/api/admin/b2/probe', { method: 'POST' });
      setData((prev) => (prev ? { ...prev, probe: res.probe, config: res.config } : prev));
    } catch (err) {
      setError(err?.message || 'Probe failed.');
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  if (loading && !data) {
    return (
      <div className="py-12 text-center text-xs opacity-60 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading Backblaze B2 Manager...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-between gap-3">
        <span>{error}</span>
        <button type="button" onClick={loadStatus} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white">
          Retry
        </button>
      </div>
    );
  }

  const config = data?.config || {};
  const probe = data?.probe || {};
  const usage = data?.usage || {};
  const perAccount = Array.isArray(data?.perAccount) ? data.perAccount : [];
  const recentFiles = Array.isArray(data?.recentFiles) ? data.recentFiles : [];

  const pct = Number(usage.usedPercent || 0);
  const barColor =
    usage.warningLevel === 'critical'
      ? 'bg-rose-500'
      : usage.warningLevel === 'warning'
      ? 'bg-amber-500'
      : 'bg-emerald-400';

  return (
    <div className="space-y-5">
      {/* Top Status & Connection */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
              probe.online
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
            }`}
          >
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold">Backblaze B2 Cloud Storage</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border ${
                  probe.online
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                }`}
              >
                {probe.online ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                {probe.online ? 'ONLINE' : config.configured ? 'OFFLINE' : 'NOT CONFIGURED'}
              </span>
              {probe.latencyMs != null && (
                <span className="text-[11px] opacity-60">{probe.latencyMs} ms</span>
              )}
            </div>
            <p className="text-xs opacity-65 mt-1">
              Bucket: <span className="font-mono">{config.bucket || '—'}</span> · Region:{' '}
              <span className="font-mono">{config.region || '—'}</span> · Max upload:{' '}
              <span>{config.maxUploadMb || 15} MB</span>
            </p>
            {probe.error && (
              <p className="text-xs text-rose-300 mt-1">{probe.error}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={runProbe}
            disabled={probing}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <Activity className={`w-3.5 h-3.5 ${probing ? 'animate-pulse' : ''}`} />
            {probing ? 'Checking...' : 'Test Connection'}
          </button>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 10 GB Free Tier Gauge */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold">10 GB Free Tier Usage</h4>
          </div>
          <div className="text-xs">
            <span className="font-semibold text-sm">{formatBytes(usage.totalB2Bytes)}</span>
            <span className="opacity-60"> used of 10.00 GB · </span>
            <span className="text-emerald-300 font-medium">{formatBytes(usage.remainingB2Bytes)} free</span>
          </div>
        </div>

        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${Math.max(pct, usage.totalB2Bytes > 0 ? 1 : 0)}%` }}
          />
        </div>

        {usage.warningLevel !== 'ok' && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
              usage.warningLevel === 'critical'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              You are at <strong>{pct}%</strong> of Backblaze B2's 10 GB free tier. Delete old large files to avoid charges.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="flex items-center gap-2 text-xs opacity-70">
              <Cloud className="w-3.5 h-3.5 text-cyan-400" />
              Cloud Files (B2)
            </div>
            <p className="text-lg font-semibold mt-1">{formatBytes(usage.cloudBytes)}</p>
            <p className="text-[11px] opacity-55">{usage.cloudCount || 0} files</p>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="flex items-center gap-2 text-xs opacity-70">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              Chat Attachments (B2)
            </div>
            <p className="text-lg font-semibold mt-1">{formatBytes(usage.chatB2Bytes)}</p>
            <p className="text-[11px] opacity-55">{usage.chatB2Count || 0} files</p>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="flex items-center gap-2 text-xs opacity-70">
              <Database className="w-3.5 h-3.5 text-slate-400" />
              Legacy Postgres Files
            </div>
            <p className="text-lg font-semibold mt-1">{formatBytes(usage.chatPgBytes)}</p>
            <p className="text-[11px] opacity-55">{usage.chatPgCount || 0} older files</p>
          </div>
        </div>
      </div>

      {/* Per-Account Usage Table */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-400" />
          <h4 className="text-sm font-semibold">Per-Account Storage Breakdown</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 opacity-60">
                <th className="py-2 pr-4 font-medium">Account</th>
                <th className="py-2 pr-4 font-medium">Cloud Files</th>
                <th className="py-2 pr-4 font-medium">Chat (B2)</th>
                <th className="py-2 pr-4 font-medium">Chat (PG)</th>
                <th className="py-2 font-medium text-right">Total B2</th>
              </tr>
            </thead>
            <tbody>
              {perAccount.map((acc) => (
                <tr key={acc.userId} className="border-b border-white/5 last:border-0">
                  <td className="py-2.5 pr-4">
                    <span className="font-medium">{acc.displayName || acc.username}</span>
                    <span className="opacity-50 ml-1.5">@{acc.username}</span>
                  </td>
                  <td className="py-2.5 pr-4">
                    {formatBytes(acc.cloudBytes)} <span className="opacity-50">({acc.cloudCount})</span>
                  </td>
                  <td className="py-2.5 pr-4">
                    {formatBytes(acc.chatB2Bytes)} <span className="opacity-50">({acc.chatB2Count})</span>
                  </td>
                  <td className="py-2.5 pr-4 opacity-70">
                    {formatBytes(acc.chatPgBytes)} <span className="opacity-50">({acc.chatPgCount})</span>
                  </td>
                  <td className="py-2.5 text-right font-semibold text-cyan-300">
                    {formatBytes(acc.totalB2Bytes)}
                  </td>
                </tr>
              ))}
              {!perAccount.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center opacity-50">No accounts found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Uploads */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
        <h4 className="text-sm font-semibold">Recent Uploads</h4>
        {!recentFiles.length ? (
          <p className="text-xs opacity-50">No files uploaded yet.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {recentFiles.map((f) => (
              <div key={`${f.source}-${f.id}`} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium truncate">{f.fileName}</p>
                  <p className="text-[11px] opacity-55">
                    {f.ownerName} · {f.source === 'cloud' ? 'Cloud Files' : 'Chat'} · {formatDateTime(f.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      f.storageProvider === 'b2'
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {f.storageProvider}
                  </span>
                  <span className="opacity-80 w-16 text-right">{formatBytes(f.sizeBytes)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
