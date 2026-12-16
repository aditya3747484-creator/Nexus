import { useRef, useState } from 'react';
import { Music, PlaySquare, Sparkles, X } from 'lucide-react';
import NexTuneView from './NexTuneView.jsx';
import NextubeView from './NextubeView.jsx';
import NexAIView from './NexAIView.jsx';

export default function DisguiseShell({
  currentUser,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  activeNextubeVideo,
  onExternalVideoChange,
  nextubeVideoPos,
  onExternalVideoProgress,
  nextubePipMinimized,
  onMinimizePip,
  onRestorePip,
  unlockCode = 7,
  onUnlockStealth
}) {
  const [tab, setTab] = useState('nextune'); // 'nextune' | 'nextube'
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [codeFeedback, setCodeFeedback] = useState('');
  const [codeAttempts, setCodeAttempts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('nexus_stealth_code_guard') || '{}');
      if (saved.lockedUntil && Date.now() >= saved.lockedUntil) {
        localStorage.removeItem('nexus_stealth_code_guard');
        return { fails: 0, lockedUntil: 0 };
      }
      return { fails: Number(saved.fails) || 0, lockedUntil: Number(saved.lockedUntil) || 0 };
    } catch {
      return { fails: 0, lockedUntil: 0 };
    }
  });
  const tapTimesRef = useRef([]);

  const handleBlankFooterTap = () => {
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 3000);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 5) {
      tapTimesRef.current = [];
      setShowCodeModal(true);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {/* Clean Media Switcher Header */}
      <div className="shrink-0 border-b border-[var(--nx-border)] px-3 sm:px-4 py-2 flex items-center justify-between gap-3 nx-surface">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
            {tab === 'nextune' ? <Music className="h-3.5 w-3.5" /> : tab === 'nextube' ? <PlaySquare className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
          </div>
          <span className="text-xs font-bold tracking-tight truncate">
            {tab === 'nextune' ? 'NexTune' : tab === 'nextube' ? 'Nextube' : 'NexAI'}
          </span>
        </div>

        <div className="inline-flex items-center p-1 rounded-2xl border border-[var(--nx-border)] nx-subtle">
          <button
            type="button"
            onClick={() => setTab('nextune')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all ${
              tab === 'nextune'
                ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-sm'
                : 'nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>NexTune</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('nextube')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all ${
              tab === 'nextube'
                ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-sm'
                : 'nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <PlaySquare className="h-3.5 w-3.5" />
            <span>Nextube</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('nexai')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all ${
              tab === 'nexai'
                ? 'nx-accent-bg shadow-sm'
                : 'nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>NexAI</span>
          </button>
        </div>
      </div>

      {/* Active Media View */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {tab === 'nextune' ? (
          <NexTuneView
            disguisedMode
            currentUser={currentUser}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={onPlayTrack}
            onTogglePlay={onTogglePlay}
            listenTogether={false}
            onToggleListenTogether={null}
            onSyncPlayTrack={null}
          />
        ) : tab === 'nextube' ? (
          <NextubeView
            externalVideo={activeNextubeVideo}
            onExternalVideoChange={onExternalVideoChange}
            externalVideoPos={nextubeVideoPos}
            onExternalVideoProgress={onExternalVideoProgress}
            watchTogether={false}
            onSyncVideo={null}
            isPipMinimized={false}
            onMinimizePip={onMinimizePip}
            onRestorePip={onRestorePip}
            onShareToChat={null}
          />
        ) : (
          <NexAIView
            currentUser={currentUser}
            disguised
            onPlayMusic={(track) => {
              if (!track) return;
              onPlayTrack?.(track, [track], { fromRemote: false, startAt: 0, autoPlay: true });
              setTab('nextune');
            }}
            onPlayVideo={(video) => {
              if (!video) return;
              onExternalVideoChange?.(video);
              setTab('nextube');
            }}
          />
        )}
      </div>

      {/* Subtle 5-tap Stealth Unlock Footer (unchanged unlock interface) */}
      <div
        onClick={handleBlankFooterTap}
        className="shrink-0 py-2 text-center select-none cursor-default border-t border-[var(--nx-border)]/40 nx-surface"
      >
        <span className="text-[11px] nx-text-muted opacity-45">
          {tab === 'nextune' ? 'NexTune • Audio Library' : tab === 'nextube' ? 'Nextube • Media Stream' : 'NexAI • Media Assistant'}
        </span>
      </div>

      {showCodeModal && (
        <div
          onClick={() => setShowCodeModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl border nx-card p-5 shadow-2xl space-y-4 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Select Index</h3>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="p-1 rounded-full nx-text-muted hover:opacity-80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(() => {
              const now = Date.now();
              const isLocked = codeAttempts.lockedUntil > now;
              const minsLeft = isLocked ? Math.max(1, Math.ceil((codeAttempts.lockedUntil - now) / 60000)) : 0;
              return (
                <>
                  {isLocked ? (
                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-center text-xs text-rose-400">
                      Index selection locked for {minsLeft}m after 5 wrong attempts.
                    </div>
                  ) : (
                    <>
                      {codeFeedback && (
                        <div className="text-center text-xs text-rose-400 font-medium">
                          {codeFeedback}
                        </div>
                      )}
                      <div className="grid grid-cols-5 gap-2">
                        {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              if (num === Number(unlockCode)) {
                                setCodeFeedback('');
                                setCodeAttempts({ fails: 0, lockedUntil: 0 });
                                try {
                                  localStorage.removeItem('nexus_stealth_code_guard');
                                } catch {}
                                setShowCodeModal(false);
                                onUnlockStealth?.();
                                return;
                              }
                              const nextFails = codeAttempts.fails + 1;
                              const lockedUntil = nextFails >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
                              const nextState = { fails: nextFails, lockedUntil };
                              setCodeAttempts(nextState);
                              try {
                                localStorage.setItem('nexus_stealth_code_guard', JSON.stringify(nextState));
                              } catch {}
                              if (lockedUntil) {
                                setCodeFeedback('');
                              } else {
                                setCodeFeedback(`Incorrect index (${5 - nextFails} ${5 - nextFails === 1 ? 'try' : 'tries'} left)`);
                              }
                            }}
                            className="py-2.5 rounded-xl border border-[var(--nx-border)] text-sm font-semibold hover:bg-[var(--nx-accent-soft)] hover:border-[var(--nx-accent)] transition-colors"
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
