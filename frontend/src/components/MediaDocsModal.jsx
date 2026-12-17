import { resolveAuthMediaUrl } from '../utils/serverConfig.js';
import { useEffect, useState } from 'react';
import { X, Image as ImageIcon, FileText, Download, ExternalLink, Loader2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExt(fileName = '', mimeType = '') {
  const match = String(fileName).match(/\.([a-zA-Z0-9]{1,6})$/);
  if (match) return match[1].toUpperCase();
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('text/')) return 'TXT';
  return 'FILE';
}

function formatShortDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function MediaDocsModal({ currentUserId, partnerName, onOpenPhoto, onClose }) {
  const [tab, setTab] = useState('photos');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [photos, setPhotos] = useState([]);
  const [documents, setDocuments] = useState([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch('/api/messages/media')
      .then((res) => {
        if (cancelled) return;
        setPhotos(res.photos || []);
        setDocuments(res.documents || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load shared media.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Shared Media & Docs</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              All photos and documents from your chat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-zinc-100 dark:border-zinc-800/80 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('photos')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
              tab === 'photos'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Photos ({photos.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('documents')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
              tab === 'documents'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Documents ({documents.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
              Loading shared files...
            </div>
          ) : error ? (
            <div className="py-12 text-center text-xs text-rose-500">{error}</div>
          ) : tab === 'photos' ? (
            photos.length === 0 ? (
              <div className="py-16 text-center space-y-1">
                <ImageIcon className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-700" />
                <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">No photos yet</p>
                <p className="text-xs text-zinc-400">
                  Photos shared in the chat will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {photos.map((photo) => {
                  const url = resolveAuthMediaUrl(`/api/messages/attachments/${photo.id}`);
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onOpenPhoto(url)}
                      className="group relative aspect-square rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <img
                        src={url}
                        alt="Shared chat photo"
                        loading="lazy"
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/70 to-transparent text-[10px] text-white/90 text-left opacity-0 group-hover:opacity-100 transition-opacity truncate">
                        {photo.senderId === currentUserId ? 'You' : partnerName} · {formatShortDate(photo.createdAt)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : documents.length === 0 ? (
            <div className="py-16 text-center space-y-1">
              <FileText className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-700" />
              <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">No documents yet</p>
              <p className="text-xs text-zinc-400">
                Tap the paperclip icon in chat to share PDFs or documents.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => {
                const ext = getFileExt(doc.fileName, doc.mimeType);
                const isPdf = doc.mimeType === 'application/pdf';
                const viewUrl = resolveAuthMediaUrl(`/api/messages/attachments/${doc.id}`);
                const downloadUrl = resolveAuthMediaUrl(`/api/messages/attachments/${doc.id}?download=1`);
                return (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-bold shrink-0">
                        {ext}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium truncate">
                          {doc.fileName || 'Document'}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {formatBytes(doc.sizeBytes)} ·{' '}
                          {doc.senderId === currentUserId ? 'You' : partnerName} ·{' '}
                          {formatShortDate(doc.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isPdf && (
                        <a
                          href={viewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open PDF"
                          className="p-2 rounded-full text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-indigo-500 transition-colors"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                      <a
                        href={downloadUrl}
                        download={doc.fileName || 'document'}
                        title="Download"
                        className="p-2 rounded-full text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-indigo-500 transition-colors"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
