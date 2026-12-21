import { Bell, Crosshair, Sparkles, Trophy, X } from 'lucide-react';

export default function GameToastBanner({ toasts, onDismiss, onJoin }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-[320px] w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.kind === 'win'
            ? Trophy
            : t.kind === 'hit' || t.kind === 'alert'
            ? Crosshair
            : t.kind === 'invite'
            ? Sparkles
            : Bell;
        const accentCls =
          t.kind === 'win'
            ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
            : t.kind === 'alert' || t.kind === 'hit'
            ? 'text-rose-400 bg-rose-500/15 border-rose-500/30'
            : 'nx-accent-text nx-accent-soft border-[var(--nx-border)]';

        return (
          <div
            key={t.id}
            className="pointer-events-auto rounded-2xl border border-[var(--nx-border-strong)] nx-card backdrop-blur-xl shadow-2xl px-3.5 py-2.5 flex items-start gap-2.5"
          >
            <div className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 ${accentCls}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold truncate">{t.title}</div>
              {t.message && (
                <div className="text-[11px] nx-text-muted leading-snug line-clamp-2">{t.message}</div>
              )}
              {t.gameKey && onJoin && t.showJoin && (
                <button
                  type="button"
                  onClick={() => {
                    onJoin(t.gameKey);
                    onDismiss(t.id);
                  }}
                  className="mt-1.5 inline-flex items-center px-2.5 py-1 rounded-lg nx-accent-bg text-[10px] font-semibold"
                >
                  Open game
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg nx-text-muted hover:text-[var(--nx-text)] shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
