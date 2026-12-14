import { useEffect, useRef } from 'react';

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
      effect === 'rain' ? 75 : effect === 'snow' ? 48 : effect === 'hearts' ? 18 : 34;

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
