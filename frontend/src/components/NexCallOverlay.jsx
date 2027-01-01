import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Minimize2,
  Maximize2,
  RefreshCw,
  ShieldCheck,
  GripHorizontal,
  Monitor,
  MonitorOff,
  Maximize,
  Minimize
} from 'lucide-react';
import { nexcallManager } from '../utils/nexcallManager.js';

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function VideoTrackView({ track, muted = false, mirror = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return undefined;
    track.attach(el);
    return () => {
      try {
        track.detach(el);
      } catch {}
    };
  }, [track]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? '-scale-x-100' : ''} ${className}`}
    />
  );
}

function AudioTrackSink({ track }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return undefined;
    track.attach(el);
    return () => {
      try {
        track.detach(el);
      } catch {}
    };
  }, [track]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

export default function NexCallOverlay() {
  const [call, setCall] = useState(nexcallManager.state);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipPos, setPipPos] = useState(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 196) : 20,
    y: 78
  }));
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const containerRef = useRef(null);
  const hideTimerRef = useRef(null);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (call.status === 'connected' && call.remoteVideoTrack) {
      hideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    }
  }, [call.status, call.remoteVideoTrack]);

  useEffect(() => {
    const unsub = nexcallManager.subscribe(setCall);
    const stopListener = nexcallManager.startGlobalListener();
    return () => {
      unsub();
      stopListener();
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (call.status === 'connected' && call.remoteVideoTrack && !call.isMinimized) {
      revealControls();
    } else {
      setControlsVisible(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [call.status, call.remoteVideoTrack, call.isMinimized, revealControls]);

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {}
  };

  // Phone back-gesture / browser back button minimizes full-screen call to Floating PiP
  useEffect(() => {
    const isFull =
      (call.status === 'outgoing' || call.status === 'connecting' || call.status === 'connected') &&
      !call.isMinimized;
    if (!isFull) return undefined;

    try {
      window.history.pushState({ nexcallFullscreen: true }, '');
    } catch {}

    const onPopState = () => {
      if (nexcallManager.state.status !== 'idle' && !nexcallManager.state.isMinimized) {
        nexcallManager.setMinimized(true);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [call.status, call.isMinimized]);

  useEffect(() => {
    const onMove = (e) => {
      const d = dragRef.current;
      if (!d.active) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 180, d.origX + (e.clientX - d.startX)));
      const ny = Math.max(64, Math.min(window.innerHeight - 180, d.origY + (e.clientY - d.startY)));
      setPipPos({ x: nx, y: ny });
    };
    const onUp = () => {
      dragRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (call.status === 'idle' && !call.error) return null;

  const audioSinks = (call.remoteAudioTracks || []).map((t, idx) => (
    <AudioTrackSink key={t.sid || idx} track={t} />
  ));

  // Transient error toast
  if (call.status === 'idle' || call.status === 'ended') {
    return (
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[95] px-4 py-2.5 rounded-2xl bg-rose-600 text-white text-xs font-semibold shadow-2xl">
        {call.error || 'Call ended'}
      </div>
    );
  }

  // Incoming Call Full-Screen Ring UI
  if (call.status === 'incoming') {
    const initial = String(call.partner?.displayName || 'P').charAt(0).toUpperCase();
    return (
      <div className="fixed inset-0 z-[95] bg-gradient-to-b from-slate-950 via-zinc-900 to-black text-white flex flex-col items-center justify-between py-14 px-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>NexCall • {call.callType === 'video' ? 'Encrypted Video' : 'Encrypted Voice'}</span>
          </div>
          <h2 className="text-2xl font-extrabold pt-4">{call.partner?.displayName || 'Partner'}</h2>
          <p className="text-sm text-zinc-400 animate-pulse">Incoming {call.callType} call...</p>
        </div>

        <div className="h-32 w-32 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-4xl font-extrabold shadow-2xl ring-4 ring-white/10">
          {call.partner?.avatarUrl ? (
            <img src={call.partner.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
          ) : (
            initial
          )}
        </div>

        <div className="flex items-center gap-12">
          <button
            type="button"
            onClick={() => nexcallManager.declineCall()}
            className="h-16 w-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-xl active:scale-95 transition-transform"
            aria-label="Decline call"
          >
            <PhoneOff className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={() => nexcallManager.acceptCall()}
            className="h-16 w-16 rounded-full bg-emerald-500 hover:bg-emerald-400 flex items-center justify-center shadow-xl active:scale-95 transition-transform animate-bounce"
            aria-label="Accept call"
          >
            {call.callType === 'video' ? <Video className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
          </button>
        </div>
      </div>
    );
  }

  // Persistent Draggable Floating PiP Call Window
  if (call.isMinimized) {
    return (
      <>
        {audioSinks}
        <div
          style={{ left: `${pipPos.x}px`, top: `${pipPos.y}px`, touchAction: 'none' }}
          className="fixed z-[92] w-44 rounded-2xl border border-white/15 bg-zinc-950/95 text-white shadow-2xl overflow-hidden backdrop-blur-xl"
        >
          <div
            onPointerDown={(e) => {
              if (e.target.closest('button')) return;
              dragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: pipPos.x,
                origY: pipPos.y
              };
            }}
            className="flex items-center justify-between px-2.5 py-1.5 bg-white/5 cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center gap-1 text-[10px] font-bold truncate">
              <GripHorizontal className="h-3 w-3 text-zinc-400 shrink-0" />
              <span className="truncate">{call.partner?.displayName || 'Call'}</span>
            </div>
            <button
              type="button"
              onClick={() => nexcallManager.setMinimized(false)}
              className="p-1 rounded hover:bg-white/10"
              title="Expand call"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            onClick={() => nexcallManager.setMinimized(false)}
            className="relative aspect-video bg-zinc-900 flex flex-col items-center justify-center cursor-pointer"
          >
            {call.remoteVideoTrack ? (
              <VideoTrackView track={call.remoteVideoTrack} className="w-full h-full object-contain bg-black" />
            ) : (
              <div className="text-center space-y-1">
                <div className="text-xs font-bold">{call.partner?.displayName || 'Partner'}</div>
                <div className="text-[11px] text-emerald-400 tabular-nums">
                  {call.status === 'connected' ? formatDuration(call.durationSec) : 'Calling...'}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-around py-1.5 bg-black/50">
            <button
              type="button"
              onClick={() => nexcallManager.toggleMute()}
              className={`p-1.5 rounded-full ${call.muted ? 'bg-rose-500/30 text-rose-300' : 'hover:bg-white/10'}`}
              title={call.muted ? 'Unmute' : 'Mute'}
            >
              {call.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => nexcallManager.endCall('hangup')}
              className="p-1.5 rounded-full bg-rose-600 text-white"
              title="End call"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </>
    );
  }

  // WhatsApp-style Edge-to-Edge Full-Screen Active / Outgoing Call UI
  const partnerInitial = String(call.partner?.displayName || 'P').charAt(0).toUpperCase();
  const hasRemoteVideo = Boolean(call.remoteVideoTrack);
  const showChrome = !hasRemoteVideo || controlsVisible;

  return (
    <>
      {audioSinks}
      <div
        ref={containerRef}
        onMouseMove={revealControls}
        onClick={revealControls}
        onDoubleClick={() => hasRemoteVideo && toggleBrowserFullscreen()}
        className="fixed inset-0 z-[95] bg-black text-white overflow-hidden select-none"
      >
        {/* Edge-to-edge Video / Audio Avatar */}
        <div className="absolute inset-0 flex items-center justify-center bg-black">
          {hasRemoteVideo ? (
            <VideoTrackView
              track={call.remoteVideoTrack}
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <div className="text-center space-y-4">
              <div className="h-32 w-32 mx-auto rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-4xl font-extrabold shadow-2xl ring-4 ring-white/10">
                {call.partner?.avatarUrl ? (
                  <img src={call.partner.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
                ) : (
                  partnerInitial
                )}
              </div>
              <div className="text-xl font-bold">{call.partner?.displayName || 'Partner'}</div>
            </div>
          )}

          {/* Local Camera Preview */}
          {call.localVideoTrack && call.cameraEnabled && (
            <div
              className={`absolute right-4 w-28 sm:w-40 aspect-[3/4] md:aspect-video rounded-2xl overflow-hidden border border-white/25 shadow-2xl bg-black transition-all duration-300 ${
                showChrome ? 'bottom-28' : 'bottom-5'
              }`}
            >
              <VideoTrackView track={call.localVideoTrack} muted mirror={call.facingMode !== 'environment'} className="w-full h-full object-cover" />
            </div>
          )}
        </div>

        {/* Floating Auto-Hiding Top Bar */}
        <div
          className={`absolute top-0 inset-x-0 flex items-center justify-between px-4 pt-5 pb-6 bg-gradient-to-b from-black/70 via-black/30 to-transparent z-20 transition-all duration-300 ${
            showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nexcallManager.setMinimized(true);
            }}
            className="p-2.5 rounded-full bg-black/40 hover:bg-black/65 backdrop-blur-sm"
            title="Minimize to PiP"
            aria-label="Minimize to PiP"
          >
            <Minimize2 className="h-5 w-5" />
          </button>

          <div className="text-center drop-shadow">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{call.e2eeActive ? 'Media E2EE Active' : 'Encrypted Transport'}</span>
            </div>
            <div className="text-xs text-white/85 tabular-nums mt-0.5">
              {call.status === 'connected' ? formatDuration(call.durationSec) : call.status === 'outgoing' ? 'Ringing...' : 'Connecting...'}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasRemoteVideo && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleBrowserFullscreen();
                }}
                className="p-2.5 rounded-full bg-black/40 hover:bg-black/65 backdrop-blur-sm hidden sm:flex"
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (or double-click video)'}
              >
                {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
              </button>
            )}
            {call.cameraEnabled ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  nexcallManager.switchCamera();
                }}
                className="p-2.5 rounded-full bg-black/40 hover:bg-black/65 backdrop-blur-sm"
                title="Switch camera"
              >
                <RefreshCw className="h-5 w-5" />
              </button>
            ) : (
              !hasRemoteVideo && <div className="w-10" />
            )}
          </div>
        </div>

        {/* Floating Auto-Hiding Bottom Controls */}
        <div
          className={`absolute bottom-0 inset-x-0 px-6 pb-7 pt-10 flex items-center justify-center gap-5 bg-gradient-to-t from-black/75 via-black/30 to-transparent z-20 transition-all duration-300 ${
            showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nexcallManager.toggleMute();
            }}
            className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
              call.muted ? 'bg-white text-black' : 'bg-white/20 hover:bg-white/30 backdrop-blur-sm'
            }`}
            title={call.muted ? 'Unmute' : 'Mute'}
          >
            {call.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nexcallManager.toggleCamera();
            }}
            className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
              call.cameraEnabled ? 'bg-white text-black' : 'bg-white/20 hover:bg-white/30 backdrop-blur-sm'
            }`}
            title={call.cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
          >
            {call.cameraEnabled ? <Video className="h-6 w-6" /> : <VideoOff className="h-6 w-6" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nexcallManager.toggleScreenShare();
            }}
            className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
              call.screenShareEnabled ? 'bg-emerald-500 text-white' : 'bg-white/20 hover:bg-white/30 backdrop-blur-sm'
            }`}
            title={call.screenShareEnabled ? 'Stop sharing screen' : 'Share screen'}
          >
            {call.screenShareEnabled ? <MonitorOff className="h-6 w-6" /> : <Monitor className="h-6 w-6" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nexcallManager.endCall('hangup');
            }}
            className="h-14 w-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-xl"
            title="End call"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
        </div>
      </div>
    </>
  );
}
