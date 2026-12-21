import { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Maximize2,
  ChevronDown,
  Repeat,
  Shuffle,
  Disc3,
  X,
  RotateCcw,
  RotateCw,
  Radio
} from 'lucide-react';
import AddToPlaylistMenu from './AddToPlaylistMenu.jsx';
import AudioEqualizer from './AudioEqualizer.jsx';

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function MusicPlayerBar({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  shuffle,
  repeat,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onToggleRepeat,
  onClose,
  listenTogether = false,
  onToggleListenTogether = null,
  needsSyncTap = false,
  onRetrySyncPlay = null,
  audioEl = null
}) {
  const [expanded, setExpanded] = useState(false);

  if (!track) return null;

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrent = Math.min(Math.max(0, currentTime || 0), safeDuration || 0);

  const handleJump = (delta) => {
    const target = Math.max(0, Math.min(safeDuration || safeCurrent + 30, safeCurrent + delta));
    onSeek(target);
  };

  return (
    <>
      {/* Persistent Mini-Player Bar with Desktop-Only Premium Visualizer Ribbon Sitting Above */}
      <div className="relative shrink-0 border-t nx-surface px-3 pt-2 pb-2 space-y-1.5">
        {/* Desktop-only premium spectrum ribbon floating directly above the music bar (completely removed on phone) */}
        {isPlaying && (
          <div
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute left-0 right-0 bottom-full z-20 px-2 pt-3 pb-0.5 bg-gradient-to-t from-black/55 via-black/20 to-transparent"
          >
            <AudioEqualizer isPlaying={isPlaying} audioEl={audioEl} variant="ribbon" />
          </div>
        )}

        {/* Interactive Seek Bar */}
        <div className="relative z-10 flex items-center gap-2">
          <span className="text-[10px] tabular-nums nx-text-muted w-8 text-right shrink-0">
            {formatTime(safeCurrent)}
          </span>
          <input
            type="range"
            min={0}
            max={safeDuration || 100}
            step={0.5}
            disabled={!safeDuration}
            value={safeDuration ? safeCurrent : 0}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek track position"
            className="flex-1 h-1.5 accent-[var(--nx-accent)] cursor-pointer"
          />
          <span className="text-[10px] tabular-nums nx-text-muted w-8 shrink-0">
            {formatTime(safeDuration)}
          </span>
        </div>

        {/* Controls Row */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="h-9 w-9 rounded-xl nx-accent-bg flex items-center justify-center shrink-0 overflow-hidden">
              {track.coverUrl ? (
                <img src={track.coverUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Disc3 className={`h-5 w-5 ${isPlaying ? 'animate-spin' : ''}`} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{track.title}</div>
              <div className="text-[11px] nx-text-muted truncate">{track.artist}</div>
            </div>

          </button>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {needsSyncTap && onRetrySyncPlay && (
              <button
                type="button"
                onClick={onRetrySyncPlay}
                className="px-2 py-1 rounded-full bg-rose-500 text-white text-[10px] font-bold animate-pulse mr-1"
              >
                Tap to Sync
              </button>
            )}
            {onToggleListenTogether && (
              <button
                type="button"
                onClick={onToggleListenTogether}
                title={listenTogether ? 'Listen Together: ON (Synced with partner)' : 'Listen Together: OFF'}
                aria-label="Toggle Listen Together"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                  listenTogether
                    ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-md shadow-rose-500/25 ring-2 ring-rose-400/40'
                    : 'border border-[var(--nx-accent)]/40 bg-[var(--nx-accent)]/10 text-[var(--nx-accent-text)] hover:bg-[var(--nx-accent)]/20'
                }`}
              >
                <Radio className={`h-4 w-4 ${listenTogether ? 'animate-pulse' : ''}`} />
                <span>{listenTogether ? 'Synced' : 'Sync'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              className="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-text)] hidden sm:inline-flex"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleJump(-10)}
              aria-label="Back 10 seconds"
              title="-10s"
              className="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="h-8 w-8 rounded-full nx-accent-bg flex items-center justify-center mx-0.5"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => handleJump(10)}
              aria-label="Forward 10 seconds"
              title="+10s"
              className="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              className="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
            >
              <SkipForward className="h-4 w-4" />
            </button>
            <AddToPlaylistMenu
              track={track}
              buttonClassName="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-accent-text)]"
            />
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Expand player"
              className="p-1.5 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player"
              className="p-1.5 rounded-xl nx-text-muted hover:text-rose-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Full-Screen Now Playing */}
      {expanded && (
        <div className="fixed inset-0 z-[90] bg-[#07080f] text-white flex flex-col justify-between px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto animate-fade-in">
          {/* Opaque Album-Art Blurred Backdrop (blocks Home/sidebar/effects from bleeding through) */}
          {track.coverUrl ? (
            <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
              <img
                src={track.coverUrl}
                alt=""
                className="w-full h-full object-cover scale-110 blur-3xl opacity-40"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#07080f]/80 via-[#07080f]/75 to-[#07080f]/95" />
            </div>
          ) : (
            <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-indigo-950/80 via-[#07080f] to-[#07080f]" aria-hidden="true" />
          )}
          <div className="relative z-10 max-w-lg w-full mx-auto flex items-center justify-between">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="p-2 rounded-xl nx-card border"
              aria-label="Minimize player"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
            <span className="text-xs font-semibold uppercase tracking-wider nx-text-muted">
              Now Playing
            </span>
            <AddToPlaylistMenu track={track} buttonClassName="p-2 rounded-xl nx-card border nx-text-muted hover:text-[var(--nx-accent-text)]" />
          </div>

          <div className="relative z-10 max-w-md w-full mx-auto flex flex-col items-center space-y-6 my-auto py-4">
            <div className="h-56 w-56 sm:h-64 sm:w-64 rounded-3xl nx-card border shadow-2xl flex items-center justify-center overflow-hidden">
              {track.coverUrl ? (
                <img src={track.coverUrl} alt={track.title} className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full nx-accent-bg flex items-center justify-center">
                  <Disc3 className={`h-24 w-24 opacity-90 ${isPlaying ? 'animate-spin' : ''}`} />
                </div>
              )}
            </div>

            <div className="text-center space-y-1 w-full px-4">
              <h2 className="text-xl font-bold truncate">{track.title}</h2>
              <p className="text-sm nx-text-muted truncate">
                {track.artist}
                {track.album ? ` · ${track.album}` : ''}
              </p>
            </div>

            {/* Live Neon LED Equalizer */}
            <div className="w-full px-3 py-2.5 rounded-2xl bg-black/50 border border-white/10 shadow-inner">
              <AudioEqualizer isPlaying={isPlaying} audioEl={audioEl} variant="full" />
            </div>

            {/* Seek Bar */}
            <div className="w-full space-y-1.5">
              <input
                type="range"
                min={0}
                max={safeDuration || 100}
                step={0.5}
                disabled={!safeDuration}
                value={safeDuration ? safeCurrent : 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="w-full accent-[var(--nx-accent)] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] tabular-nums nx-text-muted">
                <span>{formatTime(safeCurrent)}</span>
                <span>{formatTime(safeDuration)}</span>
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex items-center justify-center gap-3 sm:gap-5 w-full">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`p-2 rounded-xl ${shuffle ? 'nx-accent-text' : 'nx-text-muted'}`}
                title="Shuffle"
              >
                <Shuffle className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                className="p-3 rounded-2xl nx-card border"
                aria-label="Previous"
              >
                <SkipBack className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => handleJump(-10)}
                className="p-2.5 rounded-2xl nx-card border nx-text-muted"
                aria-label="Back 10 seconds"
                title="-10s"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="h-14 w-14 rounded-full nx-accent-bg flex items-center justify-center shadow-lg"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => handleJump(10)}
                className="p-2.5 rounded-2xl nx-card border nx-text-muted"
                aria-label="Forward 10 seconds"
                title="+10s"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-3 rounded-2xl nx-card border"
                aria-label="Next"
              >
                <SkipForward className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onToggleRepeat}
                className={`p-2 rounded-xl ${repeat ? 'nx-accent-text' : 'nx-text-muted'}`}
                title="Repeat"
              >
                <Repeat className="h-5 w-5" />
              </button>
            </div>

            {/* Volume */}
            <div className="flex items-center gap-3 w-full max-w-xs">
              <Volume2 className="h-4 w-4 nx-text-muted shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="flex-1 accent-[var(--nx-accent)] cursor-pointer"
              />
            </div>
          </div>

          <div className="h-4" />
        </div>
      )}
    </>
  );
}
