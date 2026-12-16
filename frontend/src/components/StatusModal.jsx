import { useEffect, useRef, useState } from 'react';
import { X, ImagePlus, Type, Send, Eye, Trash2, ChevronLeft, ChevronRight, SmilePlus } from 'lucide-react';
import { apiFetch } from '../api/client.js';

const STATUS_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '🔥', '👏', '😍'];

const BG_OPTIONS = [
  { id: 'violet', label: 'Violet', className: 'bg-gradient-to-br from-violet-600 via-purple-700 to-indigo-800' },
  { id: 'emerald', label: 'Emerald', className: 'bg-gradient-to-br from-emerald-600 via-teal-700 to-cyan-800' },
  { id: 'rose', label: 'Rose', className: 'bg-gradient-to-br from-rose-500 via-pink-600 to-purple-700' },
  { id: 'midnight', label: 'Midnight', className: 'bg-gradient-to-br from-slate-800 via-blue-900 to-indigo-950' },
  { id: 'sunset', label: 'Sunset', className: 'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-600' },
  { id: 'dark', label: 'Obsidian', className: 'bg-gradient-to-br from-zinc-900 via-neutral-900 to-black' }
];

function getBgClass(bgId) {
  return (BG_OPTIONS.find((b) => b.id === bgId) || BG_OPTIONS[0]).className;
}

function compressStatusImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1440;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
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

function formatAgo(iso) {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  return `${hrs}h ago`;
}

