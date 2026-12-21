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
  Play
} from 'lucide-react';

export const APP_VERSION = 'v20 (Build 272)';
export const WELCOME_TOUR_HIDE_KEY = 'nexus_hide_welcome_v20_b272';

const SLIDES = [
  {
    icon: Sparkles,
    badge: 'What’s New',
    accent: 'from-indigo-500 via-violet-500 to-fuchsia-500',
    glow: 'bg-violet-500/25',
    title: 'Welcome to Nexus v20',
    subtitle: 'Build 272 brings a faster, cleaner, phone-first Nexus—redesigned for smooth scrolling, instant media, and real cloud speed.',
    highlights: [
      'Unified frosted-glass theme across Home, Together, Collections, Settings & NexAI.',
      'Reorganized 4-group sidebar on both PC and Phone: Connect, Watch & Listen, Space & Memories, and System.',
      'Smarter mobile PWA performance with stacked blurs toned down on phones while keeping desktop rich.'
    ]
  },
  {
    icon: Film,
    badge: 'Reels Theater',
    accent: 'from-rose-500 via-pink-500 to-orange-500',
    glow: 'bg-pink-500/25',
    title: 'Turbo Reels & Shorts',
    subtitle: 'Built to feel like a real standalone Reels app—light on memory, unmuted by default, and always ready for the next swipe.',
    highlights: [
      'Lean 2-video engine: keeps your current Short and 1 pre-buffered next Short ready with proper YouTube handshake.',
      'YouTube Settings & Quality gear stays visible by default (toggle CC anytime for Clean View).',
      'New Saved tab right inside Reels, direct E2EE Share to Chat, and 5,000-ID + title cache so watched videos stay hidden.'
    ]
  },
  {
    icon: Images,
    badge: 'Cloud Gallery',
    accent: 'from-sky-500 via-cyan-500 to-emerald-500',
    glow: 'bg-cyan-500/25',
    title: 'Fast Cloud Gallery & Zoom',
    subtitle: 'Scroll through hundreds of shared photos and videos without lag—full quality opens only when you tap.',
    highlights: [
      'Smart 360px cached thumbnails load lazily in the grid so mobile memory stays super light.',
      'Video poster cards stop background video downloads until you tap Play, with smoother mobile playback & Retry.',
      'Built-in pinch, double-tap, wheel, and button zoom (up to 4x) with drag-to-pan, swipe nav, and a position counter.'
    ]
  },
  {
    icon: Smartphone,
    badge: 'Phone First',
    accent: 'from-amber-500 via-orange-500 to-rose-500',
    glow: 'bg-amber-500/25',
    title: 'Cleaner Mobile Navigation',
    subtitle: 'Everything you actually use is now one thumb-tap away—zero overlapping bars or crowded menus.',
    highlights: [
      'Replaced the old More button with Reels across every mobile bar (Home · Chat · NexTune · Nextube · Reels).',
      'Non-overlapping 2-row Reels top bar on phones so Mute never collides with For You.',
      'Global effects (snow, rain, stars) pause and Miss Nat calms down inside Reels so playback stays silky smooth.'
    ]
  },
  {
    icon: ShieldCheck,
    badge: 'AI & Security',
    accent: 'from-emerald-500 via-teal-500 to-cyan-500',
    glow: 'bg-emerald-500/25',
    title: 'DeepSeek AI & Nexus Guardian',
    subtitle: 'More brainpower for NexAI and stronger protection & cleaning tools under the hood.',
    highlights: [
      'Native DeepSeek Chat & Reasoner support wired into the NexAI Worker alongside Gemini.',
      'Nexus Guardian dashboard: Scan → Preview → Confirm cleaning, security event monitoring, and live server watch.',
      'Faster Render Secondary keep-alive checks every 4 minutes with automatic startup wake-up.'
    ]
  },
  {
    icon: Rocket,
    badge: 'All Set',
    accent: 'from-fuchsia-500 via-violet-500 to-indigo-500',
    glow: 'bg-fuchsia-500/25',
    title: 'Ready to Explore!',
    subtitle: 'Tap the version badge in the sidebar anytime to replay this tour. Here’s to your fastest Nexus yet.',
    highlights: [
      'Swipe between slides or use ← / → arrow keys on PC.',
      'Keep private files encrypted in your personal corner—synced across Fedora, Cloud Relay & Android APK.',
      'Tip: After every update, close and reopen the phone app (or Ctrl+Shift+R on PC) to grab the latest build.'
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
        .nx-tour-slide-next { animation: nxTourSlideNext 380ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .nx-tour-slide-prev { animation: nxTourSlidePrev 380ms cubic-bezier(0.22, 1, 0.36, 1) both; }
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
        className="relative w-full max-w-xl rounded-3xl border border-white/15 bg-[#0c0d16]/95 text-white shadow-[0_32px_90px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        {/* Ambient moving glow */}
        <div className={`pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl transition-colors duration-500 ${slide.glow}`} />
        <div className={`pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full blur-3xl opacity-60 transition-colors duration-500 ${slide.glow}`} />

        {/* Story-style Segmented Progress Bars */}
        <div className="relative z-10 flex items-center gap-1.5 px-4 pt-3.5 pb-1">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => { setAutoPlay(false); goTo(i, i >= step ? 'next' : 'prev'); }}
              aria-label={`Go to slide ${i + 1}`}
              className="flex-1 h-1 rounded-full bg-white/15 overflow-hidden"
            >
              {i < step && <div className="h-full w-full bg-white/85 rounded-full" />}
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
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
              >
                {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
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
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight text-white">
                {slide.title}
              </h2>
              <p className="text-[11px] font-semibold text-zinc-400 mt-0.5">
                {APP_VERSION} · Slide {step + 1} of {SLIDES.length}
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm leading-relaxed text-zinc-200/95">
            {slide.subtitle}
          </p>

          <ul className="space-y-2.5">
            {slide.highlights.map((text, idx) => (
              <li
                key={idx}
                style={{ animationDelay: `${80 + idx * 75}ms` }}
                className="nx-tour-pop flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs sm:text-[13px] text-zinc-100 leading-snug"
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
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 sm:px-7 py-4 border-t border-white/10 bg-black/25">
          <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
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
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/15 text-xs font-semibold disabled:opacity-30 transition-colors"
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
