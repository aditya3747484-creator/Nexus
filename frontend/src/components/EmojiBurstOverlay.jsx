import { useEffect, useRef, useState } from 'react';

const EFFECT_NAMES = [
  'fountain_rain',
  'center_shatter',
  'downpour',
  'supernova',
  'vortex',
  'fireworks',
  'twin_cannons',
  'meteor_shower',
  'shockwave_ring',
  'popcorn_fill'
];

function buildParticlesForEffect(effectIdx, batchId, emoji) {
  const mode = EFFECT_NAMES[effectIdx % EFFECT_NAMES.length];
  const particles = [];

  if (mode === 'center_shatter') {
    particles.push({
      id: `${batchId}-hero`,
      emoji,
      anim: 'nxEmojiCenterZoom',
      left: '50%',
      top: '50%',
      sizePx: 68,
      delayMs: 0,
      durationMs: 950,
      tx: '0px',
      ty: '0px',
      spin: '12deg'
    });
    for (let i = 0; i < 34; i += 1) {
      const angle = (i / 34) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const dist = 28 + Math.random() * 44; // vw/vh
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: '50%',
        top: '50%',
        sizePx: Math.round(22 + Math.random() * 20),
        delayMs: Math.round(260 + Math.random() * 140),
        durationMs: Math.round(1150 + Math.random() * 450),
        tx: `${Math.round(Math.cos(angle) * dist)}vw`,
        ty: `${Math.round(Math.sin(angle) * dist)}vh`,
        spin: `${Math.round((Math.random() - 0.5) * 260)}deg`
      });
    }
    return particles;
  }

  if (mode === 'downpour') {
    for (let i = 0; i < 38; i += 1) {
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRain',
        left: `${Math.round(2 + (i / 38) * 96 + (Math.random() - 0.5) * 4)}%`,
        top: '-48px',
        sizePx: Math.round(22 + Math.random() * 22),
        delayMs: Math.round(Math.random() * 550),
        durationMs: Math.round(1250 + Math.random() * 650),
        tx: `${Math.round((Math.random() - 0.5) * 80)}px`,
        ty: '108vh',
        spin: `${Math.round((Math.random() - 0.5) * 140)}deg`
      });
    }
    return particles;
  }

  if (mode === 'supernova') {
    for (let i = 0; i < 36; i += 1) {
      const angle = (i / 36) * Math.PI * 2;
      const dist = 36 + Math.random() * 30;
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: '50%',
        top: '50%',
        sizePx: Math.round(24 + Math.random() * 22),
        delayMs: Math.round((i % 3) * 80),
        durationMs: Math.round(1200 + Math.random() * 400),
        tx: `${Math.round(Math.cos(angle) * dist)}vw`,
        ty: `${Math.round(Math.sin(angle) * dist)}vh`,
        spin: `${Math.round((Math.random() - 0.5) * 320)}deg`
      });
    }
    return particles;
  }

  if (mode === 'vortex') {
    for (let i = 0; i < 32; i += 1) {
      const angle = i * 0.55;
      const dist = 12 + i * 1.4;
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: '50%',
        top: '50%',
        sizePx: Math.round(20 + (i % 5) * 5),
        delayMs: i * 28,
        durationMs: 1350,
        tx: `${Math.round(Math.cos(angle) * dist)}vw`,
        ty: `${Math.round(Math.sin(angle) * dist)}vh`,
        spin: `${Math.round(180 + i * 18)}deg`
      });
    }
    return particles;
  }

  if (mode === 'fireworks') {
    for (let i = 0; i < 32; i += 1) {
      const spreadX = (Math.random() - 0.5) * 90;
      const liftY = -(48 + Math.random() * 44);
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: '50%',
        top: '92%',
        sizePx: Math.round(22 + Math.random() * 20),
        delayMs: Math.round(Math.random() * 260),
        durationMs: Math.round(1300 + Math.random() * 500),
        tx: `${Math.round(spreadX)}vw`,
        ty: `${Math.round(liftY)}vh`,
        spin: `${Math.round((Math.random() - 0.5) * 200)}deg`
      });
    }
    return particles;
  }

  if (mode === 'twin_cannons') {
    for (let i = 0; i < 32; i += 1) {
      const fromLeft = i % 2 === 0;
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: fromLeft ? '4%' : '96%',
        top: '90%',
        sizePx: Math.round(24 + Math.random() * 18),
        delayMs: Math.round(Math.random() * 340),
        durationMs: Math.round(1350 + Math.random() * 450),
        tx: `${fromLeft ? Math.round(25 + Math.random() * 65) : -Math.round(25 + Math.random() * 65)}vw`,
        ty: `${-Math.round(35 + Math.random() * 52)}vh`,
        spin: `${Math.round((Math.random() - 0.5) * 220)}deg`
      });
    }
    return particles;
  }

  if (mode === 'meteor_shower') {
    for (let i = 0; i < 30; i += 1) {
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiRadial',
        left: `${Math.round(-10 + Math.random() * 90)}%`,
        top: `${Math.round(-15 + Math.random() * 30)}%`,
        sizePx: Math.round(24 + Math.random() * 20),
        delayMs: Math.round(Math.random() * 480),
        durationMs: Math.round(1100 + Math.random() * 500),
        tx: `${Math.round(35 + Math.random() * 35)}vw`,
        ty: `${Math.round(85 + Math.random() * 30)}vh`,
        spin: '45deg'
      });
    }
    return particles;
  }

  if (mode === 'shockwave_ring') {
    [16, 20].forEach((count, ringIdx) => {
      const dist = ringIdx === 0 ? 24 : 44;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2;
        particles.push({
          id: `${batchId}-r${ringIdx}-${i}`,
          emoji,
          anim: 'nxEmojiRadial',
          left: '50%',
          top: '50%',
          sizePx: ringIdx === 0 ? 26 : 34,
          delayMs: ringIdx * 220,
          durationMs: 1250,
          tx: `${Math.round(Math.cos(angle) * dist)}vw`,
          ty: `${Math.round(Math.sin(angle) * dist)}vh`,
          spin: `${Math.round((angle * 180) / Math.PI)}deg`
        });
      }
    });
    return particles;
  }

  if (mode === 'popcorn_fill') {
    for (let i = 0; i < 34; i += 1) {
      particles.push({
        id: `${batchId}-${i}`,
        emoji,
        anim: 'nxEmojiPopcorn',
        left: `${Math.round(5 + Math.random() * 90)}%`,
        top: `${Math.round(10 + Math.random() * 80)}%`,
        sizePx: Math.round(24 + Math.random() * 26),
        delayMs: Math.round(Math.random() * 450),
        durationMs: Math.round(1150 + Math.random() * 450),
        tx: `${Math.round((Math.random() - 0.5) * 40)}px`,
        ty: `${Math.round(-30 - Math.random() * 40)}px`,
        spin: `${Math.round((Math.random() - 0.5) * 60)}deg`
      });
    }
    return particles;
  }

  // Default 0: Classic Fountain & Rain
  for (let idx = 0; idx < 28; idx += 1) {
    const isRain = idx % 2 === 0;
    particles.push({
      id: `${batchId}-${idx}`,
      emoji,
      anim: isRain ? 'nxEmojiRain' : 'nxEmojiFountain',
      left: `${Math.round(5 + Math.random() * 90)}%`,
      top: isRain ? '-40px' : '92%',
      sizePx: Math.round(24 + Math.random() * 22),
      delayMs: Math.round(Math.random() * 320),
      durationMs: Math.round(1350 + Math.random() * 550),
      tx: `${Math.round((Math.random() - 0.5) * 120)}px`,
      ty: '0px',
      spin: `${Math.round((Math.random() - 0.5) * 90)}deg`
    });
  }
  return particles;
}

