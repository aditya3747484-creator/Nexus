import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { Sparkles, Plus, Image, BookOpen, Radio } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';
import MemoriesView from './MemoriesView.jsx';
import JournalView from './JournalView.jsx';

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

export default function TogetherView({ currentUser }) {
  const [subTab, setSubTab] = useState('status'); // 'status' | 'memories' | 'journal'
  const [partner, setPartner] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [partnerStatus, setPartnerStatus] = useState(null);
  const [myStories, setMyStories] = useState([]);
  const [partnerStories, setPartnerStories] = useState([]);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewerTarget, setViewerTarget] = useState(null);
  const [savingMood, setSavingMood] = useState(false);

  const loadTogether = useCallback(async () => {
    try {
      const [partnerRes, liveRes, storiesRes] = await Promise.all([
        apiFetch('/api/messages/partner'),
        apiFetch('/api/status/live'),
        apiFetch('/api/status/stories').catch(() => ({ mine: [], partner: [] }))
      ]);
      setPartner(partnerRes.partner || null);
      setMyStatus(liveRes.mine || null);
      setPartnerStatus(liveRes.partner || null);
      setMyStories(storiesRes.mine || []);
      setPartnerStories(storiesRes.partner || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadTogether();
  }, [loadTogether]);

  useEffect(() => {
    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('status:live_updated', ({ userId, status }) => {
      if (userId === currentUser.id) setMyStatus(status);
      else setPartnerStatus(status);
    });
    socket.on('status:story_created', ({ story }) => {
      if (story.userId === currentUser.id) {
        setMyStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      } else {
        setPartnerStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [...prev, story]));
      }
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
    return () => socket.disconnect();
  }, [currentUser.id]);

  const handleSelectMood = async (emoji, label) => {
    setSavingMood(true);
    try {
      const res = await apiFetch('/api/status/mood', {
        method: 'PUT',
        body: JSON.stringify({ moodEmoji: emoji, moodLabel: label })
      });
      setMyStatus(res.status);
    } finally {
      setSavingMood(false);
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

  const tabs = [
    { id: 'status', label: 'Status & Mood', icon: Radio },
    { id: 'memories', label: 'Our Memories', icon: Image },
    { id: 'journal', label: 'Shared Journal', icon: BookOpen }
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {/* Dedicated Secondary Navigation */}
      <div className="shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-4 py-2.5">
        <div className="max-w-5xl mx-auto flex items-center gap-2 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition-all ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {subTab === 'status' && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {/* 24-Hour Statuses */}
            <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">24-Hour Status</h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Share quick photo or text updates that disappear after 24 hours
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStatusCreator(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium hover:opacity-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Status
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (myStories.length > 0) setViewerTarget('mine');
                    else setShowStatusCreator(true);
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 hover:border-violet-500/40 transition-colors text-left"
                >
                  <div
                    className={`h-12 w-12 rounded-full p-0.5 shrink-0 ${
                      myStories.length > 0
                        ? 'bg-gradient-to-tr from-violet-500 via-fuchsia-500 to-indigo-500'
                        : 'bg-zinc-200 dark:bg-zinc-800'
                    }`}
                  >
                    <div className="h-full w-full rounded-full bg-white dark:bg-[#12111c] flex items-center justify-center overflow-hidden">
                      {currentUser.avatarUrl ? (
                        <img
                          src={currentUser.avatarUrl}
                          alt={currentUser.displayName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-bold text-violet-500">
                          {currentUser.displayName?.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">My Status</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {myStories.length > 0
                        ? `${myStories.length} active · Tap to view`
                        : 'Tap to share an update'}
                    </div>
                  </div>
                </button>

                {partner && (
                  <button
                    type="button"
                    disabled={partnerStories.length === 0}
                    onClick={() => setViewerTarget('partner')}
                    className="flex items-center gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 hover:border-emerald-500/40 transition-colors text-left disabled:opacity-60"
                  >
                    <div
                      className={`h-12 w-12 rounded-full p-0.5 shrink-0 ${
                        partnerStories.some((s) => !s.viewedByPartnerAt)
                          ? 'bg-gradient-to-tr from-emerald-400 via-teal-500 to-indigo-500'
                          : partnerStories.length > 0
                          ? 'bg-zinc-400 dark:bg-zinc-600'
                          : 'bg-zinc-200 dark:bg-zinc-800'
                      }`}
                    >
                      <div className="h-full w-full rounded-full bg-white dark:bg-[#12111c] flex items-center justify-center overflow-hidden">
                        {partner.avatarUrl ? (
                          <img
                            src={partner.avatarUrl}
                            alt={partner.displayName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-xs font-bold text-indigo-500">
                            {partner.displayName?.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{partner.displayName}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {partnerStories.length > 0
                          ? `${partnerStories.length} update${partnerStories.length > 1 ? 's' : ''} · Tap to view`
                          : 'No active status'}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            </div>

            {/* Mood Status */}
            <div className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-500" />
                  <h2 className="text-sm font-semibold">Current Mood</h2>
                </div>
                {myStatus?.moodLabel && (
                  <button
                    type="button"
                    disabled={savingMood}
                    onClick={() => handleSelectMood('', '')}
                    className="text-xs text-rose-500 hover:underline"
                  >
                    Clear mood
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {MOOD_PRESETS.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    disabled={savingMood}
                    onClick={() => handleSelectMood(m.emoji, m.label)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                      myStatus?.moodLabel === m.label
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white border-transparent shadow-xs'
                        : 'bg-zinc-50 dark:bg-[#0b0a12] border-zinc-200 dark:border-zinc-800 hover:border-violet-500/50'
                    }`}
                  >
                    {m.emoji} {m.label}
                  </button>
                ))}
              </div>

              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">
                  {partner ? `${partner.displayName}'s current mood:` : 'Partner mood:'}
                </span>
                <span className="font-semibold">
                  {partnerStatus?.moodEmoji
                    ? `${partnerStatus.moodEmoji} ${partnerStatus.moodLabel}`
                    : 'Not set'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'memories' && <MemoriesView currentUser={currentUser} />}
      {subTab === 'journal' && <JournalView currentUser={currentUser} />}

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
