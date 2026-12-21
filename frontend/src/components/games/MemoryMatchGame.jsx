import { useEffect, useState, useRef } from 'react';
import {
  RotateCcw,
  Users,
  User,
  Moon,
  Sun,
  Star,
  Flame,
  Heart,
  Sparkles,
  Diamond,
  Compass,
  Feather,
  Music,
  Anchor,
  Crown,
  Leaf,
  Zap,
  Shield,
  Clock
} from 'lucide-react';

const ICON_POOL = [
  { id: 'moon', icon: Moon, color: 'text-indigo-300' },
  { id: 'sun', icon: Sun, color: 'text-amber-300' },
  { id: 'star', icon: Star, color: 'text-yellow-300' },
  { id: 'flame', icon: Flame, color: 'text-orange-400' },
  { id: 'heart', icon: Heart, color: 'text-rose-400' },
  { id: 'sparkles', icon: Sparkles, color: 'text-violet-300' },
  { id: 'diamond', icon: Diamond, color: 'text-cyan-300' },
  { id: 'compass', icon: Compass, color: 'text-emerald-300' },
  { id: 'feather', icon: Feather, color: 'text-sky-300' },
  { id: 'music', icon: Music, color: 'text-pink-300' },
  { id: 'anchor', icon: Anchor, color: 'text-blue-300' },
  { id: 'crown', icon: Crown, color: 'text-amber-200' },
  { id: 'leaf', icon: Leaf, color: 'text-green-300' },
  { id: 'zap', icon: Zap, color: 'text-lime-300' },
  { id: 'shield', icon: Shield, color: 'text-teal-300' },
  { id: 'clock', icon: Clock, color: 'text-purple-300' }
];

const ICON_MAP = Object.fromEntries(ICON_POOL.map((i) => [i.id, i]));
const BEST_KEY_PREFIX = 'nexplay_memory_best_';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createMemoryState(difficulty = 'easy', scores = { p1: 0, p2: 0, draws: 0 }) {
  const pairCount = difficulty === 'hard' ? 12 : 8;
  const chosen = shuffle(ICON_POOL).slice(0, pairCount);
  const deck = shuffle(
    chosen.flatMap((item, idx) => [
      { id: `${idx}a`, symbol: item.id, matchedBy: null },
      { id: `${idx}b`, symbol: item.id, matchedBy: null }
    ])
  );
  return {
    difficulty,
    deck,
    flipped: [], // indices currently flipped (max 2)
    turn: 'p1', // 'p1' | 'p2'
    moves: 0,
    roundScores: { p1: 0, p2: 0 },
    scores,
    mismatchAt: null
  };
}

