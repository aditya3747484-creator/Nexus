import { useEffect, useRef, useState, useCallback } from 'react';
import { BellRing, BellOff, MessageCircle, VolumeX, Volume2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';

// Shared unlocked AudioContext so browsers allow loud sound when a socket ring arrives
let sharedAudioCtx = null;
let audioUnlocked = false;
let cachedSirenUrl = null;

function getSharedAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
  return sharedAudioCtx;
}

// Generate a real looping dual-tone WAV buzzer siren in memory (works as HTML5 <audio> fallback)
function getSirenWavUrl() {
  if (cachedSirenUrl) return cachedSirenUrl;
  const sampleRate = 22050;
  const durationSec = 1.0;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let amp = 0;
    // Two loud urgent beeps + short pause per second
    if (t < 0.22) amp = Math.sin(2 * Math.PI * 880 * t) * 0.75 + Math.sin(2 * Math.PI * 1760 * t) * 0.2;
    else if (t >= 0.30 && t < 0.55) amp = Math.sin(2 * Math.PI * 1175 * t) * 0.75 + Math.sin(2 * Math.PI * 2350 * t) * 0.2;
    else if (t >= 0.62 && t < 0.85) amp = Math.sin(2 * Math.PI * 988 * t) * 0.75;
    const sample = Math.max(-1, Math.min(1, amp));
    view.setInt16(44 + i * 2, sample * 0x7fff, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedSirenUrl = URL.createObjectURL(blob);
  return cachedSirenUrl;
}

// Unlock Web Audio on the very first user tap/click/key anywhere in Nexus
function installAudioUnlockListener() {
  const unlock = () => {
    try {
      const ctx = getSharedAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().then(() => { audioUnlocked = true; }).catch(() => {});
      } else if (ctx) {
        audioUnlocked = true;
      }
      // Play a tiny silent tick to guarantee iOS/Android Safari/Chrome unlock
      if (ctx && audioUnlocked) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.02);
      }
    } catch {}
    if (audioUnlocked) {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('touchstart', unlock, true);
  return () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
  };
}

function startBuzzerAlarm(onBlocked) {
  let stopped = false;
  let audioEl = null;
  let pulseTimer = null;
  let vibInterval = null;

  // Engine A: HTML5 looping <audio> with generated siren WAV
  try {
    audioEl = new Audio(getSirenWavUrl());
    audioEl.loop = true;
    audioEl.volume = 1.0;
    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        onBlocked?.(true);
      });
    }
  } catch {
    onBlocked?.(true);
  }

  // Engine B: Shared Web Audio oscillator backup pulse
  const playPulse = () => {
    if (stopped) return;
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => onBlocked?.(true));
      }
      if (ctx.state !== 'running') return;
      onBlocked?.(false);
      const now = ctx.currentTime;
      [880, 1175].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.22);
        gain.gain.setValueAtTime(0.001, now + i * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.45, now + i * 0.22 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.20);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.22);
        osc.stop(now + i * 0.22 + 0.21);
      });
    } catch {}
  };

  playPulse();
  pulseTimer = setInterval(playPulse, 950);

  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate([500, 150, 500, 150]);
      vibInterval = setInterval(() => {
        if (!stopped) navigator.vibrate?.([500, 150, 500, 150]);
      }, 1500);
    } catch {}
  }

  return () => {
    stopped = true;
    if (pulseTimer) clearInterval(pulseTimer);
    if (vibInterval) clearInterval(vibInterval);
    try { navigator.vibrate?.(0); } catch {}
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
      } catch {}
      audioEl = null;
    }
  };
}

