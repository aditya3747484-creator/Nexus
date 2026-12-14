import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { BookOpen, Plus, Trash2, X, Calendar } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from '../utils/e2ee.js';

export default function JournalView({ currentUser }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCompose, setShowCompose] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [moodTag, setMoodTag] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [e2eeState, setE2eeState] = useState({ key: null, enabled: false });
  const [decryptedContents, setDecryptedContents] = useState({});

  useEffect(() => {
    loadE2eeState(currentUser.id).then(setE2eeState);
  }, [currentUser.id]);

  useEffect(() => {
    let cancelled = false;
    async function decryptEntries() {
      const next = {};
      for (const e of entries) {
        if (e.content && isEncryptedPayload(e.content)) {
          const res = await decryptText(e.content, e2eeState.key);
          next[e.id] = res.text;
        }
      }
      if (!cancelled) setDecryptedContents(next);
    }
    decryptEntries();
    return () => {
      cancelled = true;
    };
  }, [entries, e2eeState.key]);

  useEffect(() => {
    apiFetch('/api/space/journal')
      .then((res) => setEntries(res.entries || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('space:journal_created', ({ entry }) => {
      setEntries((prev) => (prev.some((e) => e.id === entry.id) ? prev : [entry, ...prev]));
    });
    socket.on('space:journal_deleted', ({ id }) => {
      setEntries((prev) => prev.filter((e) => e.id !== id));
    });
    return () => socket.disconnect();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || !content.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const rawContent = content.trim();
      const outboundContent =
        e2eeState.enabled && e2eeState.key
          ? await encryptText(rawContent, e2eeState.key)
          : rawContent;
      const res = await apiFetch('/api/space/journal', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          content: outboundContent,
          moodTag: moodTag.trim(),
          entryDate
        })
      });
      setEntries((prev) => (prev.some((item) => item.id === res.entry.id) ? prev : [res.entry, ...prev]));
      setTitle('');
      setContent('');
      setMoodTag('');
      setShowCompose(false);
    } catch (err) {
      setError(err.message || 'Could not save journal entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiFetch(`/api/space/journal/${id}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((e) => e.id !== id));
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-zinc-50 dark:bg-[#090910] px-4 sm:px-6 py-5">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-500" />
              Shared Journal
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              A private space for your thoughts, letters, and daily reflections
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCompose(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-semibold shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            New Entry
          </button>
        </div>

        {loading ? (
          <div className="text-center py-16 text-xs text-zinc-500">Loading journal...</div>
        ) : entries.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#12111c] p-12 text-center space-y-2">
            <p className="text-sm font-medium">Your journal is empty</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Write your first shared journal entry to keep memories and thoughts together.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {entries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 shadow-sm space-y-2.5 animate-msg-in"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">{entry.title}</h2>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(entry.entryDate).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                      <span>·</span>
                      <span>{entry.authorName}</span>
                      {entry.moodTag && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-300 font-medium">
                          {entry.moodTag}
                        </span>
                      )}
                    </div>
                  </div>
                  {entry.authorId === currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleDelete(entry.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      title="Delete entry"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <p className="text-xs sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                  {decryptedContents[entry.id] ?? entry.content}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>

      {showCompose && (
        <div
          onClick={() => setShowCompose(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#12111c] border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-3 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Write Journal Entry</h3>
              <button
                type="button"
                onClick={() => setShowCompose(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              maxLength={160}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Entry title..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500"
              />
              <input
                type="text"
                maxLength={40}
                value={moodTag}
                onChange={(e) => setMoodTag(e.target.value)}
                placeholder="Mood tag (e.g. Grateful 💜)"
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500"
              />
            </div>

            <textarea
              rows={6}
              required
              maxLength={10000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write whatever is on your mind..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500 resize-none"
            />

            {error && <p className="text-xs text-rose-500">{error}</p>}

            <button
              type="submit"
              disabled={!title.trim() || !content.trim() || saving}
              className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Publish Entry'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
