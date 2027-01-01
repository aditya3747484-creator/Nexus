import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Heart, Sparkles, X } from 'lucide-react';

export const PROJECT_COMPLETE_HIDE_KEY = 'nexus_project_complete_hide_v22_b332';

export default function ProjectCompleteModal({ open, onClose, versionLabel = 'v22.1 (Build 339)' }) {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const handleClose = useCallback(() => {
    if (dontShowAgain) {
      try {
        localStorage.setItem(PROJECT_COMPLETE_HIDE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    }
    onClose?.();
  }, [dontShowAgain, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-md nx-complete-fade"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nexus Project Completion Notice"
    >
      <style>{`
        @keyframes nxCompleteFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes nxCompletePop {
          from { opacity: 0; transform: translateY(16px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes nxCompleteBeat {
          0%, 100% { transform: scale(1); }
          18% { transform: scale(1.22); }
          36% { transform: scale(0.96); }
          54% { transform: scale(1.16); }
        }
        @keyframes nxCompleteShimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        .nx-complete-fade { animation: nxCompleteFade 240ms ease-out both; }
        .nx-complete-pop { animation: nxCompletePop 420ms cubic-bezier(0.16, 1, 0.3, 1) both; }
        .nx-complete-heart { animation: nxCompleteBeat 2.2s ease-in-out infinite; }
        .nx-complete-shimmer {
          background-image: linear-gradient(90deg, #f43f5e, #ec4899, #8b5cf6, #f43f5e);
          background-size: 200% auto;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: nxCompleteShimmer 4.5s linear infinite;
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--nx-surface)',
          color: 'var(--nx-text)',
          borderColor: 'var(--nx-border-strong)'
        }}
        className="nx-complete-pop relative w-full max-w-lg rounded-3xl border shadow-[0_32px_90px_rgba(0,0,0,0.45)] overflow-hidden"
      >
        <div className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-rose-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-violet-500/25 blur-3xl" />

        <div className="relative z-10 flex items-center justify-between px-5 sm:px-6 pt-5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-white shadow-sm">
            <CheckCircle2 className="h-3.5 w-3.5" /> Project Complete · {versionLabel}
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            style={{ backgroundColor: 'var(--nx-subtle)', color: 'var(--nx-text)' }}
            className="p-1.5 rounded-full hover:opacity-80 transition-opacity"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative z-10 px-5 sm:px-6 pt-4 pb-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-rose-500 via-pink-500 to-violet-600 flex items-center justify-center shadow-lg shrink-0">
              <Sparkles className="h-6 w-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
                Nexus is Finished
              </h2>
              <p style={{ color: 'var(--nx-text-muted)' }} className="text-xs font-medium mt-0.5">
                20 days of building · Stable, tested &amp; fully working
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm leading-relaxed opacity-90">
            After 20 days of pushing past free-tier limits, fixing every bug, and polishing every screen for phone and PC, Nexus is now officially complete and running smoothly — no more updates or changes are planned for now.
          </p>

          <div
            style={{
              backgroundColor: 'var(--nx-subtle)',
              borderColor: 'var(--nx-border)'
            }}
            className="rounded-2xl border px-4 py-3.5 text-center space-y-1.5"
          >
            <div className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold tracking-tight">
              <span className="nx-complete-shimmer">
                The creation of a mad man for the woman he loves truly
              </span>
              <Heart className="nx-complete-heart h-4 w-4 text-rose-500 fill-rose-500 shrink-0" />
            </div>
            <p style={{ color: 'var(--nx-text-muted)' }} className="text-[11px]">
              Built with zero shortcuts for the moments that matter most.
            </p>
          </div>
        </div>

        <div
          style={{
            borderColor: 'var(--nx-border)',
            backgroundColor: 'var(--nx-subtle)'
          }}
          className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t"
        >
          <label
            style={{ color: 'var(--nx-text-muted)' }}
            className="inline-flex items-center gap-2 text-[11px] cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="rounded accent-rose-500"
            />
            Don’t show again
          </label>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-500 via-pink-500 to-violet-600 text-xs font-bold text-white shadow-lg hover:brightness-110 transition-all"
          >
            Enter Nexus <Heart className="h-3.5 w-3.5 fill-white" />
          </button>
        </div>
      </div>
    </div>
  );
}
