import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Palette, Pencil, RotateCcw, Send, Timer, Trash2, Trophy, Undo2 } from 'lucide-react';
import { pickDrawWordChoices } from '../../data/gamesData.js';
import { apiFetch } from '../../api/client.js';

const COLORS = ['#f8fafc', '#111827', '#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#a855f7', '#fb7185'];
const SIZES = [
  { label: 'S', value: 3 },
  { label: 'M', value: 6 },
  { label: 'L', value: 11 },
  { label: 'XL', value: 18 }
];
const ROUND_SEC = 90;
const CANVAS_BG = '#0f172a';

function drawStrokeOnCtx(ctx, stroke, width, height) {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.eraser ? CANVAS_BG : stroke.color || '#f8fafc';
  ctx.lineWidth = Math.max(1, (stroke.size || 6) * (width / 500));
  ctx.beginPath();
  const [fx, fy] = stroke.points[0];
  ctx.moveTo(fx * width, fy * height);
  if (stroke.points.length === 1) {
    ctx.lineTo(fx * width + 0.1, fy * height + 0.1);
  } else {
    for (let i = 1; i < stroke.points.length; i += 1) {
      const [px, py] = stroke.points[i];
      ctx.lineTo(px * width, py * height);
    }
  }
  ctx.stroke();
  ctx.restore();
}