export default function MemoryMatchGame({ onlineState, onSaveOnline }) {
  const [mode, setMode] = useState('online'); // 'online' | 'solo'
  const [soloState, setSoloState] = useState(() => createMemoryState('easy'));
  const [bestEasy, setBestEasy] = useState(() => {
    try { return Number(localStorage.getItem(`${BEST_KEY_PREFIX}easy`)) || null; } catch { return null; }
  });
  const [bestHard, setBestHard] = useState(() => {
    try { return Number(localStorage.getItem(`${BEST_KEY_PREFIX}hard`)) || null; } catch { return null; }
  });
  const lockTimer = useRef(null);

  const state = mode === 'online' ? onlineState : soloState;
  const updateState = (next) => {
    if (mode === 'online') {
      onSaveOnline(next);
    } else {
      setSoloState(next);
    }
  };

  useEffect(() => () => clearTimeout(lockTimer.current), []);

  // Auto-flip mismatched pair back after short reveal
  useEffect(() => {
    if (!state || state.flipped?.length !== 2) return;
    const [i1, i2] = state.flipped;
    const c1 = state.deck[i1];
    const c2 = state.deck[i2];
    if (!c1 || !c2 || c1.symbol === c2.symbol) return;

    clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(() => {
      updateState({
        ...state,
        flipped: [],
        turn: mode === 'online' ? (state.turn === 'p1' ? 'p2' : 'p1') : 'p1',
        mismatchAt: null
      });
    }, 850);
  }, [state?.flipped?.join(','), state?.moves, mode]);

  const deck = state?.deck || [];
  const allMatched = deck.length > 0 && deck.every((c) => c.matchedBy);
  const isHard = state?.difficulty === 'hard';

  // Save solo personal best
  useEffect(() => {
    if (mode !== 'solo' || !allMatched || !state?.moves) return;
    const key = `${BEST_KEY_PREFIX}${state.difficulty}`;
    const currentBest = state.difficulty === 'hard' ? bestHard : bestEasy;
    if (!currentBest || state.moves < currentBest) {
      try { localStorage.setItem(key, String(state.moves)); } catch {}
      if (state.difficulty === 'hard') setBestHard(state.moves);
      else setBestEasy(state.moves);
    }
  }, [allMatched, mode, state?.moves, state?.difficulty]);

  const handleCardClick = (index) => {
    if (!state || allMatched) return;
    const card = deck[index];
    if (!card || card.matchedBy) return;
    const flipped = state.flipped || [];
    if (flipped.includes(index) || flipped.length >= 2) return;

    const nextFlipped = [...flipped, index];
    if (nextFlipped.length < 2) {
      updateState({ ...state, flipped: nextFlipped });
      return;
    }

    const [i1, i2] = nextFlipped;
    const c1 = deck[i1];
    const c2 = deck[i2];
    const nextMoves = (state.moves || 0) + 1;

    if (c1.symbol === c2.symbol) {
      const nextDeck = deck.map((c, i) =>
        i === i1 || i === i2 ? { ...c, matchedBy: state.turn } : c
      );
      const nextRoundScores = {
        p1: (state.roundScores?.p1 || 0) + (state.turn === 'p1' ? 1 : 0),
        p2: (state.roundScores?.p2 || 0) + (state.turn === 'p2' ? 1 : 0)
      };
      const done = nextDeck.every((c) => c.matchedBy);
      const nextScores = { ...(state.scores || { p1: 0, p2: 0, draws: 0 }) };
      if (done && mode === 'online') {
        if (nextRoundScores.p1 > nextRoundScores.p2) nextScores.p1 += 1;
        else if (nextRoundScores.p2 > nextRoundScores.p1) nextScores.p2 += 1;
        else nextScores.draws += 1;
      }
      updateState({
        ...state,
        deck: nextDeck,
        flipped: [],
        moves: nextMoves,
        roundScores: nextRoundScores,
        scores: nextScores
      });
    } else {
      updateState({
        ...state,
        flipped: nextFlipped,
        moves: nextMoves,
        mismatchAt: Date.now()
      });
    }
  };

  const handleRestart = (difficulty = state?.difficulty || 'easy') => {
    clearTimeout(lockTimer.current);
    updateState(createMemoryState(difficulty, state?.scores || { p1: 0, p2: 0, draws: 0 }));
  };

  const p1Pairs = state?.roundScores?.p1 || 0;
  const p2Pairs = state?.roundScores?.p2 || 0;
  const currentBest = isHard ? bestHard : bestEasy;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1">
          <button
            type="button"
            onClick={() => setMode('online')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              mode === 'online' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Duo Live
          </button>
          <button
            type="button"
            onClick={() => setMode('solo')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              mode === 'solo' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Solo Offline
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {['easy', 'hard'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleRestart(d)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                state?.difficulty === d
                  ? 'border-white/25 bg-white/15 text-white'
                  : 'border-white/10 bg-white/5 nx-text-muted hover:text-white'
              }`}
            >
              {d === 'easy' ? '4×4' : '4×6'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleRestart()}
            className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition-colors"
            title="New Game"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {mode === 'online' ? (
          <>
            <div className={`rounded-2xl border p-2.5 transition-colors ${state?.turn === 'p1' && !allMatched ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 nx-subtle'}`}>
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Player 1</div>
              <div className="text-lg font-bold">{p1Pairs}</div>
              <div className="text-[10px] nx-text-muted">Wins: {state?.scores?.p1 || 0}</div>
            </div>
            <div className="rounded-2xl border border-white/10 nx-subtle p-2.5">
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Moves</div>
              <div className="text-lg font-bold">{state?.moves || 0}</div>
              <div className="text-[10px] nx-text-muted">{allMatched ? 'Finished' : state?.turn === 'p1' ? 'P1 turn' : 'P2 turn'}</div>
            </div>
            <div className={`rounded-2xl border p-2.5 transition-colors ${state?.turn === 'p2' && !allMatched ? 'border-cyan-400/50 bg-cyan-500/10' : 'border-white/10 nx-subtle'}`}>
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Player 2</div>
              <div className="text-lg font-bold">{p2Pairs}</div>
              <div className="text-[10px] nx-text-muted">Wins: {state?.scores?.p2 || 0}</div>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-white/10 nx-subtle p-2.5">
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Moves</div>
              <div className="text-lg font-bold">{state?.moves || 0}</div>
            </div>
            <div className="rounded-2xl border border-white/10 nx-subtle p-2.5">
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Pairs</div>
              <div className="text-lg font-bold">
                {p1Pairs}/{deck.length / 2}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 nx-subtle p-2.5">
              <div className="text-[10px] uppercase tracking-wider nx-text-muted">Best</div>
              <div className="text-lg font-bold">{currentBest ?? '—'}</div>
            </div>
          </>
        )}
      </div>

      {allMatched && (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-center text-sm font-semibold text-emerald-200">
          {mode === 'solo'
            ? `Cleared in ${state.moves} moves!`
            : p1Pairs === p2Pairs
              ? `It’s a draw (${p1Pairs}–${p2Pairs})!`
              : `${p1Pairs > p2Pairs ? 'Player 1' : 'Player 2'} wins (${p1Pairs}–${p2Pairs})!`}
        </div>
      )}

      <div className={`grid gap-2.5 ${isHard ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-4'}`}>
        {deck.map((card, idx) => {
          const isFlipped = Boolean(card.matchedBy) || (state?.flipped || []).includes(idx);
          const meta = ICON_MAP[card.symbol];
          const Icon = meta?.icon || Star;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardClick(idx)}
              className={`aspect-square rounded-2xl border flex items-center justify-center transition-all duration-200 active:scale-95 ${
                card.matchedBy
                  ? card.matchedBy === 'p1'
                    ? 'border-emerald-400/40 bg-emerald-500/15'
                    : 'border-cyan-400/40 bg-cyan-500/15'
                  : isFlipped
                    ? 'border-white/25 bg-white/10 scale-[1.02]'
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
              }`}
              aria-label={isFlipped ? card.symbol : 'Hidden card'}
            >
              {isFlipped ? (
                <Icon className={`h-7 w-7 ${meta?.color || 'text-white'}`} />
              ) : (
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