export default function EmojiBurstOverlay({ disabled = false }) {
  const [bursts, setBursts] = useState([]);
  const cycleIdxRef = useRef(0);

  useEffect(() => {
    const onBurst = (e) => {
      if (disabled) return;
      const emoji = String(e?.detail?.emoji || '').trim();
      if (!emoji) return;
      const effectIdx = cycleIdxRef.current;
      cycleIdxRef.current = (cycleIdxRef.current + 1) % EFFECT_NAMES.length;
      const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const particles = buildParticlesForEffect(effectIdx, batchId, emoji);

      setBursts((prev) => [...prev.slice(-60), ...particles]);
      setTimeout(() => {
        setBursts((prev) => prev.filter((p) => !p.id.startsWith(batchId)));
      }, 2400);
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
            left: p.left,
            top: p.top,
            fontSize: `${p.sizePx}px`,
            animationName: p.anim,
            animationDuration: `${p.durationMs}ms`,
            animationDelay: `${p.delayMs}ms`,
            animationTimingFunction: 'cubic-bezier(0.22, 0.85, 0.36, 1)',
            animationFillMode: 'both',
            '--nx-drift': p.tx,
            '--nx-tx': p.tx,
            '--nx-ty': p.ty,
            '--nx-spin': p.spin
          }}
          className="absolute leading-none drop-shadow-md -translate-x-1/2 -translate-y-1/2"
        >
          {p.emoji}
        </span>
      ))}
    </div>
  );
}
