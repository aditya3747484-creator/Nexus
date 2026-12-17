import React, { useEffect, useRef, useState } from 'react';
import { Server, Cloud, ArrowRight, CheckCircle2 } from 'lucide-react';
import { getActiveServerTarget } from '../utils/serverConfig.js';

export default function ServerSwitchOverlay() {
  const [transition, setTransition] = useState(null); // { to: 'primary' | 'secondary', phase: 'moving' | 'done' | 'exit' }
  const timersRef = useRef([]);

  useEffect(() => {
    const clearTimers = () => {
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current = [];
    };

    const onSwitched = (ev) => {
      const to = ev?.detail?.target === 'secondary' || ev?.detail?.target === 'primary'
        ? ev.detail.target
        : getActiveServerTarget();
      clearTimers();
      setTransition({ to, phase: 'moving' });

      timersRef.current.push(
        setTimeout(() => {
          setTransition((prev) => (prev ? { ...prev, phase: 'done' } : null));
        }, 1250),
        setTimeout(() => {
          setTransition((prev) => (prev ? { ...prev, phase: 'exit' } : null));
        }, 2150),
        setTimeout(() => {
          setTransition(null);
        }, 2600)
      );
    };

    window.addEventListener('nexus-server-switched', onSwitched);
    return () => {
      clearTimers();
      window.removeEventListener('nexus-server-switched', onSwitched);
    };
  }, []);

  if (!transition) return null;

  const toSecondary = transition.to === 'secondary';
  const isDone = transition.phase === 'done' || transition.phase === 'exit';
  const isExit = transition.phase === 'exit';

  const fromLabel = toSecondary ? 'Fedora' : 'Secondary';
  const toLabel = toSecondary ? 'Secondary' : 'Fedora';
  const title = isDone
    ? (toSecondary ? 'Connected to Secondary' : 'Back on Fedora Primary')
    : (toSecondary ? 'Switching to Secondary Server' : 'Returning to Fedora Primary');
  const subtitle = toSecondary
    ? 'Seamless failover · chats, media & live sync stay active'
    : 'Home server online · syncing latest updates';

  const beamGradient = toSecondary
    ? 'linear-gradient(90deg, #10b981, #8b5cf6)'
    : 'linear-gradient(90deg, #8b5cf6, #10b981)';
  const accentRing = toSecondary
    ? 'border-violet-500/40 shadow-violet-500/20'
    : 'border-emerald-500/40 shadow-emerald-500/20';

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 top-14 sm:top-16 z-[120] flex justify-center px-4 transition-all duration-400 ${
        isExit ? 'opacity-0 -translate-y-3 scale-95' : 'opacity-100 translate-y-0 scale-100'
      }`}
    >
      <style>{`
        @keyframes nxPacketTravel {
          0%   { left: 6%;  opacity: 0; transform: translateY(-50%) scale(0.7); }
          15%  { opacity: 1; transform: translateY(-50%) scale(1); }
          85%  { opacity: 1; transform: translateY(-50%) scale(1); }
          100% { left: 94%; opacity: 0; transform: translateY(-50%) scale(0.7); }
        }
        @keyframes nxNodePulse {
          0%, 100% { transform: scale(1); }
          50%      { transform: scale(1.1); }
        }
        @keyframes nxBeamFill {
          0%   { transform: scaleX(0); }
          100% { transform: scaleX(1); }
        }
      `}</style>

      <div
        className={`w-full max-w-sm rounded-2xl border bg-zinc-950/90 backdrop-blur-xl px-4 py-3.5 shadow-2xl text-white ${accentRing}`}
      >
        <div className="flex items-center justify-between gap-3">
          {/* Source Node */}
          <div className="flex flex-col items-center gap-1 w-16 shrink-0">
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center border transition-all duration-300 ${
                toSecondary
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 opacity-70'
                  : 'border-violet-500/30 bg-violet-500/10 text-violet-400 opacity-70'
              }`}
            >
              {toSecondary ? <Server className="h-4 w-4" /> : <Cloud className="h-4 w-4" />}
            </div>
            <span className="text-[10px] font-medium text-zinc-400">{fromLabel}</span>
          </div>

          {/* Animated Signal Bridge */}
          <div className="relative flex-1 h-8 flex items-center">
            <div className="w-full h-1 rounded-full bg-zinc-800 overflow-hidden relative">
              <div
                className="h-full w-full origin-left rounded-full"
                style={{
                  background: beamGradient,
                  animation: 'nxBeamFill 1.15s cubic-bezier(0.22, 1, 0.36, 1) forwards'
                }}
              />
            </div>

            {!isDone && (
              <>
                <span
                  className="absolute top-1/2 h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]"
                  style={{ animation: 'nxPacketTravel 1.1s ease-in-out infinite' }}
                />
                <span
                  className="absolute top-1/2 h-2 w-2 rounded-full bg-white/80"
                  style={{ animation: 'nxPacketTravel 1.1s ease-in-out 0.35s infinite' }}
                />
              </>
            )}

            {isDone && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div
                  className={`h-6 w-6 rounded-full flex items-center justify-center bg-zinc-950 border ${
                    toSecondary ? 'border-violet-400 text-violet-300' : 'border-emerald-400 text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
            )}
          </div>

          {/* Destination Node */}
          <div className="flex flex-col items-center gap-1 w-16 shrink-0">
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center border transition-all duration-300 ${
                toSecondary
                  ? 'border-violet-400/70 bg-violet-500/20 text-violet-300 shadow-[0_0_18px_rgba(139,92,246,0.45)]'
                  : 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.45)]'
              }`}
              style={{ animation: isDone ? 'none' : 'nxNodePulse 0.9s ease-in-out infinite' }}
            >
              {toSecondary ? <Cloud className="h-4 w-4" /> : <Server className="h-4 w-4" />}
            </div>
            <span className={`text-[10px] font-semibold ${toSecondary ? 'text-violet-300' : 'text-emerald-300'}`}>
              {toLabel}
            </span>
          </div>
        </div>

        <div className="mt-2.5 text-center">
          <div className="text-xs font-semibold tracking-tight flex items-center justify-center gap-1.5">
            {!isDone && <ArrowRight className={`h-3 w-3 animate-pulse ${toSecondary ? 'text-violet-400' : 'text-emerald-400'}`} />}
            <span>{title}</span>
          </div>
          <p className="text-[10.5px] text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
