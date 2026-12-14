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
  X
} from 'lucide-react';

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
  onClose
}) {
  const [expanded, setExpanded] = useState(false);

  if (!track) return null;

  return (
    <>
      {/* Persistent Mini-Player Bar */}
      <div className="shrink-0 border-t nx-surface px-3 py-2 flex items-center justify-between gap-3">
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
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{track.title}</div>
            <div className="text-[11px] nx-text-muted truncate">{track.artist}</div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous track"
            className="p-2 rounded-xl nx-text-muted hover:text-[var(--nx-text)] hidden sm:inline-flex"
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="h-8 w-8 rounded-full nx-accent-bg flex items-center justify-center"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="p-2 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
          >
            <SkipForward className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Expand player"
            className="p-2 rounded-xl nx-text-muted hover:text-[var(--nx-text)]"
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

      {/* Full-Screen Now Playing */}
      {expanded && (
        <div className="fixed inset-0 z-50 nx-bg flex flex-col justify-between p-6 sm:p-8 animate-fade-in">
          <div className="max-w-lg w-full mx-auto flex items-center justify-between">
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
            <div className="w-9" />
          </div>

          <div className="max-w-md w-full mx-auto flex flex-col items-center space-y-6 my-auto">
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

            {/* Seek Bar */}
            <div className="w-full space-y-1.5">
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 1)}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="w-full accent-[var(--nx-accent)] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] nx-text-muted">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex items-center justify-center gap-5 w-full">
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
                onClick={onTogglePlay}
                className="h-14 w-14 rounded-full nx-accent-bg flex items-center justify-center shadow-lg"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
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
