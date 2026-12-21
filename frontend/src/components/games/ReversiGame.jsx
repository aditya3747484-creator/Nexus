import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Undo2, Users, Bot } from 'lucide-react';

const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];

const WEIGHTS = [
  [100, -20, 10, 5, 5, 10, -20, 100],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [100, -20, 10, 5, 5, 10, -20, 100]
];

export function createInitialReversiState(scores = { b: 0, w: 0, draws: 0 }) {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  board[3][3] = 'w';
  board[3][4] = 'b';
  board[4][3] = 'b';
  board[4][4] = 'w';
  return {
    board,
    turn: 'b',
    lastMove: null,
    status: 'playing', // 'playing' | 'finished'
    passed: false,
    scores
  };
}

function getFlips(board, r, c, player) {
  if (board[r]?.[c]) return [];
  const opp = player === 'b' ? 'w' : 'b';
  const flips = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === opp) {
      line.push([nr, nc]);
      nr += dr;
      nc += dc;
    }
    if (line.length > 0 && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === player) {
      flips.push(...line);
    }
  }
  return flips;
}

function getLegalReversiMoves(board, player) {
  const moves = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const flips = getFlips(board, r, c, player);
      if (flips.length > 0) moves.push({ r, c, flips });
    }
  }
  return moves;
}

function countDiscs(board) {
  let b = 0;
  let w = 0;
  for (const row of board || []) {
    for (const cell of row) {
      if (cell === 'b') b += 1;
      else if (cell === 'w') w += 1;
    }
  }
  return { b, w };
}

function applyReversiMove(state, r, c) {
  const flips = getFlips(state.board, r, c, state.turn);
  if (flips.length === 0) return state;

  const board = state.board.map((row) => [...row]);
  board[r][c] = state.turn;
  for (const [fr, fc] of flips) board[fr][fc] = state.turn;

  const nextPlayer = state.turn === 'b' ? 'w' : 'b';
  const nextMoves = getLegalReversiMoves(board, nextPlayer);
  if (nextMoves.length > 0) {
    return {
      ...state,
      board,
      turn: nextPlayer,
      lastMove: [r, c],
      passed: false,
      status: 'playing'
    };
  }

  const sameMoves = getLegalReversiMoves(board, state.turn);
  if (sameMoves.length > 0) {
    return {
      ...state,
      board,
      turn: state.turn,
      lastMove: [r, c],
      passed: true,
      status: 'playing'
    };
  }

  const { b, w } = countDiscs(board);
  const scores = { ...(state.scores || { b: 0, w: 0, draws: 0 }) };
  if (b > w) scores.b += 1;
  else if (w > b) scores.w += 1;
  else scores.draws += 1;

  return {
    ...state,
    board,
    lastMove: [r, c],
    passed: false,
    status: 'finished',
    scores
  };
}

