import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { getApiBase } from '../utils/serverConfig.js';
import {
  Sparkles,
  Pin,
  Clock,
  X,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Image,
  BookOpen,
  ShieldCheck,
  Send,
  Plus
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import ChatView from './ChatView.jsx';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';

const MOOD_PRESETS = [
  { emoji: '😊', label: 'Happy' },
  { emoji: '💜', label: 'Missing you' },
  { emoji: '📚', label: 'Studying' },
  { emoji: '☕', label: 'Chill' },
  { emoji: '😴', label: 'Tired' },
  { emoji: '✨', label: 'Excited' },
  { emoji: '🎧', label: 'Vibing' },
  { emoji: '💼', label: 'Busy' }
];

const EXPIRY_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
  { label: '12h', minutes: 720 },
  { label: 'Keep', minutes: null }
];

export default function HomeDashboard({ currentUser, onNavigate }) {
  const [partner, setPartner] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [partnerStatus, setPartnerStatus] = useState(null);

  const [noteInput, setNoteInput] = useState('');
  const [noteExpiry, setNoteExpiry] = useState(240);
  const [savingMood, setSavingMood] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [myStories, setMyStories] = useState([]);
  const [partnerStories, setPartnerStories] = useState([]);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewerTarget, setViewerTarget] = useState(null); // 'mine' | 'partner' | null
  const [latestMemory, setLatestMemory] = useState(null);
  const [latestJournal, setLatestJournal] = useState(null);

  const loadLiveStatus = useCallback(async () => {
    try {
      const [partnerRes, liveRes, storiesRes, memRes, jourRes] = await Promise.all([
        apiFetch('/api/messages/partner'),
        apiFetch('/api/status/live'),
        apiFetch('/api/status/stories').catch(() => ({ mine: [], partner: [] })),
        apiFetch('/api/space/memories').catch(() => ({ memories: [] })),
        apiFetch('/api/space/journal').catch(() => ({ entries: [] }))
      ]);
      setPartner(partnerRes.partner || null);
      setMyStatus(liveRes.mine || null);
      setPartnerStatus(liveRes.partner || null);
      setMyStories(storiesRes.mine || []);
      setPartnerStories(storiesRes.partner || []);
      setLatestMemory((memRes.memories || [])[0] || null);
      setLatestJournal((jourRes.entries || [])[0] || null);
      if (liveRes.mine?.floatingNote) {
        setNoteInput(liveRes.mine.floatingNote);
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    loadLiveStatus();
  }, [loadLiveStatus]);

  useEffect(() => {
    const socket = io(getApiBase() || '/', {
      withCredentials: true,
      transports: ['websocket', 'polling']
    });

    socket.on('status:live_updated', ({ userId, status }) => {
      if (userId === currentUser.id) {
        setMyStatus(status);
      } else {
        setPartnerStatus(status);
      }
    });

    socket.on('status:story_created', ({ story }) => {
      if (story.userId === currentUser.id) {
        setMyStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      } else {
        setPartnerStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      }
    });

    socket.on('status:story_reacted', ({ storyId, partnerReaction, partnerReactedAt, viewedByPartnerAt }) => {
      const patch = (s) => (s.id === storyId ? { ...s, partnerReaction, partnerReactedAt, viewedByPartnerAt: viewedByPartnerAt || s.viewedByPartnerAt } : s);
      setMyStories((prev) => prev.map(patch));
      setPartnerStories((prev) => prev.map(patch));
    });
    socket.on('status:story_viewed', ({ storyId, viewedByPartnerAt }) => {
      setMyStories((prev) =>
        prev.map((s) => (s.id === storyId ? { ...s, viewedByPartnerAt } : s))
      );
    });

    socket.on('status:story_deleted', ({ storyId, userId }) => {
      if (userId === currentUser.id) {
        setMyStories((prev) => prev.filter((s) => s.id !== storyId));
      } else {
        setPartnerStories((prev) => prev.filter((s) => s.id !== storyId));
      }
    });

    socket.on('space:memory_created', ({ memory }) => setLatestMemory(memory));
    socket.on('space:journal_created', ({ entry }) => setLatestJournal(entry));

    return () => {
      socket.disconnect();
    };
  }, [currentUser.id]);

  const handleSelectMood = async (emoji, label) => {
    setSavingMood(true);
    try {
      const res = await apiFetch('/api/status/mood', {
        method: 'PUT',
        body: JSON.stringify({ moodEmoji: emoji, moodLabel: label })
      });
      setMyStatus(res.status);
      setShowMoodPicker(false);
    } finally {
      setSavingMood(false);
    }
  };

  const handleSaveFloatingNote = async (e) => {
    e.preventDefault();
    setSavingNote(true);
    try {
      const res = await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({
          floatingNote: noteInput.trim(),
          expiresInMinutes: noteExpiry
        })
      });
      setMyStatus(res.status);
    } finally {
      setSavingNote(false);
    }
  };

  const handleClearFloatingNote = async () => {
    setSavingNote(true);
    try {
      const res = await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({ floatingNote: '', expiresInMinutes: null })
      });
      setMyStatus(res.status);
      setNoteInput('');
    } finally {
      setSavingNote(false);
    }
  };

  const handlePublishStory = async (payload) => {
    const res = await apiFetch('/api/status/stories', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setMyStories((prev) => (prev.some((s) => s.id === res.story.id) ? prev : [...prev, res.story]));
  };

  const handleMarkStoryViewed = useCallback(async (storyId) => {
    try {
      const res = await apiFetch(`/api/status/stories/${storyId}/view`, { method: 'POST' });
      setPartnerStories((prev) =>
        prev.map((s) => (s.id === storyId ? { ...s, viewedByPartnerAt: res.viewedByPartnerAt } : s))
      );
    } catch {
      // Ignore
    }
  }, []);

  const handleDeleteStory = async (storyId) => {
    await apiFetch(`/api/status/stories/${storyId}`, { method: 'DELETE' });
    setMyStories((prev) => prev.filter((s) => s.id !== storyId));
  };

  const partnerFloatingBanner = partnerStatus?.floatingNote
    ? {
        displayName: partner?.displayName || 'Partner',
        text: partnerStatus.floatingNote
      }
    : null;

  return (
    <div className="flex-1 overflow-y-auto bg-zinc-50 dark:bg-[#090910] px-3 sm:px-6 py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* 24-Hour Status Bar (WhatsApp-style) */}
        <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] px-4 py-3 shadow-sm flex items-center gap-4 overflow-x-auto">
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (myStories.length > 0) setViewerTarget('mine');
                  else setShowStatusCreator(true);
                }}
                className={`h-12 w-12 rounded-full p-0.5 transition-transform active:scale-95 ${
                  myStories.length > 0
                    ? 'bg-gradient-to-tr from-violet-500 via-fuchsia-500 to-indigo-500'
                    : 'bg-zinc-200 dark:bg-zinc-800'
                }`}
              >
                <div className="h-full w-full rounded-full bg-white dark:bg-[#12111c] p-0.5 flex items-center justify-center overflow-hidden">
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.displayName}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-xs font-bold text-violet-600 dark:text-violet-300">
                      {currentUser.displayName?.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setShowStatusCreator(true)}
                title="Add 24h status"
                className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-violet-600 text-white border-2 border-white dark:border-[#12111c] flex items-center justify-center hover:bg-violet-500"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <div className="text-xs">
              <div className="font-semibold">My Status</div>
              <button
                type="button"
                onClick={() => setShowStatusCreator(true)}
                className="text-[11px] text-violet-500 hover:underline"
              >
                {myStories.length > 0 ? `${myStories.length} active · Add` : 'Tap to add update'}
              </button>
            </div>
          </div>

          {partner && (
            <>
              <div className="h-8 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0" />
              <button
                type="button"
                disabled={partnerStories.length === 0}
                onClick={() => setViewerTarget('partner')}
                className="flex items-center gap-3 shrink-0 text-left disabled:opacity-60"
              >
                <div
                  className={`h-12 w-12 rounded-full p-0.5 ${
                    partnerStories.some((s) => !s.viewedByPartnerAt)
                      ? 'bg-gradient-to-tr from-emerald-400 via-teal-500 to-indigo-500'
                      : partnerStories.length > 0
                      ? 'bg-zinc-400 dark:bg-zinc-600'
                      : 'bg-zinc-200 dark:bg-zinc-800'
                  }`}
                >
                  <div className="h-full w-full rounded-full bg-white dark:bg-[#12111c] p-0.5 flex items-center justify-center overflow-hidden">
                    {partner.avatarUrl ? (
                      <img
                        src={partner.avatarUrl}
                        alt={partner.displayName}
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300">
                        {partner.displayName?.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-xs">
                  <div className="font-semibold">{partner.displayName}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {partnerStories.length > 0
                      ? `${partnerStories.length} update${partnerStories.length > 1 ? 's' : ''} · Tap to view`
                      : 'No active status'}
                  </div>
                </div>
              </button>
            </>
          )}
        </div>

        {/* Top Row: Greeting + Moods + Floating Busy Note */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Mood & Live Presence Card */}
          <div className="lg:col-span-5 rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Welcome back</p>
                <h2 className="text-base font-semibold truncate text-zinc-900 dark:text-zinc-100">
                  {currentUser.displayName}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setShowMoodPicker((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/20 hover:bg-violet-500/20 transition-colors shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {myStatus?.moodEmoji
                  ? `${myStatus.moodEmoji} ${myStatus.moodLabel}`
                  : 'Set Mood'}
              </button>
            </div>

            {showMoodPicker && (
              <div className="flex flex-wrap gap-1.5 pt-1 animate-msg-in">
                {MOOD_PRESETS.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    disabled={savingMood}
                    onClick={() => handleSelectMood(m.emoji, m.label)}
                    className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                      myStatus?.moodLabel === m.label
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-zinc-100 dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700 hover:border-violet-400'
                    }`}
                  >
                    {m.emoji} {m.label}
                  </button>
                ))}
                {myStatus?.moodLabel && (
                  <button
                    type="button"
                    disabled={savingMood}
                    onClick={() => handleSelectMood('', '')}
                    className="px-2.5 py-1 rounded-full text-xs text-rose-500 hover:bg-rose-500/10"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {/* Partner Mood Strip */}
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-xs">
              <span className="text-zinc-500 dark:text-zinc-400">
                {partner ? `${partner.displayName}'s mood:` : 'Partner mood:'}
              </span>
              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                {partnerStatus?.moodEmoji
                  ? `${partnerStatus.moodEmoji} ${partnerStatus.moodLabel}`
                  : 'No mood set'}
              </span>
            </div>
          </div>

          {/* Floating Busy Note Card */}
          <div className="lg:col-span-7 rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-xl bg-violet-500/15 text-violet-500 flex items-center justify-center">
                  <Pin className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">Floating Busy Note</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Share a quick heads-up if you&apos;re busy right now
                  </p>
                </div>
              </div>

              {myStatus?.floatingNote && (
                <button
                  type="button"
                  onClick={handleClearFloatingNote}
                  disabled={savingNote}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-rose-500 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>

            <form onSubmit={handleSaveFloatingNote} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={160}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g. Studying for an hour 📚, In class, Brb..."
                className="flex-1 min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-xs outline-none focus:border-violet-500"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex items-center rounded-xl bg-zinc-100 dark:bg-zinc-900 p-0.5 text-[11px]">
                  <Clock className="h-3 w-3 text-zinc-400 mx-1.5" />
                  {EXPIRY_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setNoteExpiry(opt.minutes)}
                      className={`px-2 py-1 rounded-lg font-medium transition-colors ${
                        noteExpiry === opt.minutes
                          ? 'bg-violet-600 text-white'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!noteInput.trim() || savingNote}
                  className="p-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:opacity-95 disabled:opacity-40 transition-opacity"
                  title="Post floating note"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>

            {partnerStatus?.floatingNote && (
              <div className="px-3 py-2 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-xs flex items-center gap-2 text-violet-800 dark:text-violet-200">
                <Pin className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                <span className="truncate">
                  <strong>{partner?.displayName || 'Partner'}:</strong> {partnerStatus.floatingNote}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Main Content Grid: Embedded Compact Chat Panel + Right Preview Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Embedded Chat Panel */}
          <div className="lg:col-span-7 rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] shadow-sm overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between bg-zinc-50/80 dark:bg-[#161424]">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-violet-500" />
                <span className="text-xs font-semibold">Quick Chat Panel</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setChatCollapsed((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
                >
                  {chatCollapsed ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      Show
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      Hide
                    </>
                  )}
                </button>
              </div>
            </div>

            {!chatCollapsed ? (
              <div className="h-[460px] sm:h-[520px] flex flex-col">
                <ChatView
                  currentUser={currentUser}
                  embedded
                  floatingBanner={partnerFloatingBanner}
                  onExpandChat={() => onNavigate('chat')}
                />
              </div>
            ) : (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Chat panel is tucked away. Click <strong>Show</strong> above or open the full Chat tab anytime.
                </p>
              </div>
            )}
          </div>

          {/* Right Column Cards (Memories, Journal, Security) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-pink-500/15 text-pink-500 flex items-center justify-center">
                    <Image className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-semibold">Our Memories</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('memories')}
                  className="text-xs font-medium text-violet-500 hover:underline"
                >
                  See all →
                </button>
              </div>
              {latestMemory ? (
                <button
                  type="button"
                  onClick={() => onNavigate('memories')}
                  className="w-full text-left rounded-2xl overflow-hidden border border-zinc-200/60 dark:border-zinc-800 hover:opacity-95 transition-opacity"
                >
                  <img
                    src={latestMemory.imageUrl}
                    alt={latestMemory.title}
                    className="w-full h-32 object-cover"
                  />
                  <div className="p-2.5 bg-zinc-50 dark:bg-[#0b0a12]">
                    <div className="text-xs font-semibold truncate">{latestMemory.title}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {new Date(latestMemory.memoryDate).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      })}
                    </div>
                  </div>
                </button>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No memories yet. Tap <strong>See all</strong> to save your first moment!
                </p>
              )}
            </div>

            <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-semibold">Shared Journal</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('journal')}
                  className="text-xs font-medium text-violet-500 hover:underline"
                >
                  See all →
                </button>
              </div>
              {latestJournal ? (
                <button
                  type="button"
                  onClick={() => onNavigate('journal')}
                  className="w-full text-left rounded-2xl bg-zinc-50 dark:bg-[#0b0a12] border border-zinc-200/60 dark:border-zinc-800 p-3 space-y-1 hover:border-violet-500/40 transition-colors"
                >
                  <div className="text-xs font-semibold truncate">{latestJournal.title}</div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                    {latestJournal.content}
                  </p>
                  <div className="text-[10px] text-zinc-400">
                    {latestJournal.authorName} ·{' '}
                    {new Date(latestJournal.entryDate).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric'
                    })}
                  </div>
                </button>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No entries yet. Tap <strong>See all</strong> to write in your shared journal.
                </p>
              )}
            </div>

            <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 shadow-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">Privacy &amp; Sessions</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Manage active devices &amp; security
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 transition-colors"
              >
                Open
              </button>
            </div>
          </div>
        </div>
      </div>

      {showStatusCreator && (
        <StatusCreatorModal
          onPublish={handlePublishStory}
          onClose={() => setShowStatusCreator(false)}
        />
      )}

      {viewerTarget && (
        <StatusViewerModal
          stories={viewerTarget === 'mine' ? myStories : partnerStories}
          authorName={partner?.displayName || 'Partner'}
          isMine={viewerTarget === 'mine'}
          onMarkViewed={handleMarkStoryViewed}
          onDeleteStory={handleDeleteStory}
          onClose={() => setViewerTarget(null)}
        />
      )}
    </div>
  );
}