// 1. Global Ring Overlay — loops FOREVER until you press Stop Buzzer
export function BuzzerRingOverlay({ socket, onOpenChat }) {
  const [incoming, setIncoming] = useState(null);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const stopAlarmRef = useRef(null);

  useEffect(() => installAudioUnlockListener(), []);

  const stopLocalAlarm = useCallback(() => {
    if (stopAlarmRef.current) {
      stopAlarmRef.current();
      stopAlarmRef.current = null;
    }
    setSoundBlocked(false);
  }, []);

  useEffect(() => {
    let active = true;
    const syncStatus = () => {
      apiFetch('/api/buzzer/status')
        .then((res) => {
          if (!active) return;
          setIncoming(res?.incomingRing || null);
        })
        .catch(() => {});
    };
    syncStatus();
    const id = setInterval(syncStatus, 10000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onRing = (payload) => setIncoming(payload || { fromName: 'Partner' });
    const onStop = () => setIncoming(null);
    socket.on('buzzer:ring', onRing);
    socket.on('buzzer:stop', onStop);
    return () => {
      socket.off('buzzer:ring', onRing);
      socket.off('buzzer:stop', onStop);
    };
  }, [socket]);

  useEffect(() => {
    if (incoming) {
      stopLocalAlarm();
      stopAlarmRef.current = startBuzzerAlarm((blocked) => setSoundBlocked(blocked));
    } else {
      stopLocalAlarm();
    }
    return stopLocalAlarm;
  }, [incoming, stopLocalAlarm]);

  const forcePlaySound = () => {
    try {
      const ctx = getSharedAudioContext();
      ctx?.resume?.().catch(() => {});
    } catch {}
    stopLocalAlarm();
    stopAlarmRef.current = startBuzzerAlarm((blocked) => setSoundBlocked(blocked));
  };

  if (!incoming) return null;

  const handleStop = async (openChat = false) => {
    stopLocalAlarm();
    setIncoming(null);
    try {
      await apiFetch('/api/buzzer/stop', { method: 'POST' });
    } catch {}
    if (openChat) onOpenChat?.();
  };

  return (
    <div className="fixed inset-0 z-[140] bg-gradient-to-b from-rose-950/95 via-black/95 to-black text-white flex flex-col items-center justify-center p-6 text-center animate-fade-in">
      <div className="h-24 w-24 rounded-full bg-rose-500/20 border-2 border-rose-400 flex items-center justify-center animate-bounce shadow-[0_0_50px_rgba(244,63,94,0.6)]">
        <BellRing className="h-12 w-12 text-rose-300" />
      </div>
      <h2 className="mt-6 text-2xl font-extrabold tracking-tight">
        {incoming.fromName || 'Partner'} is buzzing you!
      </h2>
      <p className="mt-2 text-sm text-rose-200/85 max-w-xs">
        Rings continuously until you tap Stop Buzzer.
      </p>

      {soundBlocked && (
        <button
          type="button"
          onClick={forcePlaySound}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-400 text-black text-xs font-extrabold shadow-lg animate-pulse"
        >
          <Volume2 className="h-4 w-4" />
          Tap to Turn On Alarm Sound
        </button>
      )}

      <div className="mt-8 flex flex-col sm:flex-row items-center gap-3 w-full max-w-xs">
        <button
          type="button"
          onClick={() => handleStop(true)}
          className="w-full py-3.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-transform"
        >
          <MessageCircle className="h-4 w-4" />
          Stop &amp; Open Chat
        </button>
        <button
          type="button"
          onClick={() => handleStop(false)}
          className="w-full py-3.5 px-5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-transform"
        >
          <VolumeX className="h-4 w-4" />
          Stop Buzzer
        </button>
      </div>
    </div>
  );
}

// 2. Hub Toggle — Turn YOUR account's buzzer ON/OFF from the Hub
export function HubBuzzerToggle({ className = '' }) {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch('/api/buzzer/status')
      .then((res) => {
        if (alive && typeof res?.myEnabled === 'boolean') setEnabled(res.myEnabled);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const toggle = async () => {
    if (loading) return;
    setLoading(true);
    const next = !enabled;
    try {
      await apiFetch('/api/buzzer/toggle', {
        method: 'POST',
        body: JSON.stringify({ enabled: next })
      });
      setEnabled(next);
      window.dispatchEvent(new CustomEvent('nexus-buzzer-changed', { detail: { myEnabled: next } }));
    } catch {} finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={loading}
      title={enabled ? 'Buzzer is ON — partner can buzz you' : 'Turn on Buzzer so partner can ring you'}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all active:scale-95 ${
        enabled
          ? 'bg-rose-500/20 border-rose-400/50 text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
          : 'nx-border nx-text-muted hover:bg-white/10'
      } ${className}`}
    >
      {enabled ? <BellRing className="h-3.5 w-3.5 animate-pulse" /> : <BellOff className="h-3.5 w-3.5" />}
      <span>{enabled ? 'Buzzer ON' : 'Buzzer'}</span>
    </button>
  );
}

// 3. Chat Button — Always visible in Chat header so both users can find it easily
export function ChatBuzzerButton() {
  const [partnerEnabled, setPartnerEnabled] = useState(false);
  const [partnerName, setPartnerName] = useState('Partner');
  const [ringing, setRinging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState('');

  const refresh = useCallback(() => {
    apiFetch('/api/buzzer/status')
      .then((res) => {
        setPartnerEnabled(Boolean(res?.partnerEnabled));
        if (res?.partnerName) setPartnerName(res.partnerName);
        setRinging(Boolean(res?.outgoingRing));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    const onChanged = () => refresh();
    window.addEventListener('nexus-buzzer-changed', onChanged);
    return () => {
      clearInterval(id);
      window.removeEventListener('nexus-buzzer-changed', onChanged);
    };
  }, [refresh]);

  const showHint = (msg) => {
    setHint(msg);
    setTimeout(() => setHint(''), 2800);
  };

  const handleClick = async () => {
    if (busy) return;
    if (!partnerEnabled && !ringing) {
      showHint(`Ask ${partnerName} to turn on Buzzer in Hub!`);
      return;
    }
    setBusy(true);
    try {
      if (ringing) {
        await apiFetch('/api/buzzer/stop', { method: 'POST' });
        setRinging(false);
      } else {
        await apiFetch('/api/buzzer/ring', { method: 'POST' });
        setRinging(true);
      }
    } catch (err) {
      showHint(err?.message || 'Could not ring buzzer.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        title={
          ringing
            ? `Stop ringing ${partnerName}`
            : partnerEnabled
              ? `Press Buzzer to ring ${partnerName}`
              : `${partnerName}'s buzzer is OFF (tap for info)`
        }
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all active:scale-95 shrink-0 ${
          ringing
            ? 'bg-rose-600 text-white animate-pulse shadow-lg'
            : partnerEnabled
              ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50 hover:bg-amber-500/35'
              : 'nx-border border text-zinc-400 hover:bg-white/10 opacity-75'
        }`}
      >
        {partnerEnabled || ringing ? (
          <BellRing className="h-3.5 w-3.5" />
        ) : (
          <BellOff className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">
          {ringing ? 'Stop Buzzer' : partnerEnabled ? 'Press Buzzer' : 'Buzzer Off'}
        </span>
        <span className="sm:hidden">{ringing ? 'Stop' : 'Buzz'}</span>
      </button>

      {hint && (
        <div className="absolute right-0 top-full mt-2 z-50 w-52 px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-[11px] text-white shadow-xl text-center">
          {hint}
        </div>
      )}
    </div>
  );
}
