import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Lock,
  Folder,
  FileText,
  Upload,
  FolderPlus,
  RefreshCw,
  Download,
  Trash2,
  ChevronRight,
  ArrowLeft,
  AlertCircle
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { resolveApiUrl } from '../utils/serverConfig.js';

function formatBytes(bytes = 0) {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function NextcloudView({ onBack }) {
  const [status, setStatus] = useState({ loading: true, allowed: false, configured: false, message: '' });
  const [currentPath, setCurrentPath] = useState('/');
  const [items, setItems] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [error, setError] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const loadFiles = useCallback(async (targetPath = '/') => {
    setLoadingFiles(true);
    setError('');
    try {
      const res = await apiFetch(`/api/nextcloud/files?path=${encodeURIComponent(targetPath)}`);
      setCurrentPath(res.path || targetPath);
      setItems(res.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load Nextcloud files.');
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  const checkStatus = useCallback(async () => {
    setStatus((s) => ({ ...s, loading: true }));
    try {
      const res = await apiFetch('/api/nextcloud/status');
      setStatus({
        loading: false,
        allowed: Boolean(res.allowed),
        configured: Boolean(res.configured),
        message: res.message || ''
      });
      if (res.allowed && res.configured) {
        loadFiles('/');
      }
    } catch (err) {
      setStatus({
        loading: false,
        allowed: false,
        configured: false,
        message: err.message || 'Could not reach Nexus server.'
      });
    }
  }, [loadFiles]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const handleUploadFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      await apiFetch('/api/nextcloud/upload', {
        method: 'POST',
        body: JSON.stringify({
          path: currentPath,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataBase64: base64
        })
      });
      await loadFiles(currentPath);
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setCreatingFolder(true);
    setError('');
    try {
      await apiFetch('/api/nextcloud/folder', {
        method: 'POST',
        body: JSON.stringify({ path: currentPath, folderName: clean })
      });
      setNewFolderName('');
      await loadFiles(currentPath);
    } catch (err) {
      setError(err.message || 'Could not create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleDelete = async (item) => {
    setError('');
    try {
      await apiFetch(`/api/nextcloud/files?path=${encodeURIComponent(item.path)}`, { method: 'DELETE' });
      await loadFiles(currentPath);
    } catch (err) {
      setError(err.message || 'Delete failed.');
    }
  };

  const pathSegments = currentPath === '/' ? [] : currentPath.split('/').filter(Boolean);

  return (
    <div className="flex-1 overflow-y-auto nx-bg p-4 sm:p-6 pb-24 md:pb-8">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl border nx-card-interactive"
                aria-label="Back to Hub"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="h-10 w-10 rounded-2xl nx-accent-bg flex items-center justify-center shadow-sm">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Nextcloud</h1>
              <p className="text-xs nx-text-muted">Private personal cloud storage</p>
            </div>
          </div>
          {status.allowed && status.configured && (
            <button
              type="button"
              onClick={() => loadFiles(currentPath)}
              disabled={loadingFiles}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border nx-card-interactive text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {status.loading ? (
          <div className="rounded-3xl border nx-card p-10 text-center text-xs nx-text-muted">
            Checking Nextcloud access...
          </div>
        ) : !status.allowed ? (
          <div className="rounded-3xl border border-rose-500/30 nx-card p-8 sm:p-10 text-center space-y-3">
            <div className="h-14 w-14 mx-auto rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
              <Lock className="h-7 w-7" />
            </div>
            <h2 className="text-base font-bold">Nextcloud Access Restricted</h2>
            <p className="text-sm text-rose-400 font-medium">
              {status.message || "Your admin don't allow you to access Nextcloud."}
            </p>
            <p className="text-xs nx-text-muted max-w-md mx-auto">
              Ask your Nexus administrator to enable Nextcloud access for your pair account in the Admin panel.
            </p>
          </div>
        ) : !status.configured ? (
          <div className="rounded-3xl border nx-card p-8 text-center space-y-2">
            <Cloud className="h-8 w-8 mx-auto nx-text-muted opacity-60" />
            <h2 className="text-sm font-bold">Nextcloud Not Configured</h2>
            <p className="text-xs nx-text-muted">
              Your account is allowed, but the administrator hasn&apos;t connected the Nextcloud server credentials yet.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Toolbar: Breadcrumbs + Upload + New Folder */}
            <div className="rounded-2xl border nx-card p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 flex-wrap text-xs font-medium">
                <button
                  type="button"
                  onClick={() => loadFiles('/')}
                  className="px-2 py-1 rounded-lg hover:bg-black/20 nx-accent-text font-semibold"
                >
                  Home
                </button>
                {pathSegments.map((seg, i) => {
                  const segPath = `/${pathSegments.slice(0, i + 1).join('/')}`;
                  return (
                    <span key={segPath} className="inline-flex items-center gap-1">
                      <ChevronRight className="h-3.5 w-3.5 nx-text-muted" />
                      <button
                        type="button"
                        onClick={() => loadFiles(segPath)}
                        className="px-2 py-1 rounded-lg hover:bg-black/20"
                      >
                        {seg}
                      </button>
                    </span>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload'}</span>
                </button>
              </div>
            </div>

            {/* New Folder */}
            <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                className="flex-1 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <button
                type="submit"
                disabled={creatingFolder || !newFolderName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-semibold disabled:opacity-50"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>{creatingFolder ? 'Creating...' : 'New Folder'}</span>
              </button>
            </form>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* File List */}
            <div className="rounded-3xl border nx-card overflow-hidden divide-y divide-[var(--nx-border)]">
              {loadingFiles ? (
                <div className="p-8 text-center text-xs nx-text-muted">Loading files...</div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center text-xs nx-text-muted">This folder is empty.</div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/10 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (item.isDir) {
                          loadFiles(item.path);
                        } else {
                          window.open(resolveApiUrl(`/api/nextcloud/download?path=${encodeURIComponent(item.path)}`), '_blank', 'noopener');
                        }
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      {item.isDir ? (
                        <Folder className="h-5 w-5 text-amber-400 shrink-0" />
                      ) : (
                        <FileText className="h-5 w-5 nx-accent-text shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold truncate">{item.name}</div>
                        <div className="text-[11px] nx-text-muted">
                          {item.isDir ? 'Folder' : formatBytes(item.size)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!item.isDir && (
                        <a
                          href={resolveApiUrl(`/api/nextcloud/download?path=${encodeURIComponent(item.path)}`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg border border-[var(--nx-border)] hover:border-[var(--nx-accent)]"
                          title="Download / Open"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-2 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
