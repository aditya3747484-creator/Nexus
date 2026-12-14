import { useEffect, useRef } from 'react';

export const AMBIENT_EFFECTS = [
  { id: 'none', label: 'Off', icon: '✨', desc: 'Clean look' },
  { id: 'snow', label: 'Snowing', icon: '❄️', desc: 'Snow-capped icons' },
  { id: 'rain', label: 'Raining', icon: '🌧️', desc: 'Cool glass sheen' },
  { id: 'hearts', label: 'Hearts', icon: '❤️', desc: 'Warm rose glow' },
  { id: 'starlight', label: 'Starlight', icon: '🌟', desc: 'Golden shimmer' },
  { id: 'sakura', label: 'Sakura', icon: '🌸', desc: 'Cherry blossoms' },
  { id: 'aurora', label: 'Aurora', icon: '🌌', desc: 'Northern orbs' },
  { id: 'fireflies', label: 'Fireflies', icon: '🪲', desc: 'Forest glow' },
  { id: 'bubbles', label: 'Bubbles', icon: '🫧', desc: 'Floating glass' },
  { id: 'confetti', label: 'Confetti', icon: '🎊', desc: 'Party sparks' }
];

export default function ChatEffects({ effect = 'none' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!effect || effect === 'none') return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = canvas.width = parent.clientWidth;
      height = canvas.height = parent.clientHeight;
    };

    resize();
    window.addEventListener('resize', resize);

    const count =
      effect === 'rain'
        ? 75
        : effect === 'snow'
          ? 48
          : effect === 'hearts'
            ? 18
            : effect === 'aurora'
              ? 12
              : effect === 'bubbles'
                ? 22
                : effect === 'sakura'
                  ? 26
                  : effect === 'confetti'
                    ? 36
                    : 34;

    const particles = Array.from({ length: count }, () => createParticle(effect, width, height, true));

    function createParticle(type, w, h, randomY = false) {
      const safeW = w || 400;
      const safeH = h || 600;
      if (type === 'snow') {
        return {
          x: Math.random() * safeW,
          y: randomY ? Math.random() * safeH : -10,
          r: 1.5 + Math.random() * 2.8,
          vy: 0.6 + Math.random() * 1.1,
          vx: -0.35 + Math.random() * 0.7,
          alpha: 0.35 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2
        };
      }
      if (type === 'rain') {
        return {
          x: Math.random() * (safeW + 80),
          y: randomY ? Math.random() * safeH : -25,
          len: 10 + Math.random() * 14,
          vy: 7 + Math.random() * 5,
          vx: -1.6,
          alpha: 0.16 + Math.random() * 0.24
        };
      }
      if (type === 'hearts') {
        return {
          x: Math.random() * safeW,
          y: randomY ? Math.random() * safeH : safeH + 20,
          size: 10 + Math.random() * 10,
          vy: -(0.45 + Math.random() * 0.75),
          vx: -0.3 + Math.random() * 0.6,
          alpha: 0.22 + Math.random() * 0.32,
          phase: Math.random() * Math.PI * 2
        };
      }
      if (type === 'sakura') {
        return {
          x: Math.random() * safeW,
          y: randomY ? Math.random() * safeH : -18,
          size: 5 + Math.random() * 6,
          vy: 0.65 + Math.random() * 0.9,
          vx: -0.6 + Math.random() * 1.1,
          rot: Math.random() * Math.PI * 2,
          vrot: -0.03 + Math.random() * 0.06,
          alpha: 0.38 + Math.random() * 0.38,
          phase: Math.random() * Math.PI * 2
        };
      }
      if (type === 'aurora') {
        const colors = ['20, 184, 166', '56, 189, 248', '167, 139, 250', '52, 211, 153'];
        return {
          x: Math.random() * safeW,
          y: Math.random() * safeH,
          r: 36 + Math.random() * 55,
          vx: -0.25 + Math.random() * 0.5,
          vy: -0.2 + Math.random() * 0.4,
          color: colors[Math.floor(Math.random() * colors.length)],
          phase: Math.random() * Math.PI * 2,
          speed: 0.008 + Math.random() * 0.012
        };
      }
      if (type === 'fireflies') {
        return {
          x: Math.random() * safeW,
          y: Math.random() * safeH,
          r: 1.5 + Math.random() * 2.2,
          vx: -0.45 + Math.random() * 0.9,
          vy: -0.45 + Math.random() * 0.9,
          phase: Math.random() * Math.PI * 2,
          speed: 0.03 + Math.random() * 0.04
        };
      }
      if (type === 'bubbles') {
        return {
          x: Math.random() * safeW,
          y: randomY ? Math.random() * safeH : safeH + 24,
          r: 4 + Math.random() * 11,
          vy: -(0.5 + Math.random() * 0.9),
          vx: -0.25 + Math.random() * 0.5,
          alpha: 0.14 + Math.random() * 0.24,
          phase: Math.random() * Math.PI * 2
        };
      }
      if (type === 'confetti') {
        const palette = ['#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#a855f7', '#ec4899'];
        return {
          x: Math.random() * safeW,
          y: randomY ? Math.random() * safeH : -15,
          w: 4 + Math.random() * 4,
          h: 6 + Math.random() * 5,
          vy: 1.0 + Math.random() * 1.4,
          vx: -0.6 + Math.random() * 1.2,
          rot: Math.random() * Math.PI * 2,
          vrot: -0.06 + Math.random() * 0.12,
          color: palette[Math.floor(Math.random() * palette.length)],
          alpha: 0.45 + Math.random() * 0.35
        };
      }
      // starlight
      return {
        x: Math.random() * safeW,
        y: Math.random() * safeH,
        r: 1 + Math.random() * 2,
        vx: -0.2 + Math.random() * 0.4,
        vy: -0.2 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.02 + Math.random() * 0.03
      };
    }

    const render = () => {
      if (document.visibilityState === 'hidden') {
        animId = requestAnimationFrame(render);
        return;
      }
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        if (effect === 'snow') {
          p.phase += 0.02;
          p.x += p.vx + Math.sin(p.phase) * 0.35;
          p.y += p.vy;
          if (p.y > height + 10) particles[i] = createParticle('snow', width, height, false);
          if (p.x > width + 10) p.x = -10;
          if (p.x < -10) p.x = width + 10;

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(226, 232, 240, ${p.alpha})`;
          ctx.fill();
        } else if (effect === 'rain') {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 20 || p.x < -20) {
            particles[i] = createParticle('rain', width, height, false);
          }
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.4, p.y + p.len);
          ctx.strokeStyle = `rgba(148, 163, 184, ${p.alpha})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        } else if (effect === 'hearts') {
          p.phase += 0.025;
          p.x += p.vx + Math.sin(p.phase) * 0.4;
          p.y += p.vy;
          if (p.y < -25) particles[i] = createParticle('hearts', width, height, false);
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.font = `${p.size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
          ctx.fillText('❤️', p.x, p.y);
          ctx.restore();
        } else if (effect === 'sakura') {
          p.phase += 0.025;
          p.rot += p.vrot;
          p.x += p.vx + Math.sin(p.phase) * 0.6;
          p.y += p.vy;
          if (p.y > height + 20) particles[i] = createParticle('sakura', width, height, false);
          if (p.x > width + 20) p.x = -20;
          if (p.x < -20) p.x = width + 20;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = '#f9a8d4';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (effect === 'aurora') {
          p.phase += p.speed;
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -p.r) p.x = width + p.r;
          if (p.x > width + p.r) p.x = -p.r;
          if (p.y < -p.r) p.y = height + p.r;
          if (p.y > height + p.r) p.y = -p.r;
          const a = 0.06 + ((Math.sin(p.phase) + 1) / 2) * 0.09;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          grad.addColorStop(0, `rgba(${p.color}, ${a})`);
          grad.addColorStop(1, `rgba(${p.color}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (effect === 'fireflies') {
          p.phase += p.speed;
          p.x += p.vx + Math.sin(p.phase * 0.7) * 0.3;
          p.y += p.vy + Math.cos(p.phase * 0.7) * 0.3;
          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;
          const alpha = 0.12 + ((Math.sin(p.phase) + 1) / 2) * 0.68;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(163, 230, 53, ${alpha * 0.25})`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(217, 249, 157, ${alpha})`;
          ctx.fill();
        } else if (effect === 'bubbles') {
          p.phase += 0.02;
          p.x += p.vx + Math.sin(p.phase) * 0.3;
          p.y += p.vy;
          if (p.y < -25) particles[i] = createParticle('bubbles', width, height, false);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(186, 230, 253, ${p.alpha})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = `rgba(224, 242, 254, ${p.alpha * 0.22})`;
          ctx.fill();
        } else if (effect === 'confetti') {
          p.rot += p.vrot;
          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 20) particles[i] = createParticle('confetti', width, height, false);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        } else if (effect === 'starlight') {
          p.phase += p.speed;
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;

          const alpha = 0.18 + ((Math.sin(p.phase) + 1) / 2) * 0.55;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(250, 204, 21, ${alpha})`;
          ctx.fill();
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [effect]);

  if (!effect || effect === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 w-full h-full"
    />
  );
}
