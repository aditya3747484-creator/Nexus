import { useEffect, useRef } from 'react';

// Cache AudioContext & MediaElementSource per <audio> element so we never double-attach
const audioNodeCache = new WeakMap();

function getOrCreateAnalyser(audioEl) {
  if (!audioEl || typeof window === 'undefined') return null;
  if (audioNodeCache.has(audioEl)) {
    const entry = audioNodeCache.get(audioEl);
    if (entry?.ctx?.state === 'suspended') {
      entry.ctx.resume().catch(() => {});
    }
    return entry;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(audioEl);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const entry = { ctx, analyser, bins: new Uint8Array(analyser.frequencyBinCount) };
    audioNodeCache.set(audioEl, entry);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return entry;
  } catch {
    // Likely CORS-tainted or already routed elsewhere; gracefully fall back
    audioNodeCache.set(audioEl, null);
    return null;
  }
}

function premiumColor(ratio, alpha = 1) {
  // Refined premium gradient: deep violet -> electric blue -> bright cyan -> nexus emerald/mint
  let r, g, b;
  if (ratio < 0.3) {
    const t = ratio / 0.3;
    r = Math.round(168 - 102 * t);
    g = Math.round(85 + 65 * t);
    b = Math.round(247 + 8 * t);
  } else if (ratio < 0.65) {
    const t = (ratio - 0.3) / 0.35;
    r = Math.round(66 - 66 * t);
    g = Math.round(150 + 66 * t);
    b = Math.round(255 - 15 * t);
  } else {
    const t = (ratio - 0.65) / 0.35;
    r = Math.round(16 + 44 * t);
    g = Math.round(216 + 34 * t);
    b = Math.round(240 - 95 * t);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Premium beat-reactive segmented LED spectrum visualizer (Desktop only when used as 'ribbon').
 * - 'ribbon' : Sleek full-width spectrum sitting directly over the PC music bar
 * - 'full'   : Wide reflection visualizer inside expanded Now Playing view
 */
export default function AudioEqualizer({
  isPlaying = false,
  audioEl = null,
  variant = 'ribbon',
  className = ''
}) {
  const canvasRef = useRef(null);
  const playingRef = useRef(isPlaying);
  const audioRefProp = useRef(audioEl);
  playingRef.current = isPlaying;
  audioRefProp.current = audioEl;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isRibbon = variant === 'ribbon';
    const barCount = isRibbon ? 64 : 28;
    const maxSegments = isRibbon ? 10 : 16;

    const heights = new Float32Array(barCount);
    const peaks = new Float32Array(barCount);
    const peakHold = new Float32Array(barCount);
    const seeds = Array.from({ length: barCount }, (_, i) => ({
      phase: i * 0.31 + Math.random() * 2.0,
      speed: 2.3 + (i % 7) * 0.38 + Math.random() * 0.6,
      // Symmetrical bass/vocal arch feels more musical in fallback mode
      arch: 0.45 + 0.55 * Math.sin((i / Math.max(1, barCount - 1)) * Math.PI)
    }));

    let rafId = null;
    let lastTime = performance.now();
    let masterAlpha = playingRef.current ? 1 : 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const sampleRealAudio = () => {
      const el = audioRefProp.current;
      if (!el || el.paused || el.ended) return null;
      const entry = getOrCreateAnalyser(el);
      if (!entry?.analyser) return null;
      entry.analyser.getByteFrequencyData(entry.bins);
      let energy = 0;
      for (let i = 0; i < 40; i++) energy += entry.bins[i];
      // If all zero (CORS-blocked stream), return null so smooth fallback drives it
      if (energy < 15) return null;
      return entry.bins;
    };

    const draw = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;
      const { w, h } = resize();

      ctx.clearRect(0, 0, w, h);

      const targetAlpha = playingRef.current ? 1 : 0;
      masterAlpha += (targetAlpha - masterAlpha) * Math.min(1, dt * 6);
      if (masterAlpha < 0.015 && isRibbon) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const realBins = playingRef.current ? sampleRealAudio() : null;

      // Kick pulse envelope for musical fallback (124 BPM-ish feel)
      const kickPhase = (t * 2.07) % 1;
      const kick = Math.pow(Math.max(0, 1 - kickPhase * 2.6), 2.2);

      const reflectionH = isRibbon ? 0 : Math.floor(h * 0.24);
      const mainH = h - reflectionH;
      const gapX = isRibbon ? 3 : 4;
      const barW = Math.max(2, (w - gapX * (barCount - 1)) / barCount);
      const gapY = isRibbon ? 1.5 : 2.5;
      const segH = Math.max(1.5, (mainH - gapY * (maxSegments - 1) - (isRibbon ? 4 : 6)) / maxSegments);
      const radius = Math.min(barW / 2, segH / 2, 2);

      for (let i = 0; i < barCount; i++) {
        let target = 0;
        if (playingRef.current) {
          if (realBins) {
            // Map bar symmetrically/logarithmically to real FFT bins
            const frac = i / Math.max(1, barCount - 1);
            const sym = isRibbon ? 1 - Math.abs(frac * 2 - 1) : frac;
            const binIdx = Math.min(
              realBins.length - 1,
              Math.floor(Math.pow(1 - sym, 1.35) * (realBins.length * 0.72))
            );
            const v = realBins[binIdx] / 255;
            target = Math.max(0.06, Math.min(1, Math.pow(v, 0.85)));
          } else {
            const s = seeds[i];
            const bassInfluence = Math.exp(-Math.pow((i / barCount - 0.5) * 3.1, 2));
            const waveA = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
            const waveB = 0.5 + 0.5 * Math.sin(t * (s.speed * 1.75) + s.phase * 1.4);
            const energy = (waveA * 0.42 + waveB * 0.26 + kick * (0.28 + bassInfluence * 0.42)) * s.arch;
            target = Math.max(0.08, Math.min(0.98, energy));
          }
        }

        // Fast punchy attack, silky smooth release
        const speed = target > heights[i] ? 18 : 6.2;
        heights[i] += (target - heights[i]) * Math.min(1, dt * speed);

        if (heights[i] >= peaks[i]) {
          peaks[i] = heights[i];
          peakHold[i] = isRibbon ? 0.22 : 0.3;
        } else if (peakHold[i] > 0) {
          peakHold[i] -= dt;
        } else {
          peaks[i] = Math.max(heights[i], peaks[i] - dt * 0.5);
        }

        const x = i * (barW + gapX);
        const litSegs = Math.max(playingRef.current ? 1 : 0, Math.round(heights[i] * maxSegments));

        for (let seg = 0; seg < litSegs; seg++) {
          const ratio = seg / Math.max(1, maxSegments - 1);
          const y = mainH - (seg + 1) * segH - seg * gapY;

          ctx.fillStyle = premiumColor(ratio, masterAlpha * (0.85 + ratio * 0.15));
          if (seg >= litSegs - 2) {
            ctx.shadowColor = premiumColor(ratio, 0.75 * masterAlpha);
            ctx.shadowBlur = isRibbon ? 7 : 10;
          } else {
            ctx.shadowBlur = 0;
          }

          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, y, barW, segH, radius);
          else ctx.rect(x, y, barW, segH);
          ctx.fill();

          if (!isRibbon && seg < 4) {
            const ry = mainH + 4 + seg * (segH * 0.7 + 2);
            ctx.shadowBlur = 0;
            ctx.fillStyle = premiumColor(ratio, (1 - seg / 4) * 0.26 * masterAlpha);
            ctx.fillRect(x, ry, barW, segH * 0.65);
          }
        }

        // Crisp glowing peak-hold cap
        const peakSeg = Math.round(peaks[i] * maxSegments);
        if (peakSeg > 0 && peaks[i] > 0.08) {
          const capSeg = Math.min(maxSegments, peakSeg + 1);
          const capRatio = Math.min(1, capSeg / Math.max(1, maxSegments - 1));
          const capY = Math.max(0, mainH - (capSeg + 1) * segH - capSeg * gapY);
          ctx.fillStyle = premiumColor(capRatio, masterAlpha);
          ctx.shadowColor = premiumColor(capRatio, 0.9 * masterAlpha);
          ctx.shadowBlur = isRibbon ? 6 : 10;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, capY, barW, Math.max(1.8, segH * 0.75), radius);
          else ctx.rect(x, capY, barW, Math.max(1.8, segH * 0.75));
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block w-full ${variant === 'ribbon' ? 'h-11' : 'h-24'} ${className}`}
    />
  );
}
