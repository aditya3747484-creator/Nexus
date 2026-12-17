import { resolveAuthMediaUrl } from '../utils/serverConfig.js';
import { useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  Star,
  Link2,
  FileText,
  ArrowLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Plus,
  Trash2,
  X,
  Play,
  Youtube
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { parseYouTubeUrl } from '../utils/youtube.js';
import { loadE2eeState, decryptText, isEncryptedPayload } from '../utils/e2ee.js';

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export default function CollectionsView({ currentUser }) {
  const [activeSection, setActiveSection] = useState(null); // null | 'youtube' | 'photos' | 'favourites' | 'links' | 'files'
  const [ytFilter, setYtFilter] = useState('all'); // 'all' | 'short' | 'video' | 'playlist'
  const [photos, setPhotos] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [chatLinks, setChatLinks] = useState([]);
  const [chatYtItems, setChatYtItems] = useState([]);
  const [lightboxUrl, setLightboxUrl] = useState('');
  const [activeYtItem, setActiveYtItem] = useState(null);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState(null);

  const [favourites, setFavourites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nexus_col_favourites') || '[]');
    } catch {
      return [];
    }
  });
  const [savedLinks, setSavedLinks] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nexus_col_links') || '[]');
    } catch {
      return [];
    }
  });
  const [savedYt, setSavedYt] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nexus_col_youtube') || '[]');
    } catch {
      return [];
    }
  });
  const [accountYtUrl, setAccountYtUrl] = useState(() => {
    return localStorage.getItem(`nexus_yt_account_playlist_${currentUser.id}`) || '';
  });
  const [ytInput, setYtInput] = useState('');
  const [ytLabel, setYtLabel] = useState('');
  const [ytError, setYtError] = useState('');

  const [favText, setFavText] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  useEffect(() => {
    apiFetch('/api/messages/favourites')
      .then((res) => {
        if (Array.isArray(res.favourites)) {
          setFavourites((prev) => {
            const dbIds = new Set(res.favourites.map((f) => f.id));
            const localOnly = prev.filter((p) => String(p.id).startsWith('fav-') && !dbIds.has(p.id));
            return [...res.favourites, ...localOnly];
          });
        }
      })
      .catch(() => {});

    apiFetch('/api/messages/media')
      .then((res) => {
        setPhotos(res.photos || []);
        setDocuments(res.documents || []);
      })
      .catch(() => {});

    Promise.all([
      apiFetch('/api/messages/links').catch(() => ({ messages: [] })),
      apiFetch('/api/messages?limit=100').catch(() => ({ messages: [] }))
    ])
      .then(async ([linksRes, recentRes]) => {
        const mergedMap = new Map();
        for (const m of [...(recentRes?.messages || []), ...(linksRes?.messages || [])]) {
          if (m?.id && !m.isDeleted) mergedMap.set(m.id, m);
        }
        const allMsgs = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
        );
        const e2ee = loadE2eeState(currentUser.id);
        const extractedLinks = [];
        const extractedYt = [];
        const seenYt = new Set();
        const seenLinks = new Set();
        const regex = /((?:https?:\/\/|www\.|(?:[a-z0-9-]+\.)?youtube\.com\/|youtu\.be\/)[^\s<]+)/gi;

        for (const m of allMsgs) {
          if (!m.body) continue;
          let text = m.body;
          if (isEncryptedPayload(text)) {
            if (!e2ee?.enabled || !e2ee?.passphrase) continue;
            try {
              text = await decryptText(text, e2ee.passphrase);
            } catch {
              continue;
            }
          }
          const matches = text.match(regex) || [];
          for (let rawUrl of matches) {
            while (/[.,)!?\]]$/.test(rawUrl)) {
              rawUrl = rawUrl.slice(0, -1);
            }
            const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
            const yt = parseYouTubeUrl(normalizedUrl);
            if (yt) {
              const key = `${yt.type}:${yt.videoId || yt.playlistId}`;
              if (!seenYt.has(key)) {
                seenYt.add(key);
                extractedYt.push({
                  ...yt,
                  id: `chat-${m.id}-${key}`,
                  senderId: m.senderId,
                  createdAt: m.createdAt,
                  fromChat: true
                });
              }
            } else if (!seenLinks.has(normalizedUrl)) {
              seenLinks.add(normalizedUrl);
              extractedLinks.push({
                id: `chat-${m.id}-${normalizedUrl}`,
                url: normalizedUrl,
                host: getHostname(normalizedUrl),
                senderId: m.senderId,
                createdAt: m.createdAt,
                fromChat: true
              });
            }
          }
        }

        setChatLinks(extractedLinks);
        setChatYtItems(extractedYt);
      })
      .catch(() => {});
  }, [activeSection]);

  const persist = (key, setter, next) => {
    setter(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const handleDeleteAttachment = async (attachmentId, type) => {
    if (!attachmentId || deletingAttachmentId) return;
    setDeletingAttachmentId(attachmentId);
    try {
      await apiFetch(`/api/messages/attachments/${attachmentId}`, { method: 'DELETE' });
      if (type === 'photo') {
        setPhotos((prev) => prev.filter((p) => p.id !== attachmentId));
        if (lightboxUrl.includes(attachmentId)) setLightboxUrl('');
      } else {
        setDocuments((prev) => prev.filter((d) => d.id !== attachmentId));
      }
    } catch {
      // Ignore or keep state intact if offline
    } finally {
      setDeletingAttachmentId(null);
    }
  };

  const parsedAccountPlaylist = accountYtUrl ? parseYouTubeUrl(accountYtUrl) : null;
  const allYtItems = [...savedYt, ...chatYtItems];
  const filteredYtItems =
    ytFilter === 'all' ? allYtItems : allYtItems.filter((yt) => yt.type === ytFilter);

  const cards = [
    {
      id: 'youtube',
      title: 'YouTube & Shorts',
      desc: 'Auto-collected Shorts, videos & playlists from your chat',
      icon: Youtube,
      badge: allYtItems.length > 0 ? `${allYtItems.length}` : null
    },
    {
      id: 'photos',
      title: 'Saved Photos',
      desc: 'All photos shared in your chat (with delete control)',
      icon: ImageIcon,
      badge: photos.length > 0 ? `${photos.length}` : null
    },
    {
      id: 'files',
      title: 'Shared Files',
      desc: 'PDFs and documents from your chat (with delete control)',
      icon: FileText,
      badge: documents.length > 0 ? `${documents.length}` : null
    },
    {
      id: 'links',
      title: 'Saved Links',
      desc: 'Auto-collected web links from chat & bookmarked URLs',
      icon: Link2,
      badge: chatLinks.length + savedLinks.length > 0 ? `${chatLinks.length + savedLinks.length}` : null
    },
    {
      id: 'favourites',
      title: 'Favourite Messages',
      desc: 'Special quotes & messages you want to keep',
      icon: Star,
      badge: favourites.length > 0 ? `${favourites.length}` : null
    }
  ];

  const activeMeta = cards.find((c) => c.id === activeSection);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Collections</h1>
              <p className="text-xs sm:text-sm nx-text-muted">
                Auto-organized photos, files, YouTube Shorts, web links &amp; favourite messages ♡
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setActiveSection(card.id)}
                    className="group text-left rounded-3xl border nx-card-interactive p-5 sm:p-6 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between gap-5 min-h-[168px]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="h-14 w-14 rounded-2xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Icon className="h-7 w-7" />
                      </div>
                      {card.badge && (
                        <span className="px-2.5 py-1 rounded-full nx-accent-pill text-xs font-medium">
                          {card.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{card.title}</h2>
                        <p className="text-xs nx-text-muted leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full nx-accent-pill flex items-center justify-center shrink-0 transition-colors">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b nx-surface px-4 py-3">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs text-zinc-400 hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="max-w-4xl mx-auto space-y-5">
              {activeSection === 'youtube' && (
                <>
                  {/* Link your YouTube Playlist for this Nexus account */}
                  <div className="rounded-3xl border nx-card p-5 space-y-3">
                    <div>
                      <h2 className="text-sm font-semibold">
                        Your Linked YouTube Playlist (@{currentUser.username})
                      </h2>
                      <p className="text-xs nx-text-muted">
                        Paste a public or unlisted YouTube playlist URL (e.g. your Shorts or favorites playlist) to watch it right here.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={accountYtUrl}
                        onChange={(e) => {
                          setAccountYtUrl(e.target.value);
                          localStorage.setItem(`nexus_yt_account_playlist_${currentUser.id}`, e.target.value);
                        }}
                        placeholder="https://www.youtube.com/playlist?list=..."
                        className="flex-1 rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                      />
                      {accountYtUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountYtUrl('');
                            localStorage.removeItem(`nexus_yt_account_playlist_${currentUser.id}`);
                          }}
                          className="px-3.5 py-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 text-xs text-rose-500 hover:bg-rose-500/10"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {parsedAccountPlaylist && (
                      <div className="aspect-video w-full rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-black">
                        <iframe
                          src={parsedAccountPlaylist.embedUrl}
                          title="Account YouTube Playlist"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full border-0"
                        />
                      </div>
                    )}
                  </div>

                  {/* Save a YouTube Video or Short */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setYtError('');
                      const parsed = parseYouTubeUrl(ytInput);
                      if (!parsed) {
                        setYtError('Please paste a valid YouTube video, Shorts, or playlist link.');
                        return;
                      }
                      persist('nexus_col_youtube', setSavedYt, [
                        { ...parsed, id: `yt-${Date.now()}`, label: ytLabel.trim() },
                        ...savedYt
                      ]);
                      setYtInput('');
                      setYtLabel('');
                    }}
                    className="rounded-3xl border nx-card p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">Save a Video or Short</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={ytInput}
                        onChange={(e) => setYtInput(e.target.value)}
                        placeholder="Paste YouTube or Shorts link..."
                        className="rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                      />
                      <input
                        type="text"
                        value={ytLabel}
                        onChange={(e) => setYtLabel(e.target.value)}
                        placeholder="Note / Title (optional)"
                        className="rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={!ytInput.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl nx-accent-bg text-xs font-medium disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Save Video
                      </button>
                    </div>
                    {ytError && <p className="text-xs text-rose-500">{ytError}</p>}
                  </form>

                  {/* Category Filter Pills (All / Shorts / Videos / Playlists) */}
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all', label: `All (${allYtItems.length})` },
                      { id: 'short', label: `Shorts (${allYtItems.filter((x) => x.type === 'short').length})` },
                      { id: 'video', label: `Videos (${allYtItems.filter((x) => x.type === 'video').length})` },
                      { id: 'playlist', label: `Playlists (${allYtItems.filter((x) => x.type === 'playlist').length})` }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setYtFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                          ytFilter === tab.id
                            ? 'nx-accent-bg'
                            : 'border border-[var(--nx-border)] nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Saved & Shared in Chat Grid */}
                  {filteredYtItems.length === 0 ? (
                    <p className="text-center py-10 text-xs text-zinc-500">
                      No YouTube items in this category yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {filteredYtItems.map((yt) => (
                        <div
                          key={yt.id}
                          className="rounded-2xl border nx-card overflow-hidden flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveYtItem(yt)}
                            className="relative aspect-video w-full bg-black group overflow-hidden"
                          >
                            {yt.thumbnailUrl ? (
                              <img
                                src={yt.thumbnailUrl}
                                alt={yt.label || 'YouTube'}
                                loading="lazy"
                                className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                            ) : (
                              <div className="h-full w-full flex items-center justify-center text-rose-500">
                                <Youtube className="h-10 w-10" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                              <span className="h-11 w-11 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                                <Play className="h-5 w-5 fill-current ml-0.5" />
                              </span>
                            </div>
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-semibold">
                              {yt.type === 'short' ? 'Short' : yt.type === 'playlist' ? 'Playlist' : 'Video'}
                            </span>
                          </button>
                          <div className="p-3 flex items-center justify-between gap-2">
                            <span className="text-xs font-medium truncate">
                              {yt.label || (yt.fromChat ? (yt.senderId === currentUser.id ? 'Sent by you' : 'Shared by partner') : yt.watchUrl)}
                            </span>
                            {!yt.fromChat && (
                              <button
                                type="button"
                                onClick={() =>
                                  persist('nexus_col_youtube', setSavedYt, savedYt.filter((x) => x.id !== yt.id))
                                }
                                className="p-1.5 rounded-full text-zinc-400 hover:text-rose-500 shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {activeSection === 'photos' && (
                photos.length === 0 ? (
                  <p className="text-center py-12 text-xs text-zinc-500">No photos shared in chat yet.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {photos.map((p) => {
                      const url = resolveAuthMediaUrl(`/api/messages/attachments/${p.id}`);
                      const isDeleting = deletingAttachmentId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 border border-[var(--nx-border)]"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(url)}
                            className="h-full w-full block"
                          >
                            <img src={url} alt="Shared" loading="lazy" className="h-full w-full object-cover" />
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteAttachment(p.id, 'photo');
                            }}
                            title="Delete photo"
                            aria-label="Delete photo"
                            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 text-white hover:bg-rose-600 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {activeSection === 'files' && (
                documents.length === 0 ? (
                  <p className="text-center py-12 text-xs text-zinc-500">No documents shared in chat yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {documents.map((d) => {
                      const isDeleting = deletingAttachmentId === d.id;
                      return (
                        <div
                          key={d.id}
                          className="rounded-2xl border nx-card p-4 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="h-6 w-6 nx-accent-text shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{d.fileName || 'Document'}</p>
                              <p className="text-xs text-zinc-500">
                                {formatBytes(d.sizeBytes)} · {d.senderId === currentUser.id ? 'You' : 'Partner'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <a
                              href={resolveAuthMediaUrl(`/api/messages/attachments/${d.id}?download=1`)}
                              download={d.fileName || 'document'}
                              title="Download file"
                              className="p-2 rounded-full text-zinc-500 hover:nx-accent-text hover:bg-violet-500/10"
                            >
                              <Download className="h-4 w-4" />
                            </a>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteAttachment(d.id, 'file')}
                              title="Delete file"
                              aria-label="Delete file"
                              className="p-2 rounded-full text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {activeSection === 'links' && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!linkUrl.trim()) return;
                      const url = linkUrl.trim().startsWith('http') ? linkUrl.trim() : `https://${linkUrl.trim()}`;
                      persist('nexus_col_links', setSavedLinks, [
                        { id: `lnk-${Date.now()}`, title: linkTitle.trim() || url, url, host: getHostname(url) },
                        ...savedLinks
                      ]);
                      setLinkTitle('');
                      setLinkUrl('');
                    }}
                    className="rounded-3xl border nx-card p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">Bookmark a Link</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={linkTitle}
                        onChange={(e) => setLinkTitle(e.target.value)}
                        placeholder="Label (optional)"
                        className="rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                      />
                      <input
                        type="text"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://..."
                        className="rounded-2xl border nx-subtle px-3.5 py-2 text-sm outline-none focus:border-[var(--nx-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={!linkUrl.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl nx-accent-bg text-xs font-medium disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Save Link
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {[...savedLinks, ...chatLinks].length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">No saved or shared web links yet.</p>
                    ) : (
                      [...savedLinks, ...chatLinks].map((l) => (
                        <div
                          key={l.id}
                          className="rounded-2xl border nx-card p-3.5 flex items-center justify-between gap-3"
                        >
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2.5 min-w-0 text-sm text-indigo-500 hover:underline"
                          >
                            <ExternalLink className="h-4 w-4 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate">{l.title || l.url}</div>
                              {l.host && (
                                <div className="text-[11px] nx-text-muted no-underline truncate">
                                  {l.host} · {l.fromChat ? (l.senderId === currentUser.id ? 'Sent in chat' : 'From partner') : 'Bookmarked'}
                                </div>
                              )}
                            </div>
                          </a>
                          {savedLinks.some((s) => s.id === l.id) && (
                            <button
                              type="button"
                              onClick={() =>
                                persist('nexus_col_links', setSavedLinks, savedLinks.filter((x) => x.id !== l.id))
                              }
                              className="p-1.5 rounded-full text-zinc-400 hover:text-rose-500 shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {activeSection === 'favourites' && (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!favText.trim()) return;
                      const text = favText.trim();
                      setFavText('');
                      try {
                        const res = await apiFetch('/api/messages/favourites', {
                          method: 'POST',
                          body: JSON.stringify({
                            text,
                            senderLabel: currentUser.displayName || currentUser.username
                          })
                        });
                        if (res.favourite) {
                          setFavourites((prev) => [res.favourite, ...prev]);
                          return;
                        }
                      } catch {}
                      persist('nexus_col_favourites', setFavourites, [
                        { id: `fav-${Date.now()}`, text, createdAt: Date.now() },
                        ...favourites
                      ]);
                    }}
                    className="rounded-3xl border nx-card p-5 flex gap-2.5"
                  >
                    <input
                      type="text"
                      value={favText}
                      onChange={(e) => setFavText(e.target.value)}
                      placeholder="Save a favourite quote or message..."
                      className="flex-1 rounded-2xl border nx-subtle px-3.5 py-2.5 text-sm outline-none focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={!favText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl nx-accent-bg text-xs font-medium disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" />
                      Save
                    </button>
                  </form>

                  <div className="space-y-2.5">
                    {favourites.length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">No favourite messages saved yet.</p>
                    ) : (
                      favourites.map((f) => (
                        <div
                          key={f.id}
                          className="rounded-2xl border nx-card p-4 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm leading-relaxed break-words">{f.text}</p>
                            {f.senderLabel && (
                              <p className="text-[11px] nx-text-muted">— {f.senderLabel}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!String(f.id).startsWith('fav-')) {
                                await apiFetch(`/api/messages/favourites/${f.id}`, { method: 'DELETE' }).catch(() => {});
                              }
                              persist('nexus_col_favourites', setFavourites, favourites.filter((x) => x.id !== f.id));
                            }}
                            className="p-1.5 rounded-full text-zinc-400 hover:text-rose-500 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {activeYtItem && (
        <div
          onClick={() => setActiveYtItem(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full rounded-3xl overflow-hidden bg-black border border-zinc-800 shadow-2xl ${
              activeYtItem.type === 'short' ? 'max-w-[360px]' : 'max-w-3xl'
            }`}
          >
            <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-white">
              <span className="text-xs font-semibold text-zinc-200">
                {activeYtItem.type === 'short' ? 'YouTube Short' : activeYtItem.type === 'playlist' ? 'YouTube Playlist' : 'YouTube Video'}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={activeYtItem.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-violet-400 hover:text-violet-300"
                >
                  Open on YouTube
                </a>
                <button
                  type="button"
                  onClick={() => setActiveYtItem(null)}
                  aria-label="Close player"
                  className="p-1.5 rounded-full bg-zinc-800 text-white hover:bg-zinc-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className={activeYtItem.type === 'short' ? 'aspect-[9/16] w-full' : 'aspect-video w-full'}>
              <iframe
                src={`${activeYtItem.embedUrl}${activeYtItem.embedUrl.includes('?') ? '&' : '?'}autoplay=1`}
                title="YouTube Player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl('')}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl('')}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img src={lightboxUrl} alt="Full size" className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
}
