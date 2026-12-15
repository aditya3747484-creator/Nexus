import { useEffect, useRef, useState } from 'react';
import { ExternalLink, SkipForward, AlertTriangle, Maximize2, Minimize2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { recordActivity, getActiveUserId } from '../utils/syncEngine.js';

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') {
        try { prev(); } catch {}
      }
      resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    } else {
      const timer = setInterval(() => {
        if (window.YT?.Player) {
          clearInterval(timer);
          resolve(window.YT);
        }
      }, 150);
    }
  });
  return ytApiPromise;
}

export default function NextubePlayer({
  video,
  isShort = false,
  startSeconds = 0,
  remoteSync = null,
  onPlaybackState = null,
  onProgress,
  onEnded,
  onSkipNext,
  showFullscreenButton = true
}) {
  const containerRef = useRef(null);
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const watchSecRef = useRef(0);
  const durationRef = useRef(video?.durationSec || 0);
  const reportedRef = useRef(false);
  const suppressEchoUntilRef = useRef(0);
  const [unavailable, setUnavailable] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isTheaterOverlay, setIsTheaterOverlay] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setIsTheaterOverlay(false);
        try {
          if (window.screen?.orientation?.unlock) {
            window.screen.orientation.unlock();
          }
        } catch {}
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;

    const currentlyFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement) || isTheaterOverlay;
    if (currentlyFs) {
      setIsTheaterOverlay(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } catch {}
      try {
        if (window.screen?.orientation?.unlock) window.screen.orientation.unlock();
      } catch {}
      return;
    }

    // Try native Fullscreen API first (works on Android Chrome, PWA, and WebView with onShowCustomView)
    let enteredNative = false;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        enteredNative = true;
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
        enteredNative = true;
      }
    } catch {
      enteredNative = false;
    }

    if (!enteredNative) {
      // Fallback: full-viewport theater overlay for mobile WebViews that block container requestFullscreen
      setIsTheaterOverlay(true);
    }

    if (!isShort) {
      try {
        if (window.screen?.orientation?.lock) {
          await window.screen.orientation.lock('landscape');
        }
      } catch {}
    }
  };

  useEffect(() => {
    setUnavailable(false);
    watchSecRef.current = 0;
    durationRef.current = video?.durationSec || 0;
    reportedRef.current = false;

    if (!video?.videoId) return undefined;

    let cancelled = false;
    let tickTimer = null;

    const flushProgress = (completed = false) => {
      if (reportedRef.current && !completed) return;
      const watched = watchSecRef.current;
      const total = durationRef.current || 0;
      if (watched < 2 && !completed) return;
      const isComplete = completed || (total > 0 && watched / total >= 0.8);
      const isSkip = !isComplete && total > 15 && watched / total < 0.25;
      const pct = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : (isComplete ? 100 : 0);
      reportedRef.current = true;
      const uid = getActiveUserId();
      if (uid && video?.videoId) {
        recordActivity(uid, {
          provider: 'youtube',
          module: 'nextube',
          contentId: video.videoId,
          activityType: isComplete ? 'complete' : isSkip ? 'skip' : 'watch',
          durationSec: watched,
          completionPct: pct,
          topic: video.topic || null,
          artist: video.channelTitle || null,
          title: video.title || null
        }).catch(() => {});
      }
      apiFetch('/api/nextube/interact', {
        method: 'POST',
        body: JSON.stringify({
          videoId: video.videoId,
          watchSec: watched,
          completed: isComplete,
          skipped: isSkip
        })
      }).catch(() => {});
    };

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT?.Player || !hostRef.current) return;
      hostRef.current.innerHTML = '';
      const mountEl = document.createElement('div');
      hostRef.current.appendChild(mountEl);

      playerRef.current = new YT.Player(mountEl, {
        width: '100%',
        height: '100%',
        videoId: video.videoId,
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          fs: 1,
          rel: 0,
          modestbranding: 1,
          start: Math.max(0, Math.floor(startSeconds || 0)),
          loop: isShort ? 1 : 0,
          playlist: isShort ? video.videoId : undefined,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined
        },
        events: {
          onReady: (ev) => {
            const iframe = ev.target.getIframe?.();
            if (iframe) {
              iframe.setAttribute('allowfullscreen', 'true');
              iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
            }
            const d = ev.target.getDuration?.();
            if (d > 0) durationRef.current = d;
            try { ev.target.playVideo(); } catch {}
          },
          onStateChange: (ev) => {
            if (ev.data === 1) {
              const d = ev.target.getDuration?.();
              if (d > 0) durationRef.current = d;
              const curPos = ev.target.getCurrentTime?.() || 0;
              if (Date.now() > suppressEchoUntilRef.current) {
                onPlaybackState?.(true, curPos);
              }
              if (!tickTimer) {
                tickTimer = setInterval(() => {
                  watchSecRef.current += 2;
                  const pos = ev.target.getCurrentTime?.() || 0;
                  onProgress?.(pos);
                }, 2000);
              }
            } else {
              if (tickTimer) {
                clearInterval(tickTimer);
                tickTimer = null;
              }
              if (ev.data === 2 && Date.now() > suppressEchoUntilRef.current) {
                onPlaybackState?.(false, ev.target.getCurrentTime?.() || 0);
              }
              if (ev.data === 0) {
                flushProgress(true);
                onEnded?.();
              }
            }
          },
          onError: () => {
            setUnavailable(true);
            apiFetch('/api/nextube/unavailable', {
              method: 'POST',
              body: JSON.stringify({ videoId: video.videoId })
            }).catch(() => {});
          }
        }
      });
    });

    return () => {
      cancelled = true;
      if (tickTimer) clearInterval(tickTimer);
      flushProgress(false);
      try {
        playerRef.current?.destroy?.();
      } catch {}
      playerRef.current = null;
    };
  }, [video?.videoId, isShort]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || !remoteSync?.nonce) return;
    suppressEchoUntilRef.current = Date.now() + 1800;
    try {
      const curPos = p.getCurrentTime?.() || 0;
      if (typeof remoteSync.positionSec === 'number' && Math.abs(curPos - remoteSync.positionSec) > 2.0) {
        p.seekTo?.(remoteSync.positionSec, true);
      }
      if (remoteSync.isPlaying) {
        p.playVideo?.();
      } else {
        p.pauseVideo?.();
      }
    } catch {
      // Ignore
    }
  }, [remoteSync?.nonce]);

  if (!video) return null;

  if (unavailable) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-950 text-zinc-100 space-y-3">
        <AlertTriangle className="h-9 w-9 text-amber-400" />
        <div className="text-sm font-bold">Video unavailable or embedding restricted</div>
        <p className="text-xs text-zinc-400 max-w-xs">
          The creator disabled external playback for this video. We&apos;ve hidden it from future recommendations.
        </p>
        <div className="flex items-center gap-2 pt-1">
          {onSkipNext && (
            <button
              type="button"
              onClick={onSkipNext}
              className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-bold inline-flex items-center gap-1.5"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Next Video</span>
            </button>
          )}
          <a
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl border border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open on YouTube</span>
          </a>
        </div>
      </div>
    );
  }

  const fsActive = isFullscreen || isTheaterOverlay;

  return (
    <div
      ref={containerRef}
      className={
        isTheaterOverlay
          ? 'fixed inset-0 z-[95] bg-black flex items-center justify-center'
          : 'relative w-full h-full min-h-[200px] bg-black'
      }
    >
      <div ref={hostRef} className="w-full h-full" />
      {showFullscreenButton && (
        <button
          type="button"
          onClick={toggleFullscreen}
          title={fsActive ? 'Exit fullscreen' : 'Fullscreen'}
          aria-label={fsActive ? 'Exit fullscreen' : 'Fullscreen'}
          className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 backdrop-blur-sm transition-all"
        >
          {fsActive ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
