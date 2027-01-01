import { useEffect, useRef, useState } from 'react';
import { Sparkles, Heart, X, ArrowRight, Gift } from 'lucide-react';
import { apiFetch } from '../api/client.js';

export const NEW_YEAR_SEEN_KEY = 'nexus_ny2027_seen_v1';

// Edit these lines anytime if you want to customize your message!
const CUSTOM_NOTE =
  'Thank you for making 2026 so bright, funny, and unforgettable. Every late-night chat, every call, and every silly moment with you meant the world to me. Here is to an even happier 2027 together.';

const WISH_CARDS = [
  { emoji: '🌙', title: 'For 2026', text: 'Every laugh, every late-night talk, and every memory we made.' },
  { emoji: '✨', title: 'For 2027', text: 'More smiles, more calls, bigger dreams, and calmer days.' },
  { emoji: '❤️', title: 'Always', text: 'No matter how busy life gets, I’m always just one message away.' }
];

function playSoftChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // Warm C major arpeggio
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.8);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1800);
  } catch {}
}

export default function NewYearSurpriseModal({ userName = '', onClose, onOpenChat }) {
  const [opened, setOpened] = useState(false);
  const [hugSent, setHugSent] = useState(false);
  const [sendingHug, setSendingHug] = useState(false);
  const canvasRef = useRef(null);
  const burstFnRef = useRef(null);

  // Lightweight, smooth golden fireworks & confetti canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = null;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const colors = ['#fde047', '#f472b6', '#a78bfa', '#38bdf8', '#fb7185', '#fef08a', '#ffffff'];
    const particles = [];

    const spawnBurst = (cx, cy, count = 34) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 1.6 + Math.random() * 4.4;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8,
          r: 1.8 + Math.random() * 2.6,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.012,
          color: colors[Math.floor(Math.random() * colors.length)]
        });
      }
      // Cap particles so phones always stay silky smooth
      if (particles.length > 220) particles.splice(0, particles.length - 220);
    };

    burstFnRef.current = (count = 46) => {
      spawnBurst(width * 0.5, height * 0.34, count);
      spawnBurst(width * 0.25, height * 0.28, Math.round(count * 0.65));
      spawnBurst(width * 0.75, height * 0.28, Math.round(count * 0.65));
    };

    // Initial welcoming bursts
    spawnBurst(width * 0.3, height * 0.24, 28);
    setTimeout(() => spawnBurst(width * 0.7, height * 0.22, 28), 450);

    const autoTimer = setInterval(() => {
      spawnBurst(
        width * (0.18 + Math.random() * 0.64),
        height * (0.15 + Math.random() * 0.32),
        22
      );
    }, 1800);

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.055; // gentle gravity
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearInterval(autoTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const handleOpenSurprise = () => {
    setOpened(true);
    playSoftChime();
    burstFnRef.current?.(52);
  };

  const handleSendHug = async () => {
    if (sendingHug || hugSent) return;
    setSendingHug(true);
    burstFnRef.current?.(56);
    playSoftChime();
    try {
      const clientMessageId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ny27-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          body: 'Happy New Year 2027! 🎉❤️ Thank you for the surprise — sending you the biggest hug! 🤗✨',
          clientMessageId
        })
      });
      setHugSent(true);
    } catch {
      setHugSent(true);
    } finally {
      setSendingHug(false);
    }
  };

  const handleFinish = (openChat = false) => {
    try {
      localStorage.setItem(NEW_YEAR_SEEN_KEY, '1');
    } catch {}
    onClose?.();
    if (openChat) onOpenChat?.();
  };

  const firstName = userName ? String(userName).trim().split(/\s+/)[0] : '';

  return (
    <div className="fixed inset-0 z-[160] bg-[#070612] text-white flex items-center justify-center p-4 overflow-y-auto">
      <style>{`
        @keyframes nyShimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        @keyframes nyFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-7px); }
        }
        @keyframes nyPop {
          from { opacity: 0; transform: translateY(16px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .ny-shimmer {
          background-image: linear-gradient(90deg, #fde047, #f472b6, #a78bfa, #fde047);
          background-size: 200% auto;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: nyShimmer 3.8s linear infinite;
        }
        .ny-float { animation: nyFloat 3.2s ease-in-out infinite; }
        .ny-pop { animation: nyPop 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
      `}</style>

      {/* Soft ambient glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(167,139,250,0.22),transparent_55%),radial-gradient(circle_at_20%_80%,rgba(244,114,182,0.18),transparent_50%),radial-gradient(circle_at_80%_75%,rgba(253,224,71,0.14),transparent_50%)]" />

      {/* Fireworks canvas */}
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 w-full h-full z-0" />

      {/* Close button */}
      <button
        type="button"
        onClick={() => handleFinish(false)}
        aria-label="Close New Year surprise"
        className="fixed top-4 right-4 z-20 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white/80 transition-colors"
      >
        <X className="h-5 w-5" />
      </button>

      {!opened ? (
        /* Step 1: Sealed glowing invitation */
        <div className="relative z-10 w-full max-w-md rounded-3xl border border-amber-300/30 bg-white/[0.06] backdrop-blur-md p-7 sm:p-8 text-center shadow-[0_30px_90px_rgba(0,0,0,0.6)] ny-pop">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-amber-300 via-pink-400 to-violet-500 flex items-center justify-center shadow-2xl ny-float">
            <Gift className="h-8 w-8 text-white" />
          </div>

          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200/90">
            Special Midnight Delivery
          </p>
          <h1 className="mt-2 text-5xl sm:text-6xl font-black tracking-tight ny-shimmer">
            2027
          </h1>
          <p className="mt-3 text-sm sm:text-base text-zinc-200 leading-relaxed">
            {firstName ? `Hey ${firstName}, ` : 'Hey, '}someone made a little New Year surprise just for you.
          </p>

          <button
            type="button"
            onClick={handleOpenSurprise}
            className="mt-7 w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-400 via-pink-500 to-violet-500 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-[0_12px_35px_rgba(236,72,153,0.45)] hover:opacity-95 active:scale-[0.98] transition-all"
          >
            <Sparkles className="h-4 w-4" />
            Open Your Surprise
          </button>
        </div>
      ) : (
        /* Step 2: Heartfelt New Year Card */
        <div className="relative z-10 w-full max-w-lg rounded-3xl border border-white/15 bg-[#100d21]/90 backdrop-blur-md p-6 sm:p-8 text-center shadow-[0_32px_100px_rgba(0,0,0,0.75)] space-y-5 ny-pop my-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[11px] font-bold tracking-wide">
            <Sparkles className="h-3.5 w-3.5" />
            HAPPY NEW YEAR 2027
          </div>

          <div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight ny-shimmer leading-tight">
              Happy New Year{firstName ? `, ${firstName}` : ''}! ❤️
            </h1>
            <p className="mt-3 text-xs sm:text-sm text-zinc-200/95 leading-relaxed max-w-md mx-auto">
              {CUSTOM_NOTE}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
            {WISH_CARDS.map((card, i) => (
              <div
                key={card.title}
                style={{ animationDelay: `${100 + i * 90}ms` }}
                className="ny-pop rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 space-y-1"
              >
                <div className="text-lg leading-none">{card.emoji}</div>
                <div className="text-xs font-bold text-amber-200 pt-0.5">{card.title}</div>
                <p className="text-[11px] text-zinc-300 leading-snug">{card.text}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleSendHug}
              disabled={sendingHug}
              className={`w-full py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                hugSent
                  ? 'bg-emerald-500 text-black'
                  : 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-lg hover:opacity-95'
              }`}
            >
              <Heart className="h-4 w-4 fill-current" />
              {hugSent ? 'Hug sent in Chat! ❤️' : sendingHug ? 'Sending...' : 'Send a New Year Hug'}
            </button>
            <button
              type="button"
              onClick={() => handleFinish(hugSent)}
              className="w-full sm:w-auto shrink-0 py-3 px-5 rounded-2xl border border-white/20 bg-white/[0.08] hover:bg-white/15 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>{hugSent ? 'Open Chat' : 'Enter Nexus'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
