import { useEffect, useState } from 'react';
import {
  Music,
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
  X
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CollectionsView({ currentUser }) {
  const [activeSection, setActiveSection] = useState(null); // null | 'playlist' | 'photos' | 'favourites' | 'links' | 'files'
  const [photos, setPhotos] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [chatLinks, setChatLinks] = useState([]);
  const [lightboxUrl, setLightboxUrl] = useState('');

  const [playlist, setPlaylist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nexus_col_playlist') || '[]');
    } catch {
      return [];
    }
  });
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

  const [songTitle, setSongTitle] = useState('');
  const [songUrl, setSongUrl] = useState('');
  const [favText, setFavText] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  useEffect(() => {
    apiFetch('/api/messages/media')
      .then((res) => {
        setPhotos(res.photos || []);
        setDocuments(res.documents || []);
      })
      .catch(() => {});

    apiFetch('/api/messages?limit=100')
      .then((res) => {
        const extracted = [];
        const regex = /https?:\/\/[^\s<]+/gi;
        for (const m of res.messages || []) {
          if (!m.body || m.isDeleted) continue;
          const matches = m.body.match(regex) || [];
          for (const url of matches) {
            extracted.push({ id: `${m.id}-${url}`, url, senderId: m.senderId, createdAt: m.createdAt });
          }
        }
        setChatLinks(extracted.reverse());
      })
      .catch(() => {});
  }, []);

  const persist = (key, setter, next) => {
    setter(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const cards = [
    {
      id: 'photos',
      title: 'Saved Photos',
      desc: 'All photos shared in your chat',
      icon: ImageIcon,
      badge: photos.length > 0 ? `${photos.length}` : null
    },
    {
      id: 'files',
      title: 'Shared Files',
      desc: 'PDFs and documents from your chat',
      icon: FileText,
      badge: documents.length > 0 ? `${documents.length}` : null
    },
    {
      id: 'links',
      title: 'Saved Links',
      desc: 'Links from chat & bookmarked URLs',
      icon: Link2,
      badge: chatLinks.length + savedLinks.length > 0 ? `${chatLinks.length + savedLinks.length}` : null
    },
    {
      id: 'favourites',
      title: 'Favourite Messages',
      desc: 'Special quotes & messages you want to keep',
      icon: Star,
      badge: favourites.length > 0 ? `${favourites.length}` : null
    },
    {
      id: 'playlist',
      title: 'Playlist',
      desc: 'Songs & tracks you share together',
      icon: Music,
      badge: playlist.length > 0 ? `${playlist.length}` : null
    }
  ];

  const activeMeta = cards.find((c) => c.id === activeSection);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Collections</h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Your shared photos, files, links, favourites &amp; songs ♡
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
                    className="group text-left rounded-3xl border border-zinc-200/90 dark:border-violet-900/40 bg-white dark:bg-[#12101e] hover:border-violet-500/60 hover:bg-violet-50/40 dark:hover:bg-[#18142b] p-5 sm:p-6 shadow-xs hover:shadow-lg hover:shadow-violet-950/20 transition-all flex flex-col justify-between gap-5 min-h-[168px]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-500/15 border border-violet-500/25 text-violet-600 dark:text-violet-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Icon className="h-7 w-7" />
                      </div>
                      {card.badge && (
                        <span className="px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300 text-xs font-medium">
                          {card.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{card.title}</h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0 group-hover:bg-violet-600 group-hover:text-white transition-colors">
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
          <div className="shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-4 py-3">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:text-violet-500 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs text-zinc-400 hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="max-w-4xl mx-auto space-y-5">
              {activeSection === 'photos' && (
                photos.length === 0 ? (
                  <p className="text-center py-12 text-xs text-zinc-500">No photos shared in chat yet.</p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                    {photos.map((p) => {
                      const url = `/api/messages/attachments/${p.id}`;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setLightboxUrl(url)}
                          className="aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 hover:ring-2 hover:ring-violet-500 transition-all"
                        >
                          <img src={url} alt="Shared" loading="lazy" className="h-full w-full object-cover" />
                        </button>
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
                    {documents.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="h-6 w-6 text-violet-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{d.fileName || 'Document'}</p>
                            <p className="text-xs text-zinc-500">
                              {formatBytes(d.sizeBytes)} · {d.senderId === currentUser.id ? 'You' : 'Partner'}
                            </p>
                          </div>
                        </div>
                        <a
                          href={`/api/messages/attachments/${d.id}?download=1`}
                          download={d.fileName || 'document'}
                          className="p-2 rounded-full text-zinc-500 hover:text-violet-500 hover:bg-violet-500/10 shrink-0"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                      </div>
                    ))}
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
                        { id: `lnk-${Date.now()}`, title: linkTitle.trim() || url, url },
                        ...savedLinks
                      ]);
                      setLinkTitle('');
                      setLinkUrl('');
                    }}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">Bookmark a Link</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={linkTitle}
                        onChange={(e) => setLinkTitle(e.target.value)}
                        placeholder="Label (optional)"
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://..."
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        disabled={!linkUrl.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Save Link
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {[...savedLinks, ...chatLinks].length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">No saved or shared links yet.</p>
                    ) : (
                      [...savedLinks, ...chatLinks].map((l) => (
                        <div
                          key={l.id}
                          className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-3.5 flex items-center justify-between gap-3"
                        >
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2.5 min-w-0 text-sm text-indigo-500 hover:underline"
                          >
                            <ExternalLink className="h-4 w-4 shrink-0" />
                            <span className="truncate">{l.title || l.url}</span>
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
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!favText.trim()) return;
                      persist('nexus_col_favourites', setFavourites, [
                        { id: `fav-${Date.now()}`, text: favText.trim(), createdAt: Date.now() },
                        ...favourites
                      ]);
                      setFavText('');
                    }}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 flex gap-2.5"
                  >
                    <input
                      type="text"
                      value={favText}
                      onChange={(e) => setFavText(e.target.value)}
                      placeholder="Save a favourite quote or message..."
                      className="flex-1 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
                    />
                    <button
                      type="submit"
                      disabled={!favText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium disabled:opacity-50"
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
                          className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 flex items-start justify-between gap-3"
                        >
                          <p className="text-sm leading-relaxed">{f.text}</p>
                          <button
                            type="button"
                            onClick={() =>
                              persist('nexus_col_favourites', setFavourites, favourites.filter((x) => x.id !== f.id))
                            }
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

              {activeSection === 'playlist' && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!songTitle.trim()) return;
                      const url = songUrl.trim()
                        ? songUrl.trim().startsWith('http')
                          ? songUrl.trim()
                          : `https://${songUrl.trim()}`
                        : '';
                      persist('nexus_col_playlist', setPlaylist, [
                        { id: `song-${Date.now()}`, title: songTitle.trim(), url },
                        ...playlist
                      ]);
                      setSongTitle('');
                      setSongUrl('');
                    }}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">Add Song to Playlist</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={songTitle}
                        onChange={(e) => setSongTitle(e.target.value)}
                        placeholder="Song & Artist..."
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={songUrl}
                        onChange={(e) => setSongUrl(e.target.value)}
                        placeholder="YouTube / Spotify link (optional)"
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        disabled={!songTitle.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Add Song
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {playlist.length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">Your shared playlist is empty.</p>
                    ) : (
                      playlist.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-10 w-10 rounded-xl bg-violet-500/15 text-violet-500 flex items-center justify-center shrink-0">
                              <Music className="h-5 w-5" />
                            </div>
                            <span className="text-sm font-medium truncate">{s.title}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {s.url && (
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 rounded-full text-indigo-500 hover:bg-indigo-500/10"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                persist('nexus_col_playlist', setPlaylist, playlist.filter((x) => x.id !== s.id))
                              }
                              className="p-2 rounded-full text-zinc-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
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
