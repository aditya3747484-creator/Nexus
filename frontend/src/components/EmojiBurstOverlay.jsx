import { useEffect, useState } from 'react';

export default function EmojiBurstOverlay({ disabled = false }) {
  const [bursts, setBursts] = useState([]);

  useEffect(() => {
    const onBurst = (e) => {
      if (disabled) return;
      const emoji = String(e?.detail?.emoji || '').trim();
      if (!emoji) return;
      const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const particles = Array.from({ length: 24 }, (_, idx) => {
        const isRain = idx % 2 === 0;
        return {
          id: `${batchId}-${idx}`,
          emoji,
          isRain,
          left: Math.round(6 + Math.random() * 88),
          delayMs: Math.round(Math.random() * 320),
          durationMs: Math.round(1350 + Math.random() * 550),
          sizePx: Math.round(24 + Math.random() * 20),
          driftPx: Math.round((Math.random() - 0.5) * 110),
          spinDeg: Math.round((Math.random() - 0.5) * 90)
        };
      });
      setBursts((prev) => [...prev.slice(-48), ...particles]);
      setTimeout(() => {
        setBursts((prev) => prev.filter((p) => !p.id.startsWith(batchId)));
      }, 2200);
    };

    window.addEventListener('nexus:emoji-burst', onBurst);
    return () => window.removeEventListener('nexus:emoji-burst', onBurst);
  }, [disabled]);

  if (disabled || bursts.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[90] pointer-events-none overflow-hidden select-none"
      aria-hidden="true"
    >
      {bursts.map((p) => (
        <span
          key={p.id}
          style={{
            left: `${p.left}%`,
            fontSize: `${p.sizePx}px`,
            animationName: p.isRain ? 'nxEmojiRain' : 'nxEmojiFountain',
            animationDuration: `${p.durationMs}ms`,
            animationDelay: `${p.delayMs}ms`,
            animationTimingFunction: 'cubic-bezier(0.22, 0.85, 0.36, 1)',
            animationFillMode: 'both',
            '--nx-drift': `${p.driftPx}px`,
            '--nx-spin': `${p.spinDeg}deg`
          }}
          className={`absolute leading-none drop-shadow-md ${
            p.isRain ? '-top-10' : 'bottom-10'
          }`}
        >
          {p.emoji}
        </span>
      ))}
    </div>
  );
}
