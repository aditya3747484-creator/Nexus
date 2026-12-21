import { useEffect, useMemo, useState } from 'react';
import { Eye, Lock, Play, RotateCcw, Send, Shuffle, Trophy } from 'lucide-react';
import { pickRandomWordleWord } from '../../data/gamesData.js';
import { apiFetch } from '../../api/client.js';

const KB_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK']
];

const COLOR_MAP = {
  correct: 'bg-emerald-500 text-white border-emerald-400',
  present: 'bg-amber-500 text-white border-amber-400',
  absent: 'bg-zinc-700/90 text-zinc-200 border-zinc-600'
};

function makeRoundId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function WordleDuelGame({
  state,
  setState,
  currentUser,
  partner,
  saveGame,
  onSound
}) {
  const [draft, setDraft] = useState('');
  const [customWord, setCustomWord] = useState('');
  const [hintInput, setHintInput] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const uid = String(currentUser.id);
  const myName = currentUser.displayName || currentUser.username || 'You';
  const partnerId = partner?.id ? String(partner.id) : null;
  const phase = state?.phase || 'idle';
  const mode = state?.mode || 'race';
  const isSetterInCustom = mode === 'custom' && String(state?.setterId) === uid;
  const myData = state?.players?.[uid] || { name: myName, guesses: [], done: false, won: false };
  const oppEntry = Object.entries(state?.players || {}).find(([k]) => String(k) !== uid);
  const oppData = oppEntry?.[1] || (partnerId ? { name: partner?.displayName || 'Partner', guesses: [], done: false, won: false } : null);

  const keyColors = useMemo(() => {
    const map = {};
    const rank = { absent: 1, present: 2, correct: 3 };
    for (const g of myData.guesses || []) {
      const letters = String(g.word || '').split('');
      (g.colors || []).forEach((col, i) => {
        const ch = letters[i];
        if (!ch || !/[A-Z]/.test(ch)) return;
        if (!map[ch] || rank[col] > rank[map[ch]]) {
          map[ch] = col;
        }
      });
    }
    return map;
  }, [myData.guesses]);

  const canType = phase === 'playing' && !isSetterInCustom && !myData.done && !submitting;

  const submitGuess = async () => {
    if (!canType) return;
    if (draft.length !== 5) {
      setError('Enter a 5-letter word.');
      onSound('wrong');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/games/wordle/guess', {
        method: 'POST',
        body: JSON.stringify({ guess: draft })
      });
      if (res?.state) {
        setState(res.state);
        const last = res.state.players?.[uid]?.guesses?.slice(-1)?.[0];
        if (last?.colors?.every((c) => c === 'correct')) onSound('win');
        else if (last?.colors?.some((c) => c === 'correct' || c === 'present')) onSound('correct');
        else onSound('wrong');
      }
      setDraft('');
    } catch (err) {
      setError(err?.message || 'Could not submit guess.');
      onSound('wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyPress = (k) => {
    if (!canType) return;
    if (k === 'ENTER') {
      submitGuess();
    } else if (k === 'BACK') {
      setDraft((d) => d.slice(0, -1));
      setError('');
    } else if (/^[A-Z]$/.test(k) && draft.length < 5) {
      setDraft((d) => d + k);
      setError('');
      onSound('pop');
    }
  };

  useEffect(() => {
    if (!canType) return undefined;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        submitGuess();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setDraft((d) => d.slice(0, -1));
      } else if (/^[a-zA-Z]$/.test(e.key) && draft.length < 5) {
        setDraft((d) => d + e.key.toUpperCase());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const startRace = () => {
    const word = pickRandomWordleWord();
    const next = {
      roundId: makeRoundId(),
      phase: 'playing',
      mode: 'race',
      secretWord: word,
      setterId: null,
      setterName: '',
      hint: '',
      players: {},
      winnerId: null,
      winnerName: null
    };
    setDraft('');
    setError('');
    onSound('move');
    setState({ ...next, secretWord: '', hasSecretWord: true });
    saveGame('wordle', next, {
      title: 'Wordle Duel',
      message: `${myName} started a 5-letter race!`,
      kind: 'invite'
    });
  };

  const startCustom = (e) => {
    e.preventDefault();
    const clean = customWord.toUpperCase().replace(/[^A-Z]/g, '');
    if (clean.length !== 5) {
      setError('Custom word must be exactly 5 letters.');
      return;
    }
    const next = {
      roundId: makeRoundId(),
      phase: 'playing',
      mode: 'custom',
      secretWord: clean,
      setterId: uid,
      setterName: myName,
      hint: hintInput.trim().slice(0, 60),
      players: {},
      winnerId: null,
      winnerName: null
    };
    setCustomWord('');
    setHintInput('');
    setDraft('');
    setError('');
    onSound('lock');
    setState(next);
    saveGame('wordle', next, {
      title: 'Wordle Duel',
      message: `${myName} set a secret 5-letter word for you!`,
      kind: 'invite'
    });
  };

  if (phase === 'idle') {
    return (
      <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-5 sm:p-6 space-y-5">
        <div className="text-center space-y-1">
          <h2 className="text-lg font-bold tracking-tight">Wordle Duel</h2>
          <p className="text-xs nx-text-muted">
            Crack the 5-letter word in 6 tries. Your partner only sees your color grid — zero spoilers.
          </p>
        </div>

        <button
          type="button"
          onClick={startRace}
          className="w-full py-3 rounded-2xl nx-accent-bg text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
        >
          <Shuffle className="h-4 w-4" />
          Start Random Word Race
        </button>

        <div className="relative flex items-center justify-center">
          <div className="h-px w-full bg-[var(--nx-border)]" />
          <span className="px-3 text-[10px] uppercase tracking-widest nx-text-muted nx-card absolute">
            or set a custom word
          </span>
        </div>

        <form onSubmit={startCustom} className="space-y-3">
          <input
            type="password"
            maxLength={5}
            value={customWord}
            onChange={(e) => setCustomWord(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder="Secret 5-letter word"
            className="w-full rounded-2xl border border-[var(--nx-border)] nx-subtle px-4 py-2.5 text-sm tracking-[0.35em] font-bold text-center outline-none focus:border-[var(--nx-accent)]"
          />
          <input
            type="text"
            maxLength={60}
            value={hintInput}
            onChange={(e) => setHintInput(e.target.value)}
            placeholder="Optional subtle hint..."
            className="w-full rounded-2xl border border-[var(--nx-border)] nx-subtle px-4 py-2.5 text-xs outline-none focus:border-[var(--nx-accent)]"
          />
          {error && <div className="text-xs text-rose-400 text-center">{error}</div>}
          <button
            type="submit"
            disabled={customWord.length !== 5}
            className="w-full py-2.5 rounded-2xl border border-[var(--nx-border-strong)] nx-subtle text-sm font-semibold flex items-center justify-center gap-2 hover:border-[var(--nx-accent)] disabled:opacity-40"
          >
            <Lock className="h-4 w-4" />
            Challenge Partner
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-4 sm:p-6 space-y-4">
      {/* Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full nx-accent-soft nx-accent-text text-[10px] uppercase tracking-wider font-bold">
              {mode === 'custom' ? 'Custom Word' : 'Live Race'}
            </span>
            {state?.hint && <span className="nx-text-muted font-normal">Hint: {state.hint}</span>}
          </div>
          {phase === 'finished' ? (
            <div className="text-sm font-bold flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-amber-400" />
              {state.winnerName ? `${state.winnerName} won!` : 'Nobody cracked it — Draw!'}
              {state.secretWord && (
                <span className="ml-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-400 tracking-widest text-xs font-bold">
                  {state.secretWord}
                </span>
              )}
            </div>
          ) : isSetterInCustom ? (
            <div className="text-xs nx-text-muted flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" />
              Watching {oppData?.name || 'partner'} guess{' '}
              <span className="font-bold tracking-widest text-[var(--nx-text)]">{state.secretWord}</span>
            </div>
          ) : myData.done ? (
            <div className="text-xs font-semibold text-emerald-400">
              {myData.won
                ? `Cracked in ${myData.guesses.length}/6! Waiting for partner...`
                : `Out of tries — word was ${state.secretWord}`}
            </div>
          ) : (
            <div className="text-xs nx-text-muted">Guess the 5-letter word ({6 - (myData.guesses?.length || 0)} tries left)</div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            saveGame('wordle', { phase: 'idle', mode: 'race', players: {} });
            setState({ phase: 'idle', mode: 'race', players: {} });
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-[var(--nx-accent)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {phase === 'finished' ? 'Rematch' : 'Reset'}
        </button>
      </div>

      {/* Main Boards */}
      <div className={`grid gap-4 ${isSetterInCustom ? 'grid-cols-1 max-w-xs mx-auto' : 'grid-cols-1 sm:grid-cols-[1fr_144px]'}`}>
        {/* Primary board (yours, or opponent's color grid if you set a custom word) */}
        {!isSetterInCustom ? (
          <div className="flex flex-col items-center gap-1.5">
            {Array.from({ length: 6 }).map((_, r) => {
              const g = myData.guesses?.[r];
              const isCurrent = r === (myData.guesses?.length || 0) && phase === 'playing' && !myData.done;
              return (
                <div key={r} className="grid grid-cols-5 gap-1.5">
                  {Array.from({ length: 5 }).map((__, c) => {
                    const ch = g ? g.word?.[c] : isCurrent ? draft[c] || '' : '';
                    const col = g?.colors?.[c];
                    const cls = col
                      ? COLOR_MAP[col]
                      : ch
                      ? 'nx-subtle border-[var(--nx-border-strong)] scale-[1.03]'
                      : 'nx-bg border-[var(--nx-border)]';
                    return (
                      <div
                        key={c}
                        className={`h-11 w-11 sm:h-12 sm:w-12 rounded-xl border-2 flex items-center justify-center text-lg font-extrabold tracking-wider transition-all ${cls}`}
                      >
                        {ch}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <div className="text-xs font-semibold nx-text-muted mb-1">
              {oppData?.name || 'Partner'}’s Live Tiles
            </div>
            {Array.from({ length: 6 }).map((_, r) => {
              const g = oppData?.guesses?.[r];
              return (
                <div key={r} className="grid grid-cols-5 gap-1.5">
                  {Array.from({ length: 5 }).map((__, c) => {
                    const col = g?.colors?.[c];
                    return (
                      <div
                        key={c}
                        className={`h-10 w-10 rounded-xl border flex items-center justify-center text-base font-bold ${
                          col ? COLOR_MAP[col] : 'nx-bg border-[var(--nx-border)]'
                        }`}
                      >
                        {phase === 'finished' && g?.word ? g.word[c] : ''}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Live Opponent Mini Progress Grid (Colors only!) */}
        {!isSetterInCustom && (
          <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/70 p-3 flex flex-col items-center justify-center gap-2">
            <div className="text-[11px] font-semibold truncate max-w-full">
              {oppData?.name || partner?.displayName || 'Partner'}
            </div>
            <div className="flex flex-col gap-1">
              {Array.from({ length: 6 }).map((_, r) => {
                const g = oppData?.guesses?.[r];
                return (
                  <div key={r} className="grid grid-cols-5 gap-1">
                    {Array.from({ length: 5 }).map((__, c) => {
                      const col = g?.colors?.[c];
                      return (
                        <div
                          key={c}
                          className={`h-4 w-4 rounded-sm border transition-colors ${
                            col === 'correct'
                              ? 'bg-emerald-500 border-emerald-400'
                              : col === 'present'
                              ? 'bg-amber-500 border-amber-400'
                              : col === 'absent'
                              ? 'bg-zinc-700 border-zinc-600'
                              : 'nx-bg border-[var(--nx-border)] opacity-60'
                          }`}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
            <div className="text-[10px] nx-text-muted text-center">
              {oppData?.done
                ? oppData.won
                  ? `Solved in ${oppData.guesses.length}/6`
                  : 'Finished (0/6)'
                : `${oppData?.guesses?.length || 0}/6 guesses`}
            </div>
          </div>
        )}
      </div>

      {error && <div className="text-xs text-rose-400 text-center font-medium">{error}</div>}

      {/* On-screen keyboard */}
      {!isSetterInCustom && phase === 'playing' && !myData.done && (
        <div className="space-y-1.5 pt-1 select-none">
          {KB_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex justify-center gap-1">
              {row.map((k) => {
                const col = keyColors[k];
                const isWide = k === 'ENTER' || k === 'BACK';
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKeyPress(k)}
                    className={`h-10 rounded-xl border text-[11px] font-bold transition-all active:scale-95 ${
                      isWide ? 'px-2.5 sm:px-3.5 text-[10px]' : 'w-8 sm:w-9'
                    } ${
                      col
                        ? COLOR_MAP[col]
                        : 'nx-subtle border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
                    }`}
                  >
                    {k === 'BACK' ? '⌫' : k === 'ENTER' ? <Send className="h-3.5 w-3.5 mx-auto" /> : k}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {phase === 'finished' && (
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={startRace}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold"
          >
            <Play className="h-3.5 w-3.5" />
            Quick Rematch
          </button>
        </div>
      )}
    </div>
  );
}
