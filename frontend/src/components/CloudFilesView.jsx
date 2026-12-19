import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Upload,
  Search,
  Download,
  Trash2,
  Image as ImageIcon,
  FileText,
  Film,
  Music,
  RefreshCw,
  HardDrive,
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft
} from 'lucide-react';
import { apiFetch, getSessionToken } from '../api/client.js';
import { resolveApiUrl } from '../utils/serverConfig.js';

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'document', label: 'Documents' },
  { id: 'audio', label: 'Audio' }
];

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

function getCategoryIcon(cat) {
  if (cat === 'image') return ImageIcon;
  if (cat === 'video') return Film;
  if (cat === 'audio') return Music;
  return FileText;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function CloudFilesView({ user, embedded = false }) {
  const [tab, setTab] = useState('my-files'); // 'my-files' | 'chat-attachments'
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [files, setFiles] = useState([]);
  const [chatAtts, setChatAtts] = useState([]);
  const [stats, setStats] = useState({ myFileCount: 0, myBytes: 0, totalB2Bytes: 0, freeTierBytes: 10 * 1024 ** 3 });
  const [configured, setConfigured] = useState(true);
  const [maxUploadBytes, setMaxUploadBytes] = useState(15 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const fileInputRef = useRef(null);

  const showToast = (msg, type = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      if (tab === 'my-files') {
        const res = await apiFetch('/api/cloud-files');
        setFiles(Array.isArray(res?.files) ? res.files : []);
        if (res?.stats) setStats(res.stats);
        setConfigured(Boolean(res?.configured));
        if (res?.maxUploadBytes) setMaxUploadBytes(res.maxUploadBytes);
      } else {
        const res = await apiFetch('/api/cloud-files/chat-attachments');
        setChatAtts(Array.isArray(res?.attachments) ? res.attachments : []);
      }
    } catch (err) {
      showToast(err?.message || 'Failed to load files.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tab]);

  const handleUploadFiles = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;
    setUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of selected) {
        if (file.size > maxUploadBytes) {
          showToast(`"${file.name}" exceeds the ${Math.round(maxUploadBytes / (1024 * 1024))} MB limit.`, 'error');
          continue;
        }
        const dataBase64 = await fileToBase64(file);
        await apiFetch('/api/cloud-files', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataBase64
          })
        });
        uploadedCount += 1;
      }
      if (uploadedCount > 0) {
        showToast(`Uploaded ${uploadedCount} file${uploadedCount > 1 ? 's' : ''} to Backblaze B2.`);
        setTab('my-files');
        await loadData();
      }
    } catch (err) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (item) => {
    try {
      const token = getSessionToken();
      const url = resolveApiUrl(`${item.downloadUrl}?download=1`);
      const res = await fetch(url, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      });
      if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = item.fileName || 'file';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch (err) {
      showToast(err?.message || 'Download failed.', 'error');
    }
  };

  const handleDelete = async (item) => {
    const label = tab === 'my-files' ? 'this cloud file' : 'this chat attachment';
    if (!window.confirm(`Delete ${label} ("${item.fileName}") permanently?`)) return;
    setDeletingId(item.id);
    try {
      const endpoint = tab === 'my-files' ? `/api/cloud-files/${item.id}` : `/api/messages/attachments/${item.id}`;
      await apiFetch(endpoint, { method: 'DELETE' });
      showToast('File deleted.');
      await loadData();
    } catch (err) {
      showToast(err?.message || 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredItems = useMemo(() => {
    const source = tab === 'my-files' ? files : chatAtts;
    const q = search.trim().toLowerCase();
    return source.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (q && !String(item.fileName || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tab, files, chatAtts, category, search]);

  const usedPct = Math.min(100, (stats.totalB2Bytes / (stats.freeTierBytes || 1)) * 100);
  const barColor = usedPct >= 95 ? 'bg-rose-500' : usedPct >= 80 ? 'bg-amber-500' : 'bg-cyan-400';

  return (
    <div className={`${embedded ? 'p-4 md:p-6' : 'p-4 md:p-6 max-w-6xl mx-auto'} space-y-5`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Cloud Files</h2>
            <p className="text-xs opacity-70">
              Private Backblaze B2 storage · Account: <span className="font-medium">{user?.displayName || user?.username || 'You'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading || !configured}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {uploading ? 'Uploading...' : 'Upload Files'}
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs border ${
            toast.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Not configured banner */}
      {!configured && (
        <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          Backblaze B2 is not configured yet. Add your B2 keys to `.env` on the server to enable uploads.
        </div>
      )}

      {/* 10 GB Space Bar */}
      <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 font-medium">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <span>Bucket Space (Free Tier)</span>
          </div>
          <span className="opacity-80">
            <strong>{formatBytes(stats.totalB2Bytes)}</strong> / {formatBytes(stats.freeTierBytes)} ({usedPct.toFixed(1)}%)
            <span className="opacity-60"> · My uploads: {formatBytes(stats.myBytes)} ({stats.myFileCount})</span>
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${Math.max(usedPct, stats.totalB2Bytes > 0 ? 1 : 0)}%` }} />
        </div>
      </div>

      {/* Drag & Drop Upload Zone */}
      {tab === 'my-files' && configured && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleUploadFiles(e.dataTransfer.files);
          }}
          onClick={() => !uploading && fileInputRef.current?.click()}
          className={`cursor-pointer p-5 rounded-2xl border border-dashed text-center transition ${
            dragging
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-white/15 bg-white/[0.02] hover:border-cyan-400/50 hover:bg-white/[0.04]'
          }`}
        >
          <p className="text-xs font-medium">
            {uploading ? 'Uploading to Backblaze B2...' : 'Drag & drop files here, or click to pick files'}
          </p>
          <p className="text-[11px] opacity-60 mt-1">
            Up to {Math.round(maxUploadBytes / (1024 * 1024))} MB per file · Saved privately to your account
          </p>
        </div>
      )}

      {/* Tabs + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-white/5 border border-white/10 w-fit">
          <button
            type="button"
            onClick={() => setTab('my-files')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition ${
              tab === 'my-files' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            My Files ({files.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('chat-attachments')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition ${
              tab === 'chat-attachments' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Chat Attachments ({chatAtts.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 opacity-50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs outline-none focus:border-cyan-400/50 w-44"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                  category === c.id
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                    : 'bg-white/5 border-white/10 opacity-70 hover:opacity-100'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* File List */}
      {loading ? (
        <div className="py-12 text-center opacity-60 text-xs flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading files...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-12 text-center rounded-2xl border border-white/10 bg-white/[0.02]">
          <Cloud className="w-8 h-8 mx-auto opacity-30 mb-2" />
          <p className="text-sm font-medium opacity-80">
            {tab === 'my-files' ? 'No cloud files yet' : 'No chat attachments found'}
          </p>
          <p className="text-xs opacity-50 mt-1">
            {tab === 'my-files'
              ? 'Upload any photo, PDF, video, or document to save it privately in Backblaze B2.'
              : 'Photos, voice notes, and documents shared in chat will show up here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredItems.map((item) => {
            const Icon = getCategoryIcon(item.category);
            return (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.05] transition flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 text-cyan-300">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate" title={item.fileName}>
                      {item.fileName}
                    </p>
                    <p className="text-[11px] opacity-60 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{formatBytes(item.sizeBytes)}</span>
                      <span>·</span>
                      <span>{formatDate(item.createdAt)}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                          item.storageProvider === 'b2'
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'bg-slate-500/20 text-slate-300 border border-white/10'
                        }`}
                      >
                        {item.storageProvider === 'b2' ? 'B2 Cloud' : 'Postgres'}
                      </span>
                      {tab === 'chat-attachments' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] bg-white/5 border border-white/10 opacity-80">
                          {item.direction === 'sent' ? <ArrowUpRight className="w-2.5 h-2.5" /> : <ArrowDownLeft className="w-2.5 h-2.5" />}
                          {item.direction === 'sent' ? 'Sent' : `From ${item.senderName || 'Partner'}`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] inline-flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item)}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-[11px] inline-flex items-center gap-1 transition disabled:opacity-50"
                  >
                    {deletingId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
