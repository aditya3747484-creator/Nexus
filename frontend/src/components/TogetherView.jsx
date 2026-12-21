import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { getApiBase } from '../utils/serverConfig.js';
import {
  Sparkles,
  Plus,
  Image,
  BookOpen,
  Radio,
  Smile,
  CalendarHeart,
  ArrowLeft,
  ChevronRight
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { StatusCreatorModal, StatusViewerModal } from './StatusModal.jsx';
import JourneyView from './JourneyView.jsx';
import JournalView from './JournalView.jsx';
import ImportantDatesView from './ImportantDatesView.jsx';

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
  const [activeFeature, setActiveFeature] = useState(null); // null | 'status' | 'mood' | 'memories' | 'journal' | 'dates'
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
    const socket = io(getApiBase() || '/', { withCredentials: true, transports: ['websocket', 'polling'] });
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

  const featureCards = [
    {
      id: 'status',
      title: 'Status',
      desc: 'Share 24-hour photo or text updates',
      icon: Radio,
      badge: myStories.length + partnerStories.length > 0
        ? `${myStories.length + partnerStories.length} active`
        : null
    },
    {
      id: 'mood',
      title: 'Mood',
      desc: 'Check in and see how you are both feeling',
      icon: Smile,
      badge: partnerStatus?.moodEmoji || myStatus?.moodEmoji || null
    },
    {
      id: 'memories',
      title: 'Journey',
      desc: 'Infinite living scrapbook & seasonal canvas',
      icon: Image
    },
    {
      id: 'journal',
      title: 'Shared Journal',
      desc: 'Write and keep your shared thoughts',
      icon: BookOpen
    },
    {
      id: 'dates',
      title: 'Important Dates',
      desc: 'Anniversaries, birthdays & countdowns',
      icon: CalendarHeart
    }
  ];

  const activeMeta = featureCards.find((c) => c.id === activeFeature);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {!activeFeature ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Together</h1>
              <p className="text-xs sm:text-sm nx-text-muted">
                Your shared moments, feelings, and milestones ♡
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {featureCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setActiveFeature(card.id)}
                    className="group text-left rounded-2xl border nx-card-interactive p-4 sm:p-5 transition-all flex flex-col justify-between gap-3.5 min-h-[120px]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="h-11 w-11 rounded-xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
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
          {/* Dedicated Sub-Page Header */}
          <div className="shrink-0 border-b nx-surface px-4 py-3">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveFeature(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs text-zinc-400 hidden sm:inline">
                {activeMeta?.desc}
              </span>
            </div>
          </div>

          {activeFeature === 'status' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto space-y-5">
                <div className="rounded-3xl border nx-card p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold">24-Hour Status</h2>
                      <p className="text-xs nx-text-muted">
                        Share quick photo or text updates that disappear after 24 hours
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowStatusCreator(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-medium hover:opacity-95 shrink-0"
                    >
                      <Plus className="h-4 w-4" />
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
                      className="flex items-center gap-3 p-3.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 hover:border-[var(--nx-border-strong)] transition-colors text-left"
                    >
                      <div
                        className={`h-12 w-12 rounded-full p-0.5 shrink-0 ${
                          myStories.length > 0
                            ? 'bg-gradient-to-tr from-violet-500 via-fuchsia-500 to-indigo-500'
                            : 'bg-zinc-200 dark:bg-zinc-800'
                        }`}
                      >
                        <div className="h-full w-full rounded-full nx-card flex items-center justify-center overflow-hidden">
                          {currentUser.avatarUrl ? (
                            <img
                              src={currentUser.avatarUrl}
                              alt={currentUser.displayName}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold nx-accent-text">
                              {currentUser.displayName?.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">My Status</div>
                        <div className="text-xs nx-text-muted">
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
                        className="flex items-center gap-3 p-3.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 hover:border-emerald-500/40 transition-colors text-left disabled:opacity-60"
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
                          <div className="h-full w-full rounded-full nx-card flex items-center justify-center overflow-hidden">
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
                          <div className="text-sm font-semibold truncate">{partner.displayName}</div>
                          <div className="text-xs nx-text-muted">
                            {partnerStories.length > 0
                              ? `${partnerStories.length} update${partnerStories.length > 1 ? 's' : ''} · Tap to view`
                              : 'No active status'}
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeFeature === 'mood' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto space-y-5">
                <div className="rounded-3xl border nx-card p-5 sm:p-6 shadow-sm space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 nx-accent-text" />
                      <h2 className="text-base font-semibold">Current Mood</h2>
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

                  <div className="flex flex-wrap gap-2.5">
                    {MOOD_PRESETS.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        disabled={savingMood}
                        onClick={() => handleSelectMood(m.emoji, m.label)}
                        className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                          myStatus?.moodLabel === m.label
                            ? 'nx-accent-bg border-transparent shadow-xs'
                            : 'nx-subtle hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        {m.emoji} {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-sm">
                    <span className="nx-text-muted">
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

          {activeFeature === 'memories' && <JourneyView currentUser={currentUser} onBack={() => setActiveFeature(null)} />}
          {activeFeature === 'journal' && <JournalView currentUser={currentUser} />}
          {activeFeature === 'dates' && <ImportantDatesView />}
        </>
      )}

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
