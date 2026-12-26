import { useEffect, useRef, useState } from 'react';
import { EyeOff } from 'lucide-react';

function clampButtonPos(x, y) {
  if (typeof window === 'undefined') return { x, y };
  return {
    x: Math.max(4, Math.min(window.innerWidth - 48, x)),
    y: Math.max(4, Math.min(window.innerHeight - 48, y))
  };
}

export default function FloatingDisguiseButton({ currentUser, onTrigger }) {
  const storagePosKey = `nexus_disguise_btn_pos_${currentUser?.id || 'default'}`;

  const [pos, setPos] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storagePosKey) || 'null');
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
        return clampButtonPos(saved.x, saved.y);
      }
    } catch {
      // Ignore
    }
    if (typeof window !== 'undefined') {
      return clampButtonPos(14, Math.max(76, window.innerHeight - 150));
    }
    return { x: 14, y: 500 };
  });

  const lastPosRef = useRef(pos);
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const suppressClickRef = useRef(false);

  useEffect(() => {
    lastPosRef.current = pos;
  }, [pos]);

  useEffect(() => {
    const onResize = () => {
      const next = clampButtonPos(lastPosRef.current.x, lastPosRef.current.y);
      lastPosRef.current = next;
      setPos(next);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handlePointerDown = (e) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: lastPosRef.current.x,
      origY: lastPosRef.current.y
    };
  };

  const handlePointerMove = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      d.moved = true;
    }
    if (d.moved) {
      const next = clampButtonPos(d.origX + dx, d.origY + dy);
      lastPosRef.current = next;
      setPos(next);
    }
  };

  const finishDrag = () => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    if (d.moved) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 250);
      try {
        localStorage.setItem(storagePosKey, JSON.stringify(lastPosRef.current));
      } catch {
        // Ignore
      }
    }
  };

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClick={() => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        onTrigger?.();
      }}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        touchAction: 'none',
        cursor: 'grab'
      }}
      title="Quick Hide in Nexus Music (drag anywhere)"
      data-floating="disguise"
      aria-label="Quick Hide in Nexus Music"
      className="fixed z-40 h-11 w-11 rounded-full border-2 border-red-200/80 bg-red-600 hover:bg-red-500 text-white shadow-xl shadow-red-600/50 ring-2 ring-red-500/40 flex items-center justify-center active:scale-95 transition-transform opacity-100 select-none"
    >
      <EyeOff className="h-5 w-5 pointer-events-none" />
    </button>
  );
}
