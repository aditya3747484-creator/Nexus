import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Film,
  Images,
  Smartphone,
  ShieldCheck,
  Rocket,
  Check,
  Pause,
  Play,
  BellRing,
  Video,
  Keyboard,
  Heart
} from 'lucide-react';

export const APP_VERSION = 'v22.1 (Build 339)';
export const WELCOME_TOUR_HIDE_KEY = 'nexus_hide_welcome_v22_1_b339';

const SLIDES = [
  {
    icon: Sparkles,
    badge: 'Final Edition • v22.1',
    accent: 'from-indigo-500 via-violet-500 to-fuchsia-500',
    glow: 'bg-violet-500/30',
    title: 'Welcome to Nexus v22.1',
    subtitle: 'Build 339 marks the complete final release — 20 days of building on free-tier limits, polished for both phone and PC with rock-solid sync, themes, and speed.',
    highlights: [
      'Everything upgraded for both PC (bed-friendly keyboard control) and Phone (smoother scrolling & lighter GPU blur).',
      'Smart Cloudflare Pages entry now auto-returns to Fedora the moment your main server wakes up.',
      'Rebuilt animations and touch polish across Home, Chat, Status, and NexCall.'
    ]
  },
  {
    icon: BellRing,
    badge: 'New • Buzzer',
    accent: 'from-rose-500 via-red-500 to-amber-500',
    glow: 'bg-rose-500/30',
    title: 'One-Tap Partner Buzzer',
    subtitle: 'Need your partner in Chat right now? Arm Buzzer in the Hub and ring their phone or PC with an unmistakable alarm.',
    highlights: [
      'Both Buzzer controls now live cleanly inside miss Nat — keeping the Home screen and Chat header uncluttered.',
      'Live looping alarm, vibration loop, and full-screen “Stop & Open Chat” alert with 60s safety auto-stop.',
      'High-priority Web Push wakes locked phones and plays a notification chime when alerts are allowed.'
    ]
  },
  {
    icon: Video,
    badge: 'NexCall • PC',
    accent: 'from-sky-500 via-cyan-500 to-emerald-500',
    glow: 'bg-sky-500/30',
    title: 'Full-Screen Video Calls',
    subtitle: 'Video calls on PC now feel just like WhatsApp Desktop—clean edge-to-edge video with zero wasted bars.',
    highlights: [
      'Remote video fills 100% of the screen with translucent floating top and bottom controls.',
      'Controls auto-hide smoothly after 3 seconds of mouse stillness and reappear on any move or tap.',
      'Double-click the video (or tap the Fullscreen icon) for true borderless fullscreen.'
    ]
  },
  {
    icon: Heart,
    badge: 'Status • Stories',
    accent: 'from-pink-500 via-rose-500 to-purple-500',
    glow: 'bg-pink-500/30',
    title: 'Instagram-Style Status',
    subtitle: 'Tapping through 24h stories and reacting feels instant, smooth, and actually lands in Chat.',
    highlights: [
      'Tapping an emoji reaction now saves it on the story AND sends it straight into Chat with a green “Sent to Chat!” toast.',
      'Full-height left/right tap zones + bigger 44×44px arrows so forward/back never misses on phones.',
      'Fixed the stuck-paused mobile touch bug and added smooth 6.5s animated progress bars + arrow keys.'
    ]
  },
  {
    icon: Keyboard,
    badge: 'Lazy Mode',
    accent: 'from-amber-500 via-orange-500 to-rose-500',
    glow: 'bg-amber-500/30',
    title: 'Custom Keyboard Shortcuts',
    subtitle: 'Sitting in bed with the mouse far away? Jump anywhere in Nexus with two taps on the keyboard.',
    highlights: [
      'Press Ctrl+K anywhere for the fast Quick Command Palette—type “ch”, “ga”, “mu”, or “di” and hit Enter.',
      'Built-in defaults: Alt+H Home, Alt+C Chat, Alt+G Gallery, Alt+M Music, Alt+S Settings, Alt+L Launcher, Alt+D Disguise.',
      'Customize every shortcut anytime in Settings → Shortcuts (saved automatically to your browser).'
    ]
  },
  {
    icon: Smartphone,
    badge: 'Phone Smoothness',
    accent: 'from-emerald-500 via-teal-500 to-cyan-500',
    glow: 'bg-emerald-500/30',
    title: 'Faster, Jitter-Free Mobile',
    subtitle: 'Major mobile GPU & scroll tuning so Nexus stays crisp, cool, and responsive on every phone.',
    highlights: [
      'Auto-hiding mobile top bar now uses a cumulative scroll accumulator—no more bouncing or dancing while scrolling.',
      'Floating red Disguise eye ALWAYS stays visible and tappable even when the Chat keyboard pops open.',
      'Lighter mobile backdrop-blur layers and instant touch response eliminate lag and 300ms tap delays.'
    ]
  }
];