export function StatusCreatorModal({ onPublish, onClose }) {
  const [mode, setMode] = useState('text'); // 'text' | 'image'
  const [textContent, setTextContent] = useState('');
  const [bgColor, setBgColor] = useState('violet');
  const [photo, setPhoto] = useState(null);
  const [caption, setCaption] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressStatusImage(file);
      setPhoto(compressed);
      setMode('image');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (mode === 'text' && !textContent.trim()) {
      setError('Type something for your status.');
      return;
    }
    if (mode === 'image' && !photo) {
      setError('Choose a photo first.');
      return;
    }

    setSubmitting(true);
    try {
      await onPublish(
        mode === 'text'
          ? { statusType: 'text', textContent: textContent.trim(), bgColor }
          : {
              statusType: 'image',
              mimeType: photo.mimeType,
              imageBase64: photo.imageBase64,
              caption: caption.trim()
            }
      );
      onClose();
    } catch (err) {
      setError(err.message || 'Could not post status.');
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 text-white overflow-hidden shadow-2xl animate-modal-in"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
          <span className="text-sm font-semibold">New 24h Status</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                mode === 'text' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              Text
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                mode === 'image' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Photo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 ml-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <form onSubmit={handleSubmit}>
          {mode === 'text' ? (
            <div className={`h-72 p-6 flex flex-col justify-between ${getBgClass(bgColor)}`}>
              <textarea
                rows={4}
                maxLength={400}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="What's going on right now?"
                className="w-full flex-1 bg-transparent text-white placeholder-white/60 text-center text-lg font-medium outline-none resize-none flex items-center justify-center pt-10"
              />
              <div className="flex items-center justify-center gap-2">
                {BG_OPTIONS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBgColor(b.id)}
                    title={b.label}
                    className={`h-6 w-6 rounded-full border-2 ${b.className} ${
                      bgColor === b.id ? 'border-white scale-110' : 'border-white/40'
                    } transition-transform`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-black flex flex-col">
              {photo ? (
                <img
                  src={photo.previewUrl}
                  alt="Status preview"
                  className="h-72 w-full object-contain"
                />
              ) : (
                <div className="h-72 flex flex-col items-center justify-center gap-2 text-zinc-400">
                  <ImagePlus className="h-8 w-8" />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="text-xs text-violet-400 hover:underline"
                  >
                    Select a photo
                  </button>
                </div>
              )}
              <div className="p-3 bg-zinc-900 border-t border-zinc-800">
                <input
                  type="text"
                  maxLength={250}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption..."
                  className="w-full bg-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-400 outline-none"
                />
              </div>
            </div>
          )}

          {error && <p className="px-4 pt-2 text-xs text-rose-400">{error}</p>}

          <div className="p-3 bg-zinc-950 flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-500">Disappears automatically after 24 hours</span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Posting...' : 'Share Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function StatusViewerModal({
  stories = [],
  authorName,
  isMine,
  onMarkViewed,
  onDeleteStory,
  onClose
}) {
  const [index, setIndex] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyNotice, setReplyNotice] = useState('');
  const [localReactions, setLocalReactions] = useState({});
  const [floatingEmoji, setFloatingEmoji] = useState(null);
  const [paused, setPaused] = useState(false);
  const current = stories[index];

  useEffect(() => {
    if (!current) {
      onClose();
      return;
    }
    if (!isMine && !current.viewedByPartnerAt) {
      onMarkViewed(current.id);
    }
  }, [current, isMine, onMarkViewed, onClose]);

  useEffect(() => {
    if (!current || paused || replyText.trim()) return undefined;
    const timer = setTimeout(() => {
      if (index < stories.length - 1) {
        setIndex((i) => i + 1);
      } else {
        onClose();
      }
    }, 6500);
    return () => clearTimeout(timer);
  }, [index, stories.length, current, onClose, paused, replyText]);

  const activeReaction = current
    ? (localReactions[current.id] !== undefined ? localReactions[current.id] : current.partnerReaction || null)
    : null;

  const handleReact = async (emoji) => {
    if (!current || isMine) return;
    const nextEmoji = activeReaction === emoji ? null : emoji;
    setLocalReactions((prev) => ({ ...prev, [current.id]: nextEmoji }));
    if (nextEmoji) {
      setFloatingEmoji({ emoji: nextEmoji, key: Date.now() });
      setTimeout(() => setFloatingEmoji(null), 1100);
    }
    try {
      await apiFetch(`/api/status/stories/${current.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji: nextEmoji || '' })
      });
    } catch {}
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || !current || sendingReply) return;
    setSendingReply(true);
    try {
      const snippet = current.statusType === 'text'
        ? (current.textContent || '').slice(0, 60)
        : (current.caption || 'Photo status').slice(0, 60);
      const clientMessageId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          body: `↩️ Replied to status ("${snippet}"): ${clean}`,
          clientMessageId
        })
      });
      setReplyText('');
      setReplyNotice('Reply sent!');
      setTimeout(() => setReplyNotice(''), 2000);
    } catch {
      setReplyNotice('Could not send reply.');
      setTimeout(() => setReplyNotice(''), 2200);
    } finally {
      setSendingReply(false);
    }
  };

  if (!current) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col animate-fade-in">
      {/* Progress bars */}
      <div className="px-3 pt-3 pb-2 flex gap-1.5 z-20">
        {stories.map((s, i) => (
          <div key={s.id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
            <div
              className={`h-full rounded-full bg-white transition-all duration-300 ${
                i < index ? 'w-full' : i === index ? 'w-full opacity-95' : 'w-0'
              }`}
            />
          </div>
        ))}
      </div>

      {/* Top bar */}
      <div className="px-4 py-1 flex items-center justify-between text-white z-20">
        <div>
          <div className="text-sm font-semibold">{isMine ? 'My Status' : authorName}</div>
          <div className="text-[11px] text-white/70">{formatAgo(current.createdAt)}</div>
        </div>
        <div className="flex items-center gap-2">
          {isMine && (
            <button
              type="button"
              onClick={async () => {
                await onDeleteStory(current.id);
                if (stories.length <= 1) onClose();
                else setIndex((i) => Math.max(0, i - 1));
              }}
              className="p-2 rounded-full bg-white/10 hover:bg-rose-500/80 transition-colors"
              title="Delete status"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Story content */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        {current.statusType === 'text' ? (
          <div className={`w-full h-full flex items-center justify-center p-8 ${getBgClass(current.bgColor)}`}>
            <p className="text-white text-xl sm:text-2xl font-semibold text-center max-w-lg whitespace-pre-wrap">
              {current.textContent}
            </p>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-black relative">
            <img
              src={current.imageUrl}
              alt={current.caption || 'Status'}
              className="max-h-full max-w-full object-contain"
            />
            {current.caption && (
              <div className="absolute bottom-14 inset-x-4 text-center">
                <span className="inline-block px-4 py-2 rounded-2xl bg-black/65 backdrop-blur-sm text-white text-sm">
                  {current.caption}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Left / Right navigation tap zones */}
        {index > 0 && (
          <button
            type="button"
            onClick={() => setIndex((i) => i - 1)}
            className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 text-white hover:bg-black/70 z-20"
            aria-label="Previous status"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (index < stories.length - 1) setIndex((i) => i + 1);
            else onClose();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 text-white hover:bg-black/70 z-20"
          aria-label="Next status"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Floating reaction burst */}
      {floatingEmoji && (
        <div
          key={floatingEmoji.key}
          className="pointer-events-none fixed inset-x-0 bottom-36 flex justify-center z-40 animate-bounce"
        >
          <span className="text-5xl drop-shadow-[0_8px_20px_rgba(0,0,0,0.65)]">
            {floatingEmoji.emoji}
          </span>
        </div>
      )}

      {/* Footer: WhatsApp-style Reaction Panel (partner) or Seen + Reaction badge (mine) */}
      {isMine ? (
        <div className="px-4 py-3 bg-black/80 text-white/85 text-xs flex items-center justify-center gap-2.5 z-20">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5" />
            {current.viewedByPartnerAt
              ? `Seen ${formatAgo(current.viewedByPartnerAt)}`
              : 'Not seen yet'}
          </span>
          {current.partnerReaction && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-white font-semibold">
              <span>Reacted</span>
              <span className="text-sm leading-none">{current.partnerReaction}</span>
            </span>
          )}
        </div>
      ) : (
        <div
          className="px-3 sm:px-4 pt-2 pb-4 bg-gradient-to-t from-black via-black/85 to-transparent z-20 space-y-2.5"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
        >
          <div className="max-w-md mx-auto flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15">
            {STATUS_REACTIONS.map((emoji) => {
              const selected = activeReaction === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleReact(emoji)}
                  className={`h-9 w-9 rounded-full flex items-center justify-center text-xl transition-transform hover:scale-125 active:scale-95 ${
                    selected ? 'bg-white/25 ring-2 ring-emerald-400 scale-110' : 'hover:bg-white/10'
                  }`}
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSendReply} className="max-w-md mx-auto flex items-center gap-2">
            <div className="relative flex-1">
              <SmilePlus className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={replyText}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={replyNotice || `Reply to ${authorName || 'status'}...`}
                className="w-full rounded-full bg-white/10 backdrop-blur-md border border-white/15 pl-10 pr-4 py-2 text-xs sm:text-sm text-white placeholder:text-white/50 outline-none focus:border-emerald-400"
              />
            </div>
            <button
              type="submit"
              disabled={sendingReply || !replyText.trim()}
              className="h-9 w-9 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow-md disabled:opacity-40 shrink-0"
              aria-label="Send reply"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
