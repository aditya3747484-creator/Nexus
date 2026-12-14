import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getApiBase } from '../utils/serverConfig.js';
import { ImagePlus, Plus, Trash2, X, Calendar, Heart, Play, Pause, ChevronLeft, ChevronRight } from 'lucide-react';
import { apiFetch } from '../api/client.js';

function compressMemoryPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve({
        previewUrl: dataUrl,
        mimeType: 'image/jpeg',
        imageBase64: dataUrl.split(',')[1]
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file.'));
    };
    img.src = objectUrl;
  });
}

export default function MemoriesView({ currentUser }) {
  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [slideshowOpen, setSlideshowOpen] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [slidePlaying, setSlidePlaying] = useState(true);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [memoryDate, setMemoryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    apiFetch('/api/space/memories')
      .then((res) => setMemories(res.memories || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    const socket = io(getApiBase() || '/', { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('space:memory_created', ({ memory }) => {
      setMemories((prev) => (prev.some((m) => m.id === memory.id) ? prev : [memory, ...prev]));
    });
    socket.on('space:memory_deleted', ({ id }) => {
      setMemories((prev) => prev.filter((m) => m.id !== id));
    });
    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    if (!slideshowOpen || !slidePlaying || memories.length <= 1) return undefined;
    const t = setInterval(() => {
      setSlideIdx((i) => (i + 1) % memories.length);
    }, 4000);
    return () => clearInterval(t);
  }, [slideshowOpen, slidePlaying, memories.length]);

  useEffect(() => {
    if (!slideshowOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSlideshowOpen(false);
      else if (e.key === 'ArrowRight') setSlideIdx((i) => (i + 1) % Math.max(1, memories.length));
      else if (e.key === 'ArrowLeft') setSlideIdx((i) => (i - 1 + Math.max(1, memories.length)) % Math.max(1, memories.length));
      else if (e.key === ' ') { e.preventDefault(); setSlidePlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slideshowOpen, memories.length]);

  const handleFileChange = async (file) => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressMemoryPhoto(file);
      setPhoto(compressed);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || !photo || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch('/api/space/memories', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          caption: caption.trim(),
          memoryDate,
          mimeType: photo.mimeType,
          imageBase64: photo.imageBase64
        })
      });
      setMemories((prev) => (prev.some((m) => m.id === res.memory.id) ? prev : [res.memory, ...prev]));
      setTitle('');
      setCaption('');
      setPhoto(null);
      setShowAdd(false);
    } catch (err) {
      setError(err.message || 'Could not save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiFetch(`/api/space/memories/${id}`, { method: 'DELETE' });
      setMemories((prev) => prev.filter((m) => m.id !== id));
      if (lightbox?.id === id) setLightbox(null);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex-1 overflow-y-auto nx-bg px-4 sm:px-6 py-5">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Heart className="h-5 w-5 text-pink-500" />
              Our Memories
            </h1>
            <p className="text-xs nx-text-muted">
              A shared timeline of your favorite moments together
            </p>
          </div>
          <div className="flex items-center gap-2">
            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSlideIdx(0);
                  setSlidePlaying(true);
                  setSlideshowOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-semibold"
              >
                <Play className="h-3.5 w-3.5 nx-accent-text" />
                Slideshow
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-semibold shadow-sm hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              Add Memory
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-16 text-xs text-zinc-500">Loading memories...</div>
        ) : memories.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800 nx-card p-12 text-center space-y-2">
            <p className="text-sm font-medium">No memories saved yet</p>
            <p className="text-xs nx-text-muted">
              Add your first photo memory together to start your timeline.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {memories.map((m) => (
              <div
                key={m.id}
                onClick={() => setLightbox(m)}
                className="group cursor-pointer rounded-3xl border nx-card overflow-hidden shadow-sm hover:shadow-md transition-all animate-msg-in"
              >
                <div className="aspect-[4/3] bg-zinc-900 overflow-hidden relative">
                  <img
                    src={m.imageUrl}
                    alt={m.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {m.createdBy === currentUser.id && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(m.id);
                      }}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition-all"
                      title="Delete memory"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="text-sm font-semibold truncate">{m.title}</div>
                  {m.caption && (
                    <p className="text-xs nx-text-muted line-clamp-2">{m.caption}</p>
                  )}
                  <div className="pt-1 flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {new Date(m.memoryDate).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      })}
                    </span>
                    <span>by {m.authorName}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Memory Modal */}
      {showAdd && (
        <div
          onClick={() => setShowAdd(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl nx-card border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-3 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Add a New Memory</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                handleFileChange(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full h-44 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 overflow-hidden flex flex-col items-center justify-center gap-2 nx-subtle hover:border-violet-500 transition-colors"
            >
              {photo ? (
                <img src={photo.previewUrl} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <>
                  <ImagePlus className="h-7 w-7 nx-accent-text" />
                  <span className="text-xs text-zinc-500">Tap to choose a photo</span>
                </>
              )}
            </button>

            <input
              type="text"
              maxLength={140}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Our first sunset 💜)"
              className="w-full rounded-xl border nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
            />

            <input
              type="date"
              value={memoryDate}
              onChange={(e) => setMemoryDate(e.target.value)}
              className="w-full rounded-xl border nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
            />

            <textarea
              rows={2}
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Optional note about this moment..."
              className="w-full rounded-xl border nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)] resize-none"
            />

            {error && <p className="text-xs text-rose-500">{error}</p>}

            <button
              type="submit"
              disabled={!title.trim() || !photo || saving}
              className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Memory'}
            </button>
          </form>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-3xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl"
          >
            <img
              src={lightbox.imageUrl}
              alt={lightbox.title}
              className="w-full max-h-[65vh] object-contain bg-black"
            />
            <div className="p-4 text-white flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-sm">{lightbox.title}</h3>
                {lightbox.caption && <p className="text-xs text-zinc-400 mt-1">{lightbox.caption}</p>}
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  {new Date(lightbox.memoryDate).toLocaleDateString([], {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric'
                  })}{' '}
                  · Added by {lightbox.authorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {slideshowOpen && memories.length > 0 && (() => {
        const cur = memories[slideIdx % memories.length];
        return (
          <div className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-6">
            <div className="flex items-center justify-between text-white">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Heart className="h-4 w-4 text-pink-500" />
                <span>Memories Slideshow · {(slideIdx % memories.length) + 1} / {memories.length}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSlidePlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium"
                >
                  {slidePlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{slidePlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSlideshowOpen(false)}
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20"
                  aria-label="Close slideshow"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex-1 flex items-center justify-center my-4 overflow-hidden">
              <button
                type="button"
                onClick={() => setSlideIdx((i) => (i - 1 + memories.length) % memories.length)}
                className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <img
                key={cur.id}
                src={cur.imageUrl}
                alt={cur.title}
                className="max-h-[72vh] max-w-full rounded-2xl object-contain shadow-2xl transition-all duration-500"
              />

              <button
                type="button"
                onClick={() => setSlideIdx((i) => (i + 1) % memories.length)}
                className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white"
                aria-label="Next slide"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="text-center text-white space-y-1 max-w-xl mx-auto">
              <h3 className="text-base font-bold">{cur.title}</h3>
              {cur.caption && <p className="text-xs text-zinc-300">{cur.caption}</p>}
              <p className="text-[11px] text-zinc-400">
                {new Date(cur.memoryDate).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })} · Added by {cur.authorName}
              </p>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