const AUTO_MS = 6500;

export default function WelcomeTourModal({ open, onClose }) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState('next'); // 'next' | 'prev'
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const [animKey, setAnimKey] = useState(0);
  const touchStartX = useRef(null);

  const goTo = useCallback((nextIdx, dir = 'next') => {
    setDirection(dir);
    setStep((nextIdx + SLIDES.length) % SLIDES.length);
    setAnimKey((k) => k + 1);
  }, []);

  const handleClose = useCallback(() => {
    if (dontShowAgain) {
      try { localStorage.setItem(WELCOME_TOUR_HIDE_KEY, '1'); } catch {}
    }
    onClose?.();
  }, [dontShowAgain, onClose]);

  const handleNext = useCallback(() => {
    if (step >= SLIDES.length - 1) handleClose();
    else goTo(step + 1, 'next');
  }, [step, goTo, handleClose]);

  const handlePrev = useCallback(() => {
    if (step <= 0) return;
    goTo(step - 1, 'prev');
  }, [step, goTo]);

  // Reset to slide 1 whenever opened
  useEffect(() => {
    if (open) {
      setStep(0);
      setDirection('next');
      setAutoPlay(true);
      setAnimKey((k) => k + 1);
    }
  }, [open]);

  // Auto-advance timer (pauses on last slide or when paused)
  useEffect(() => {
    if (!open || !autoPlay || step >= SLIDES.length - 1) return;
    const t = setTimeout(() => goTo(step + 1, 'next'), AUTO_MS);
    return () => clearTimeout(t);
  }, [open, autoPlay, step, goTo]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'ArrowRight') { setAutoPlay(false); handleNext(); }
      else if (e.key === 'ArrowLeft') { setAutoPlay(false); handlePrev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose, handleNext, handlePrev]);

  if (!open) return null;

  const slide = SLIDES[step];
  const Icon = slide.icon;
  const isLast = step === SLIDES.length - 1;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-md nx-tour-fade"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nexus What's New Slideshow"
    >
      <style>{`
        @keyframes nxTourFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes nxTourSlideNext {
          from { opacity: 0; transform: translateX(34px) scale(0.98); }
          to { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes nxTourSlidePrev {
          from { opacity: 0; transform: translateX(-34px) scale(0.98); }
          to { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes nxTourPop {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes nxTourFloat {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-6px) rotate(2deg); }
        }
        @keyframes nxTourBar {
          from { width: 0%; }
          to { width: 100%; }
        }
        .nx-tour-fade { animation: nxTourFade 220ms ease-out both; }
        .nx-tour-slide-next { animation: nxTourSlideNext 440ms cubic-bezier(0.16, 1, 0.3, 1) both; }
        .nx-tour-slide-prev { animation: nxTourSlidePrev 440ms cubic-bezier(0.16, 1, 0.3, 1) both; }
        .nx-tour-float { animation: nxTourFloat 3.6s ease-in-out infinite; }
        .nx-tour-pop { animation: nxTourPop 360ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .nx-tour-bar { animation: nxTourBar ${AUTO_MS}ms linear both; }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          if (e.touches.length === 1) touchStartX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null || e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(dx) > 48) {
            setAutoPlay(false);
            if (dx < 0) handleNext();
            else handlePrev();
          }
        }}
        style={{ backgroundColor: "var(--nx-surface)", color: "var(--nx-text)", borderColor: "var(--nx-border-strong)" }} className="relative w-full max-w-xl rounded-3xl border shadow-[0_32px_90px_rgba(0,0,0,0.45)] overflow-hidden"
      >
        {/* Ambient moving glow */}
        <div className={`pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl opacity-25 transition-colors duration-500 ${slide.glow}`} />
        <div className={`pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full blur-3xl opacity-20 transition-colors duration-500 ${slide.glow}`} />

        {/* Story-style Segmented Progress Bars */}
        <div className="relative z-10 flex items-center gap-1.5 px-4 pt-3.5 pb-1">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => { setAutoPlay(false); goTo(i, i >= step ? 'next' : 'prev'); }}
              aria-label={`Go to slide ${i + 1}`}
              style={{ backgroundColor: "var(--nx-border)" }} className="flex-1 h-1 rounded-full overflow-hidden"
            >
              {i < step && <div style={{ backgroundColor: "var(--nx-text)" }} className="h-full w-full opacity-60 rounded-full" />}
              {i === step && (
                <div
                  key={`bar-${animKey}-${autoPlay}`}
                  className={`h-full rounded-full bg-gradient-to-r ${slide.accent} ${autoPlay && !isLast ? 'nx-tour-bar' : 'w-full'}`}
                />
              )}
            </button>
          ))}
        </div>

        {/* Top controls */}
        <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-gradient-to-r ${slide.accent} text-white shadow-sm`}>
            {slide.badge}
          </span>
          <div className="flex items-center gap-1.5">
            {!isLast && (
              <button
                type="button"
                onClick={() => setAutoPlay((p) => !p)}
                title={autoPlay ? 'Pause slideshow' : 'Resume slideshow'}
                style={{ backgroundColor: "var(--nx-subtle)", color: "var(--nx-text)" }} className="p-1.5 rounded-full hover:opacity-80 transition-opacity"
              >
                {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              style={{ backgroundColor: "var(--nx-subtle)", color: "var(--nx-text)" }} className="p-1.5 rounded-full hover:opacity-80 transition-opacity"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Animated Slide Body */}
        <div
          key={animKey}
          className={`relative z-10 px-5 sm:px-7 pt-5 pb-4 space-y-4 ${
            direction === 'next' ? 'nx-tour-slide-next' : 'nx-tour-slide-prev'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className={`nx-tour-float h-14 w-14 sm:h-16 sm:w-16 rounded-2xl bg-gradient-to-br ${slide.accent} flex items-center justify-center shadow-xl shrink-0 ring-1 ring-white/25`}>
              <Icon className="h-7 w-7 sm:h-8 sm:w-8 text-white" />
            </div>
            <div className="min-w-0">
              <h2 style={{ color: "var(--nx-text)" }} className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
                {slide.title}
              </h2>
              <p style={{ color: "var(--nx-text-muted)" }} className="text-[11px] font-semibold mt-0.5">
                {APP_VERSION} · Slide {step + 1} of {SLIDES.length}
              </p>
            </div>
          </div>

          <p style={{ color: "var(--nx-text)" }} className="text-xs sm:text-sm leading-relaxed opacity-90">
            {slide.subtitle}
          </p>

          <ul className="space-y-2.5">
            {slide.highlights.map((text, idx) => (
              <li
                key={idx}
                style={{ animationDelay: `${80 + idx * 75}ms`, backgroundColor: "var(--nx-subtle)", borderColor: "var(--nx-border)", color: "var(--nx-text)" }}
                className="nx-tour-pop flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-[13px] leading-snug"
              >
                <span className={`mt-0.5 h-4 w-4 rounded-full bg-gradient-to-br ${slide.accent} flex items-center justify-center shrink-0`}>
                  <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer Controls */}
        <div style={{ borderColor: "var(--nx-border)", backgroundColor: "var(--nx-subtle)" }} className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 sm:px-7 py-4 border-t">
          <label style={{ color: "var(--nx-text-muted)" }} className="inline-flex items-center gap-2 text-[11px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="rounded border-white/25 bg-white/10 accent-violet-500"
            />
            Don’t show again
          </label>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => { setAutoPlay(false); handlePrev(); }}
              disabled={step === 0}
              style={{ borderColor: "var(--nx-border-strong)", color: "var(--nx-text)", backgroundColor: "var(--nx-surface)" }} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold disabled:opacity-35 transition-opacity hover:opacity-85"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            <button
              type="button"
              onClick={() => { setAutoPlay(false); handleNext(); }}
              className={`inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-gradient-to-r ${slide.accent} text-xs font-bold text-white shadow-lg hover:brightness-110 transition-all`}
            >
              {isLast ? (
                <>Done <Check className="h-4 w-4" /></>
              ) : (
                <>Next <ChevronRight className="h-4 w-4" /></>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