export default function ReversiGame({ onlineState, onSaveOnline }) {
  const [mode, setMode] = useState('online'); // 'online' | 'ai'
  const [difficulty, setDifficulty] = useState('smart'); // 'easy' | 'smart'
  const [localState, setLocalState] = useState(() => createInitialReversiState());
  const [history, setHistory] = useState([]);

  const state = mode === 'online' ? onlineState : localState;
  const updateState = (next) => {
    if (mode === 'online') onSaveOnline(next);
    else setLocalState(next);
  };

  const legalMoves = useMemo(
    () => (state?.status === 'playing' ? getLegalReversiMoves(state.board, state.turn) : []),
    [state]
  );
  const legalKeySet = useMemo(() => new Set(legalMoves.map((m) => `${m.r},${m.c}`)), [legalMoves]);
  const counts = useMemo(() => countDiscs(state?.board), [state?.board]);

  // AI plays White in solo mode
  useEffect(() => {
    if (mode !== 'ai' || state?.status !== 'playing' || state?.turn !== 'w') return;
    if (legalMoves.length === 0) return;

    const timer = setTimeout(() => {
      let pick = legalMoves[Math.floor(Math.random() * legalMoves.length)];
      if (difficulty === 'smart') {
        pick = [...legalMoves].sort(
          (a, b) =>
            WEIGHTS[b.r][b.c] + b.flips.length * 0.5 - (WEIGHTS[a.r][a.c] + a.flips.length * 0.5)
        )[0];
      }
      setHistory((h) => [...h, state]);
      setLocalState(applyReversiMove(state, pick.r, pick.c));
    }, 380);
    return () => clearTimeout(timer);
  }, [mode, state, legalMoves, difficulty]);

  const handleCellClick = (r, c) => {
    if (!state || state.status !== 'playing') return;
    if (mode === 'ai' && state.turn !== 'b') return;
    if (!legalKeySet.has(`${r},${c}`)) return;
    if (mode === 'ai') setHistory((h) => [...h, state]);
    updateState(applyReversiMove(state, r, c));
  };

  const handleUndo = () => {
    if (mode !== 'ai' || history.length === 0) return;
    const prev = [...history];
    // Pop back to player's turn
    let restored = prev.pop();
    while (restored && restored.turn === 'w' && prev.length > 0) {
      restored = prev.pop();
    }
    if (restored) {
      setLocalState(restored);
      setHistory(prev);
    }
  };

  const handleReset = () => {
    setHistory([]);
    updateState(createInitialReversiState(state?.scores || { b: 0, w: 0, draws: 0 }));
  };

  const statusText =
    state?.status === 'finished'
      ? counts.b === counts.w
        ? `Draw (${counts.b}–${counts.w})`
        : `${counts.b > counts.w ? 'Black' : 'White'} wins (${counts.b}–${counts.w})`
      : state?.passed
        ? `Opponent had no moves — ${state.turn === 'b' ? 'Black' : 'White'} goes again`
        : `${state?.turn === 'b' ? 'Black' : 'White'} to move`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1">
          <button
            type="button"
            onClick={() => setMode('online')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              mode === 'online' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Duo Live
          </button>
          <button
            type="button"
            onClick={() => setMode('ai')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              mode === 'ai' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            vs AI
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {mode === 'ai' && (
            <>
              <button
                type="button"
                onClick={() => setDifficulty((d) => (d === 'smart' ? 'easy' : 'smart'))}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium border border-white/10 bg-white/5 hover:bg-white/10"
              >
                {difficulty === 'smart' ? 'Smart AI' : 'Easy AI'}
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0}
                className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-35"
                title="Undo"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10"
            title="New Game"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className={`rounded-2xl border p-2.5 ${state?.turn === 'b' && state?.status === 'playing' ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 nx-subtle'}`}>
          <div className="text-[10px] uppercase tracking-wider nx-text-muted">Black</div>
          <div className="text-lg font-bold">{counts.b}</div>
          <div className="text-[10px] nx-text-muted">Wins: {state?.scores?.b || 0}</div>
        </div>
        <div className="rounded-2xl border border-white/10 nx-subtle p-2.5 flex flex-col justify-center">
          <div className="text-[11px] font-semibold leading-tight">{statusText}</div>
        </div>
        <div className={`rounded-2xl border p-2.5 ${state?.turn === 'w' && state?.status === 'playing' ? 'border-white/40 bg-white/10' : 'border-white/10 nx-subtle'}`}>
          <div className="text-[10px] uppercase tracking-wider nx-text-muted">White</div>
          <div className="text-lg font-bold">{counts.w}</div>
          <div className="text-[10px] nx-text-muted">Wins: {state?.scores?.w || 0}</div>
        </div>
      </div>

      <div className="mx-auto max-w-[420px] rounded-2xl border border-emerald-500/25 bg-emerald-950/60 p-2 shadow-xl">
        <div className="grid grid-cols-8 gap-1">
          {(state?.board || []).map((row, r) =>
            row.map((cell, c) => {
              const isLegal = legalKeySet.has(`${r},${c}`) && (mode !== 'ai' || state.turn === 'b');
              const isLast = state?.lastMove?.[0] === r && state?.lastMove?.[1] === c;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleCellClick(r, c)}
                  className="aspect-square rounded-lg bg-emerald-900/55 border border-emerald-400/15 flex items-center justify-center hover:bg-emerald-800/60 transition-colors relative"
                >
                  {cell ? (
                    <span
                      className={`h-[76%] w-[76%] rounded-full shadow-md transition-transform ${
                        cell === 'b'
                          ? 'bg-gradient-to-br from-zinc-700 to-zinc-950 border border-white/15'
                          : 'bg-gradient-to-br from-white to-zinc-300 border border-black/15'
                      } ${isLast ? 'ring-2 ring-amber-400/80' : ''}`}
                    />
                  ) : isLegal ? (
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-300/60" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
