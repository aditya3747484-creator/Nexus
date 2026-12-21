import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Undo2, Users, Bot } from 'lucide-react';

const SIZE = 13;
const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];

export function createInitialGomokuState(scores = { b: 0, w: 0, draws: 0 }) {
  return {
    board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
    turn: 'b',
    lastMove: null,
    winLine: [],
    winner: null, // 'b' | 'w' | 'draw' | null
    scores
  };
}

function checkGomokuWin(board, r, c, player) {
  for (const [dr, dc] of DIRS) {
    const line = [[r, c]];
    for (const sign of [1, -1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) {
        line.push([nr, nc]);
        nr += dr * sign;
        nc += dc * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}

function evaluateCell(board, r, c, player) {
  const opp = player === 'b' ? 'w' : 'b';
  let score = 0;
  for (const [dr, dc] of DIRS) {
    for (const p of [player, opp]) {
      let count = 1;
      let open = 0;
      for (const sign of [1, -1]) {
        let nr = r + dr * sign;
        let nc = c + dc * sign;
        while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === p) {
          count += 1;
          nr += dr * sign;
          nc += dc * sign;
        }
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !board[nr][nc]) open += 1;
      }
      const mult = p === player ? 1.15 : 1.0;
      if (count >= 5) score += 100000 * mult;
      else if (count === 4 && open === 2) score += 12000 * mult;
      else if (count === 4 && open === 1) score += 2500 * mult;
      else if (count === 3 && open === 2) score += 1200 * mult;
      else if (count === 3 && open === 1) score += 220 * mult;
      else if (count === 2 && open === 2) score += 80 * mult;
      else score += count * 5;
    }
  }
  const centerDist = Math.abs(r - Math.floor(SIZE / 2)) + Math.abs(c - Math.floor(SIZE / 2));
  return score - centerDist * 2;
}

function pickAiMove(board) {
  let best = null;
  let bestScore = -Infinity;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c]) continue;
      const val = evaluateCell(board, r, c, 'w');
      if (val > bestScore) {
        bestScore = val;
        best = [r, c];
      }
    }
  }
  return best || [Math.floor(SIZE / 2), Math.floor(SIZE / 2)];
}

export default function GomokuGame({ onlineState, onSaveOnline }) {
  const [mode, setMode] = useState('online'); // 'online' | 'ai'
  const [localState, setLocalState] = useState(() => createInitialGomokuState());
  const [history, setHistory] = useState([]);

  const state = mode === 'online' ? onlineState : localState;
  const updateState = (next) => {
    if (mode === 'online') onSaveOnline(next);
    else setLocalState(next);
  };

  const winSet = useMemo(
    () => new Set((state?.winLine || []).map(([r, c]) => `${r},${c}`)),
    [state?.winLine]
  );

  const placeStone = (curr, r, c) => {
    if (!curr || curr.winner || curr.board[r]?.[c]) return curr;
    const board = curr.board.map((row) => [...row]);
    board[r][c] = curr.turn;
    const line = checkGomokuWin(board, r, c, curr.turn);
    const isFull = !line && board.every((row) => row.every(Boolean));
    const scores = { ...(curr.scores || { b: 0, w: 0, draws: 0 }) };
    let winner = null;
    if (line) {
      winner = curr.turn;
      scores[curr.turn] += 1;
    } else if (isFull) {
      winner = 'draw';
      scores.draws += 1;
    }
    return {
      ...curr,
      board,
      turn: curr.turn === 'b' ? 'w' : 'b',
      lastMove: [r, c],
      winLine: line || [],
      winner,
      scores
    };
  };

  useEffect(() => {
    if (mode !== 'ai' || state?.winner || state?.turn !== 'w') return;
    const timer = setTimeout(() => {
      const [r, c] = pickAiMove(state.board);
      setHistory((h) => [...h, state]);
      setLocalState(placeStone(state, r, c));
    }, 300);
    return () => clearTimeout(timer);
  }, [mode, state]);

  const handleCellClick = (r, c) => {
    if (!state || state.winner || state.board[r]?.[c]) return;
    if (mode === 'ai' && state.turn !== 'b') return;
    if (mode === 'ai') setHistory((h) => [...h, state]);
    updateState(placeStone(state, r, c));
  };

  const handleUndo = () => {
    if (mode !== 'ai' || history.length === 0) return;
    const prev = [...history];
    let restored = prev.pop();
    while (restored && restored.turn === 'w' && prev.length > 0) restored = prev.pop();
    if (restored) {
      setLocalState(restored);
      setHistory(prev);
    }
  };

  const handleReset = () => {
    setHistory([]);
    updateState(createInitialGomokuState(state?.scores || { b: 0, w: 0, draws: 0 }));
  };

  const statusText = state?.winner
    ? state.winner === 'draw'
      ? 'Draw!'
      : `${state.winner === 'b' ? 'Obsidian (Black)' : 'Pearl (White)'} wins!`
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
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-35"
              title="Undo"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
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
        <div className={`rounded-2xl border p-2 ${state?.turn === 'b' && !state?.winner ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 nx-subtle'}`}>
          <div className="text-[10px] uppercase tracking-wider nx-text-muted">Black</div>
          <div className="text-base font-bold">{state?.scores?.b || 0}</div>
        </div>
        <div className="rounded-2xl border border-white/10 nx-subtle p-2 flex items-center justify-center">
          <span className="text-xs font-semibold">{statusText}</span>
        </div>
        <div className={`rounded-2xl border p-2 ${state?.turn === 'w' && !state?.winner ? 'border-white/40 bg-white/10' : 'border-white/10 nx-subtle'}`}>
          <div className="text-[10px] uppercase tracking-wider nx-text-muted">White</div>
          <div className="text-base font-bold">{state?.scores?.w || 0}</div>
        </div>
      </div>

      <div className="mx-auto max-w-[440px] rounded-2xl border border-amber-300/20 bg-stone-900/90 p-2 shadow-xl">
        <div
          className="grid gap-[1px] bg-white/10"
          style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}
        >
          {(state?.board || []).map((row, r) =>
            row.map((cell, c) => {
              const isLast = state?.lastMove?.[0] === r && state?.lastMove?.[1] === c;
              const isWin = winSet.has(`${r},${c}`);
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleCellClick(r, c)}
                  className="aspect-square bg-stone-800/95 hover:bg-stone-700/80 flex items-center justify-center transition-colors relative"
                  aria-label={`Row ${r + 1}, Column ${c + 1}`}
                >
                  {cell && (
                    <span
                      className={`h-[78%] w-[78%] rounded-full shadow ${
                        cell === 'b'
                          ? 'bg-gradient-to-br from-zinc-600 to-black border border-white/20'
                          : 'bg-gradient-to-br from-white to-zinc-300 border border-black/20'
                      } ${isWin ? 'ring-2 ring-emerald-400' : isLast ? 'ring-2 ring-amber-400' : ''}`}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
      <p className="text-center text-[11px] nx-text-muted">Connect 5 stones horizontally, vertically, or diagonally to win.</p>
    </div>
  );
}