export default function DrawGuessGame({
  state,
  setState,
  currentUser,
  partner,
  socket,
  saveGame,
  onSound
}) {
  const uid = String(currentUser.id);
  const myName = currentUser.displayName || currentUser.username || 'You';
  const phase = state?.phase || 'idle';
  const isDrawer = String(state?.drawerId || '') === uid;

  const [color, setColor] = useState('#f8fafc');
  const [brushSize, setBrushSize] = useState(6);
  const [eraser, setEraser] = useState(false);
  const [guessInput, setGuessInput] = useState('');
  const [customWord, setCustomWord] = useState('');
  const [timeLeft, setTimeLeft] = useState(ROUND_SEC);
  const [strokes, setStrokes] = useState([]);
  const [wordChoices, setWordChoices] = useState(() => pickDrawWordChoices(3));
  const [submitting, setSubmitting] = useState(false);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef(null);
  const roundIdRef = useRef(state?.roundId || '');

  // Keep strokes synced when switching rounds
  useEffect(() => {
    if (roundIdRef.current !== (state?.roundId || '')) {
      roundIdRef.current = state?.roundId || '';
      setStrokes(Array.isArray(state?.strokes) ? state.strokes : []);
    } else if (Array.isArray(state?.strokes) && state.strokes.length > strokes.length && !isDrawer) {
      setStrokes(state.strokes);
    }
  }, [state?.roundId, state?.strokes, isDrawer]);

  const redrawAll = useCallback((strokeList) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = CANVAS_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const st of strokeList) {
      drawStrokeOnCtx(ctx, st, canvas.width, canvas.height);
    }
  }, []);

  useEffect(() => {
    redrawAll(strokes);
  }, [strokes, redrawAll, phase]);

  // Listen for live remote draw strokes via shared Socket.IO
  useEffect(() => {
    if (!socket) return undefined;
    const onStroke = (evt) => {
      if (!evt || evt.roundId !== (state?.roundId || '')) return;
      if (evt.fromId === uid) return;
      if (evt.stroke) {
        setStrokes((prev) => [...prev, evt.stroke]);
      }
    };
    const onControl = (evt) => {
      if (!evt || evt.roundId !== (state?.roundId || '')) return;
      if (evt.fromId === uid) return;
      if (evt.action === 'clear') setStrokes([]);
      if (evt.action === 'undo') setStrokes((prev) => prev.slice(0, -1));
    };
    socket.on('games:draw_stroke', onStroke);
    socket.on('games:draw_control', onControl);
    return () => {
      socket.off('games:draw_stroke', onStroke);
      socket.off('games:draw_control', onControl);
    };
  }, [socket, state?.roundId, uid]);

  // Countdown timer
  useEffect(() => {
    if (phase !== 'drawing') return undefined;
    const started = Number(state?.roundStartedAt) || Date.now();
    const tick = () => {
      const rem = Math.max(0, ROUND_SEC - Math.floor((Date.now() - started) / 1000));
      setTimeLeft(rem);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [phase, state?.roundStartedAt]);

  const getNormPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    ];
  };

  const handlePointerDown = (e) => {
    if (!isDrawer || phase !== 'drawing') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getNormPoint(e);
    drawingRef.current = true;
    const stroke = { color, size: brushSize, eraser, points: [pt] };
    activeStrokeRef.current = stroke;
    const canvas = canvasRef.current;
    if (canvas) {
      drawStrokeOnCtx(canvas.getContext('2d'), stroke, canvas.width, canvas.height);
    }
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getNormPoint(e);
    const st = activeStrokeRef.current;
    const last = st.points[st.points.length - 1];
    if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.004) return;
    st.points.push(pt);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      drawStrokeOnCtx(
        ctx,
        { ...st, points: [last, pt] },
        canvas.width,
        canvas.height
      );
    }
  };

  const finishStroke = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    const st = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setStrokes((prev) => {
      const next = [...prev, st];
      return next;
    });
    socket?.emit('games:draw_stroke', {
      roundId: state?.roundId || '',
      stroke: st
    });
  };

  const handleUndo = () => {
    if (!isDrawer) return;
    setStrokes((prev) => prev.slice(0, -1));
    socket?.emit('games:draw_control', { action: 'undo', roundId: state?.roundId || '' });
    onSound('pop');
  };

  const handleClear = () => {
    if (!isDrawer) return;
    setStrokes([]);
    socket?.emit('games:draw_control', { action: 'clear', roundId: state?.roundId || '' });
    onSound('pop');
  };

  const startDrawingWithWord = (word) => {
    const clean = String(word || '').trim().slice(0, 32);
    if (clean.length < 2) return;
    const wordHint = clean
      .split('')
      .map((ch) => (ch === ' ' ? '  ' : '_'))
      .join(' ');
    const next = {
      roundId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      phase: 'drawing',
      drawerId: uid,
      drawerName: myName,
      currentWord: clean,
      wordHint,
      wordLength: clean.replace(/\s/g, '').length,
      roundStartedAt: Date.now(),
      strokes: [],
      guesses: [],
      scores: state?.scores || {},
      winnerId: null,
      winnerName: null
    };
    setStrokes([]);
    setCustomWord('');
    setTimeLeft(ROUND_SEC);
    onSound('move');
    setState(next);
    saveGame('draw', next, {
      title: 'Draw & Guess',
      message: `${myName} started drawing — jump in and guess!`,
      kind: 'invite'
    });
  };

  const handleGuessSubmit = async (e) => {
    e.preventDefault();
    const cleaned = guessInput.trim();
    if (!cleaned || isDrawer || phase !== 'drawing' || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/games/draw/guess', {
        method: 'POST',
        body: JSON.stringify({ guess: cleaned })
      });
      if (res?.state) setState(res.state);
      if (res?.correct) onSound('win');
      else if (res?.close) onSound('correct');
      else onSound('wrong');
      setGuessInput('');
    } catch {
      onSound('wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevealGiveUp = () => {
    const next = { ...state, phase: 'round_end', winnerId: null, winnerName: null, strokes };
    setState(next);
    saveGame('draw', next);
  };

  if (phase === 'idle') {
    return (
      <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-5 sm:p-6 space-y-5">
        <div className="text-center space-y-1">
          <h2 className="text-lg font-bold tracking-tight">Draw &amp; Guess</h2>
          <p className="text-xs nx-text-muted">
            Pick a prompt and sketch live on a touch canvas — your partner guesses in real time for points.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold nx-text-muted">Pick a word to draw</span>
            <button
              type="button"
              onClick={() => setWordChoices(pickDrawWordChoices(3))}
              className="text-[11px] nx-accent-text font-semibold hover:underline"
            >
              Shuffle words
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {wordChoices.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => startDrawingWithWord(w)}
                className="rounded-2xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] px-4 py-3 text-sm font-bold capitalize transition-all"
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            startDrawingWithWord(customWord);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            maxLength={32}
            value={customWord}
            onChange={(e) => setCustomWord(e.target.value)}
            placeholder="Or type a custom word..."
            className="flex-1 rounded-2xl border border-[var(--nx-border)] nx-subtle px-3.5 py-2.5 text-xs outline-none focus:border-[var(--nx-accent)]"
          />
          <button
            type="submit"
            disabled={customWord.trim().length < 2}
            className="px-4 py-2.5 rounded-2xl nx-accent-bg text-xs font-semibold disabled:opacity-40"
          >
            Draw
          </button>
        </form>
      </div>
    );
  }

  const myPoints = state?.scores?.[uid] || 0;
  const oppPoints = partner?.id ? state?.scores?.[String(partner.id)] || 0 : 0;

  return (
    <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-4 sm:p-5 space-y-3.5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full nx-accent-soft nx-accent-text font-bold">
            <Pencil className="h-3 w-3" />
            {isDrawer ? `Draw: ${state.currentWord}` : `${state.drawerName} is drawing`}
          </span>
          {!isDrawer && phase === 'drawing' && (
            <span className="font-mono tracking-[0.2em] font-bold text-xs">
              {state.wordHint} ({state.wordLength})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full nx-subtle border border-[var(--nx-border)] font-bold tabular-nums">
            <Timer className="h-3 w-3" />
            {phase === 'round_end' ? 'Done' : `${timeLeft}s`}
          </span>
          <span className="text-[11px] nx-text-muted tabular-nums">
            You {myPoints} · {partner?.displayName?.slice(0, 6) || 'P2'} {oppPoints}
          </span>
        </div>
      </div>

      {/* Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-[var(--nx-border-strong)] bg-[#0f172a] shadow-inner">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={finishStroke}
          className={`w-full aspect-[4/3] block ${isDrawer && phase === 'drawing' ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
        />
        {phase === 'round_end' && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="rounded-2xl border border-[var(--nx-border-strong)] nx-card p-5 text-center space-y-3 max-w-xs w-full">
              <div className="h-11 w-11 mx-auto rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Trophy className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold">
                  {state.winnerName ? `${state.winnerName} nailed it!` : 'Round Ended'}
                </div>
                <div className="text-xs nx-text-muted">
                  The word was{' '}
                  <strong className="text-[var(--nx-text)] uppercase tracking-wider">
                    {state.currentWord}
                  </strong>
                </div>
                {state.lastPoints > 0 && (
                  <div className="text-[11px] text-emerald-400 font-semibold">
                    +{state.lastPoints} pts awarded
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setWordChoices(pickDrawWordChoices(3));
                  const reset = { phase: 'idle', scores: state?.scores || {} };
                  setState(reset);
                  saveGame('draw', reset);
                }}
                className="w-full py-2 rounded-xl nx-accent-bg text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Next Round / Swap Roles
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Drawer Tools */}
      {isDrawer && phase === 'drawing' && (
        <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/80 p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Palette className="h-3.5 w-3.5 nx-text-muted mr-0.5" />
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  setEraser(false);
                }}
                className={`h-6 w-6 rounded-full border-2 transition-transform ${
                  !eraser && color === c ? 'scale-115 border-[var(--nx-accent)] ring-2 ring-white/40' : 'border-white/20'
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1">
            {SIZES.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setBrushSize(s.value)}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                  brushSize === s.value ? 'nx-accent-bg border-transparent' : 'nx-bg border-[var(--nx-border)] nx-text-muted'
                }`}
              >
                {s.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setEraser((e) => !e)}
              title="Eraser"
              className={`p-1.5 rounded-lg border ${
                eraser ? 'nx-accent-bg border-transparent' : 'nx-bg border-[var(--nx-border)] nx-text-muted'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleUndo}
              title="Undo"
              className="p-1.5 rounded-lg nx-bg border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClear}
              title="Clear canvas"
              className="p-1.5 rounded-lg nx-bg border border-[var(--nx-border)] text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRevealGiveUp}
              className="px-2.5 py-1 rounded-lg border border-[var(--nx-border)] text-[10px] font-semibold nx-text-muted"
            >
              End
            </button>
          </div>
        </div>
      )}

      {/* Guesser Input */}
      {!isDrawer && phase === 'drawing' && (
        <form onSubmit={handleGuessSubmit} className="flex gap-2">
          <input
            type="text"
            maxLength={50}
            value={guessInput}
            onChange={(e) => setGuessInput(e.target.value)}
            placeholder="Type your guess..."
            className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3.5 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
          />
          <button
            type="submit"
            disabled={!guessInput.trim() || submitting}
            className="px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Guess
          </button>
        </form>
      )}

      {/* Live Guesses Feed */}
      {(state?.guesses || []).length > 0 && (
        <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/60 p-2.5 max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
          {(state.guesses || []).slice(-12).map((g) => (
            <span
              key={g.id}
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                g.correct
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : g.close
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'nx-bg border-[var(--nx-border)] nx-text-muted'
              }`}
            >
              <strong className="opacity-75">{g.name}:</strong> {g.text}
              {g.close && !g.correct ? ' (close!)' : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
