import { useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  MessageSquare,
  Film,
  Heart,
  ShieldCheck,
  Cloud,
  Check
} from 'lucide-react';

export const APP_VERSION = 'v6.0.0';
export const WELCOME_TOUR_HIDE_KEY = 'nexus_hide_welcome_v600';

const SLIDES = [
  {
    icon: Sparkles,
    badge: 'Overview',
    title: `Welcome to Nexus ${APP_VERSION}`,
    subtitle: 'Your private, always-available two-person corner—now with account-bound themes, ambient effects, and real-time media sync.',
    highlights: [
      'Account-bound themes & live ambient effects (Snow, Rain, Hearts, Starlight) that stay saved across every device and Incognito.',
      'Swipe smoothly between Home, Chat, Together & Plans with full-screen Chat and phone back-gesture support.',
      'Single-link auto-routing (nexus-aditya.pages.dev) connects directly to Fedora when reachable or falls back to Relay.'
    ]
  },
  {
    icon: MessageSquare,
    badge: '3-Layer Messaging',
    title: 'Full-Width Chat & Accurate Timestamps',
    subtitle: 'Clean mobile & desktop messaging that never misses a beat—even when Fedora sleeps.',
    highlights: [
      'Full-width Chat with tap-to-select message bubbles, quick reactions, replies, edits, copy, and favourites.',
      'Live Last Seen & second-accurate timestamps (tap any bubble to inspect exact seconds & read time).',
      'Automatic Cloudflare Worker + D1 Relay & local IndexedDB failover when Fedora is offline.'
    ]
  },
  {
    icon: Film,
    badge: 'Listen & Watch Together',
    title: 'Synced Music, Jellyfin & Mini-Games',
    subtitle: 'Listen and watch together in real time without leaving Nexus.',
    highlights: [
      'Listen Together music sync with one-tap Sync buttons beside every song and in the persistent player bar.',
      'Jellyfin Watch Together syncs movies & TV episodes (play, pause, seek, and Compatibility Mode) across both accounts.',
      'Built-in two-player mini-games right inside the app.'
    ]
  },
  {
    icon: Heart,
    badge: 'Shared Space & Hub',
    title: 'Stories, Floating Hub & Collections',
    subtitle: 'Your daily moments, quick chat, notes, and shared plans all in one place.',
    highlights: [
      'Instagram-style 24-hour circular Story rings, vibrant Mood panel, and priority alerts for Chat & Jellyfin.',
      'Floating Cat Hub (miss Nat) with Notes, Mini Music Player, and Quick Chat tabs accessible from any screen.',
      'Together view, Plans & Collections that auto-organize YouTube & Shorts, Saved Links, and Favourite Messages.'
    ]
  },
  {
    icon: ShieldCheck,
    badge: 'Privacy & Disguise',
    title: 'Stealth Disguise, Devices & Recovery',
    subtitle: 'Full privacy and control over your space, logins, and connected devices.',
    highlights: [
      'Per-account App Disguise with a draggable Quick-Hide button that opens into a personal-only Nexus Music space.',
      'Active session & device tracking (OS, browser, approximate IP) with instant revocation and one-time recovery codes.',
      'End-to-end encrypted chat and PBKDF2-SHA256 salted verifiers keep offline Relay login secure.'
    ]
  },
  {
    icon: Cloud,
    badge: 'Auto-Sync',
    title: 'Seamless Background Sync',
    subtitle: 'Everything reconciles automatically the moment Fedora wakes up.',
    highlights: [
      'Relay messages are deduplicated by UUID and synced permanently into PostgreSQL.',
      'Account preferences (theme & ambient effects) persist in PostgreSQL across every login.',
      'Lightweight offline cache so Nexus opens fast even on slow mobile data.'
    ]
  }
];

export default function WelcomeTourModal({ open, onClose }) {
  const [step, setStep] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(() => {
    try {
      return localStorage.getItem(WELCOME_TOUR_HIDE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (!open) return null;

  const current = SLIDES[step];
  const Icon = current.icon;
  const isLast = step === SLIDES.length - 1;

  const handleToggleDontShow = () => {
    const next = !dontShowAgain;
    setDontShowAgain(next);
    try {
      if (next) {
        localStorage.setItem(WELCOME_TOUR_HIDE_KEY, 'true');
      } else {
        localStorage.removeItem(WELCOME_TOUR_HIDE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleClose = () => {
    setStep(0);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Nexus Feature Tour"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--nx-border)] nx-surface shadow-2xl overflow-hidden flex flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--nx-border)]">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold nx-accent-bg">
              {APP_VERSION}
            </span>
            <span className="text-xs font-medium nx-text-muted">
              {current.badge} • {step + 1} / {SLIDES.length}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close feature tour"
            className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Slide Body */}
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 shrink-0 rounded-xl nx-accent-bg flex items-center justify-center">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold leading-snug">{current.title}</h2>
              <p className="text-xs nx-text-muted mt-1 leading-relaxed">{current.subtitle}</p>
            </div>
          </div>

          <ul className="space-y-2.5 pt-1">
            {current.highlights.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-[var(--nx-border)] bg-black/[0.02] dark:bg-white/[0.03] px-3.5 py-2.5 text-xs leading-relaxed"
              >
                <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full nx-accent-bg flex items-center justify-center">
                  <Check className="h-2.5 w-2.5" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {/* Slide Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {SLIDES.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStep(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === step
                    ? 'w-6 nx-accent-bg'
                    : 'w-2 bg-zinc-300 dark:bg-zinc-700 hover:opacity-80'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer with "Don't show again" tick box + Next/Prev */}
        <div className="px-5 py-3.5 border-t border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-3 bg-black/[0.02] dark:bg-white/[0.02]">
          <label className="flex items-center gap-2 cursor-pointer select-none text-xs nx-text-muted hover:text-[var(--nx-text)]">
            <button
              type="button"
              role="checkbox"
              aria-checked={dontShowAgain}
              onClick={handleToggleDontShow}
              className={`h-4 w-4 rounded border flex items-center justify-center transition-colors ${
                dontShowAgain
                  ? 'nx-accent-bg border-transparent'
                  : 'border-zinc-400 dark:border-zinc-600 bg-transparent'
              }`}
            >
              {dontShowAgain && <Check className="h-3 w-3 stroke-[3]" />}
            </button>
            <span>Don&apos;t show this on login</span>
          </label>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-medium disabled:opacity-40 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Got it
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(SLIDES.length - 1, s + 1))}
                className="flex items-center gap-1 px-4 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
