import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flame, Play, RotateCcw, Timer, Trophy, Zap } from 'lucide-react';
import { TRIVIA_CATEGORIES, buildTriviaDeck } from '../../data/gamesData.js';
import { apiFetch } from '../../api/client.js';

const QUESTION_SEC = 15;

export default function TriviaBattleGame({
  state,
  setState,
  currentUser,
  partner,
  saveGame,
  recordScore,
  onSound
}) {
  const uid = String(currentUser.id);
  const myName = currentUser.displayName || currentUser.username || 'You';
  const partnerId = partner?.id ? String(partner.id) : null;
  const [selectedCat, setSelectedCat] = useState('mixed');
  const [roundLen, setRoundLen] = useState(8);
  const [timeLeft, setTimeLeft] = useState(QUESTION_SEC);
  const [locking, setLocking] = useState(false);
  const recordedRef = useRef(null);

  const phase = state?.phase || 'setup';
  const questions = Array.isArray(state?.questions) ? state.questions : [];
  const qIdx = state?.currentIndex || 0;
  const currentQ = questions[qIdx] || null;
  const curAnswers = state?.answers?.[String(qIdx)] || state?.answers?.[qIdx] || {};
  const myAnswer = curAnswers[uid];
  const oppEntry = Object.entries(curAnswers).find(([k]) => String(k) !== uid);
  const oppAnswer = oppEntry?.[1] || null;
  const revealed = Boolean(state?.revealed || phase === 'finished');

  // Compute live scores & streaks cleanly from revealed answers
  const standings = useMemo(() => {
    const scores = {};
    const streaks = {};
    const playerIds = new Set([uid]);
    if (partnerId) playerIds.add(partnerId);
    for (const ansMap of Object.values(state?.answers || {})) {
      for (const pid of Object.keys(ansMap || {})) playerIds.add(String(pid));
    }
    for (const pid of playerIds) {
      scores[pid] = 0;
      streaks[pid] = 0;
    }

    const limit = phase === 'finished' ? questions.length : qIdx + (revealed ? 1 : 0);
    for (let i = 0; i < limit; i += 1) {
      const q = questions[i];
      const map = state?.answers?.[String(i)] || state?.answers?.[i] || {};
      if (!q) continue;
      for (const pid of playerIds) {
        const a = map[pid];
        if (a && a.choiceIndex === q.a) {
          streaks[pid] = (streaks[pid] || 0) + 1;
          const speedBonus = Math.round(((Number(a.timeLeft) || 0) / QUESTION_SEC) * 50);
          const streakBonus = streaks[pid] > 1 ? Math.min(100, (streaks[pid] - 1) * 25) : 0;
          scores[pid] = (scores[pid] || 0) + 100 + speedBonus + streakBonus;
        } else {
          streaks[pid] = 0;
        }
      }
    }
    return { scores, streaks };
  }, [state, questions, qIdx, revealed, phase, uid, partnerId]);

  // Countdown timer synced to questionStartedAt
  useEffect(() => {
    if (phase !== 'playing' || revealed || !currentQ) return undefined;
    const started = Number(state?.questionStartedAt) || Date.now();
    const tick = () => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      const rem = Math.max(0, QUESTION_SEC - elapsed);
      setTimeLeft(rem);
      if (rem === 0 && !revealed) {
        // Reveal automatically when timer runs out
        apiFetch('/api/games/trivia', {
          method: 'PATCH',
          body: JSON.stringify({
            expectedRoundId: state.roundId,
            ops: [{ path: ['revealed'], value: true }]
          })
        })
          .then((res) => {
            if (res?.state) setState(res.state);
          })
          .catch(() => {});
      } else if (rem <= 3 && rem > 0 && !myAnswer) {
        onSound('tick');
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [phase, revealed, currentQ, state?.questionStartedAt, state?.roundId, myAnswer, setState, onSound]);

  // Record finished match once
  useEffect(() => {
    if (phase !== 'finished' || !state?.roundId || recordedRef.current === state.roundId) return;
    recordedRef.current = state.roundId;
    const myScore = standings.scores[uid] || 0;
    const oppScore = partnerId ? standings.scores[partnerId] || 0 : 0;
    if (partnerId) {
      if (myScore === oppScore) {
        recordScore('trivia', null, true, `trivia:${state.roundId}`);
        onSound('draw');
      } else {
        const winner = myScore > oppScore ? uid : partnerId;
        recordScore('trivia', winner, false, `trivia:${state.roundId}`);
        onSound(winner === uid ? 'win' : 'lose');
      }
    }
  }, [phase, state?.roundId, standings.scores, uid, partnerId, recordScore, onSound]);

  const startGame = () => {
    const deck = buildTriviaDeck(selectedCat, roundLen);
    const next = {
      roundId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: selectedCat,
      phase: 'playing',
      questions: deck,
      currentIndex: 0,
      answers: {},
      revealed: false,
      questionStartedAt: Date.now()
    };
    setTimeLeft(QUESTION_SEC);
    onSound('move');
    setState(next);
    const catLabel = TRIVIA_CATEGORIES.find((c) => c.id === selectedCat)?.label || 'Mixed';
    saveGame('trivia', next, {
      title: 'Trivia Battle',
      message: `${myName} started a ${catLabel} quiz (${deck.length} Qs)!`,
      kind: 'invite'
    });
  };

  const handleLockAnswer = async (choiceIndex) => {
    if (myAnswer || revealed || locking || phase !== 'playing') return;
    setLocking(true);
    try {
      const res = await apiFetch('/api/games/trivia', {
        method: 'PATCH',
        body: JSON.stringify({
          expectedRoundId: state.roundId,
          ops: [
            {
              path: ['answers', String(qIdx), uid],
              value: { name: myName, choiceIndex, timeLeft, locked: true, ts: Date.now() }
            }
          ],
          revealWhenCountAtPath: { path: ['answers', String(qIdx)], minCount: partnerId ? 2 : 1 }
        })
      });
      if (res?.state) {
        setState(res.state);
        if (res.state.revealed) {
          onSound(choiceIndex === currentQ.a ? 'correct' : 'wrong');
        } else {
          onSound('lock');
        }
      }
    } catch {
      // Ignore
    } finally {
      setLocking(false);
    }
  };

  const handleNextQuestion = () => {
    const nextIdx = qIdx + 1;
    if (nextIdx >= questions.length) {
      const done = { ...state, phase: 'finished', revealed: true };
      setState(done);
      saveGame('trivia', done);
    } else {
      const next = {
        ...state,
        currentIndex: nextIdx,
        revealed: false,
        questionStartedAt: Date.now()
      };
      setTimeLeft(QUESTION_SEC);
      onSound('move');
      setState(next);
      saveGame('trivia', next);
    }
  };

  if (phase === 'setup') {
    return (
      <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-5 sm:p-6 space-y-5">
        <div className="text-center space-y-1">
          <h2 className="text-lg font-bold tracking-tight">Trivia Battle</h2>
          <p className="text-xs nx-text-muted">
            Fast-paced 2-player quiz with countdown timer, speed points & streak bonuses.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {TRIVIA_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCat(c.id)}
              className={`text-left rounded-2xl border p-3 transition-all ${
                selectedCat === c.id
                  ? 'nx-accent-soft border-[var(--nx-border-strong)] shadow-sm'
                  : 'nx-subtle border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
              }`}
            >
              <div className="text-xs font-semibold">{c.label}</div>
              <div className="text-[10px] nx-text-muted mt-0.5">{c.desc}</div>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 rounded-2xl nx-subtle border border-[var(--nx-border)] px-3.5 py-2.5">
          <span className="text-xs font-medium nx-text-muted">Questions</span>
          <div className="flex gap-1.5">
            {[5, 8, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRoundLen(n)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  roundLen === n ? 'nx-accent-bg' : 'nx-bg border border-[var(--nx-border)] nx-text-muted'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={startGame}
          className="w-full py-3 rounded-2xl nx-accent-bg text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Play className="h-4 w-4" />
          Start Trivia Battle
        </button>
      </div>
    );
  }

  if (phase === 'finished') {
    const myScore = standings.scores[uid] || 0;
    const oppScore = partnerId ? standings.scores[partnerId] || 0 : 0;
    const outcome =
      !partnerId || myScore === oppScore
        ? "It's a Tie!"
        : myScore > oppScore
        ? 'You Win!'
        : `${partner?.displayName || 'Partner'} Wins!`;
    return (
      <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-6 text-center space-y-5">
        <div className="h-14 w-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
          <Trophy className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold">{outcome}</h2>
          <p className="text-xs nx-text-muted">Final score after {questions.length} questions</p>
        </div>
        <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
          <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5">
            <div className="text-[11px] nx-text-muted truncate">{myName}</div>
            <div className="text-2xl font-extrabold nx-accent-text tabular-nums">{myScore}</div>
          </div>
          <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5">
            <div className="text-[11px] nx-text-muted truncate">{partner?.displayName || 'Partner'}</div>
            <div className="text-2xl font-extrabold text-rose-400 tabular-nums">{oppScore}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setState({ phase: 'setup' })}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl nx-accent-bg text-sm font-semibold"
        >
          <RotateCcw className="h-4 w-4" />
          Rematch
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-4 sm:p-6 space-y-4">
      {/* Live scores */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle px-3 py-2 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-[10px] nx-text-muted truncate">{myName}</div>
            <div className="text-base font-extrabold nx-accent-text tabular-nums">
              {standings.scores[uid] || 0}
            </div>
          </div>
          {(standings.streaks[uid] || 0) >= 2 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded-full">
              <Flame className="h-3 w-3" />
              {standings.streaks[uid]}
            </span>
          )}
        </div>
        <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle px-3 py-2 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-[10px] nx-text-muted truncate">{partner?.displayName || 'Partner'}</div>
            <div className="text-base font-extrabold text-rose-400 tabular-nums">
              {partnerId ? standings.scores[partnerId] || 0 : 0}
            </div>
          </div>
          {partnerId && (standings.streaks[partnerId] || 0) >= 2 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded-full">
              <Flame className="h-3 w-3" />
              {standings.streaks[partnerId]}
            </span>
          )}
        </div>
      </div>

      {/* Progress & Timer */}
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold nx-text-muted">
          Question {qIdx + 1} / {questions.length}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold tabular-nums border ${
            timeLeft <= 4 && !revealed
              ? 'bg-rose-500/20 border-rose-500/40 text-rose-400 animate-pulse'
              : 'nx-subtle border-[var(--nx-border)]'
          }`}
        >
          <Timer className="h-3.5 w-3.5" />
          {revealed ? 'Revealed' : `${timeLeft}s`}
        </span>
      </div>

      <div className="h-1.5 rounded-full nx-subtle overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${
            timeLeft <= 4 ? 'bg-rose-500' : 'nx-accent-bg'
          }`}
          style={{ width: `${revealed ? 100 : (timeLeft / QUESTION_SEC) * 100}%` }}
        />
      </div>

      {/* Question Card */}
      {currentQ && (
        <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/60 p-4 sm:p-5 space-y-4">
          <div className="text-[10px] uppercase tracking-widest nx-accent-text font-bold">
            {TRIVIA_CATEGORIES.find((c) => c.id === currentQ.cat)?.label || currentQ.cat}
          </div>
          <h3 className="text-sm sm:text-base font-bold leading-snug">{currentQ.q}</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {currentQ.opts.map((opt, idx) => {
              const isMine = myAnswer?.choiceIndex === idx;
              const isOpp = revealed && oppAnswer?.choiceIndex === idx;
              const isCorrect = idx === currentQ.a;
              let cls = 'nx-bg border-[var(--nx-border)] hover:border-[var(--nx-accent)]';
              if (revealed) {
                if (isCorrect) cls = 'bg-emerald-500/20 border-emerald-400 text-emerald-300';
                else if (isMine || isOpp) cls = 'bg-rose-500/15 border-rose-400/70 text-rose-300';
                else cls = 'nx-bg border-[var(--nx-border)] opacity-55';
              } else if (isMine) {
                cls = 'nx-accent-soft border-[var(--nx-border-strong)]';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(myAnswer) || revealed || locking}
                  onClick={() => handleLockAnswer(idx)}
                  className={`text-left rounded-2xl border px-3.5 py-3 text-xs font-semibold transition-all flex items-center justify-between gap-2 ${cls}`}
                >
                  <span>{opt}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {revealed && isCorrect && <Check className="h-4 w-4 text-emerald-400" />}
                    {isMine && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/15 font-bold">You</span>
                    )}
                    {isOpp && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/30 font-bold">
                        {partner?.displayName?.slice(0, 8) || 'P2'}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs nx-text-muted flex items-center gap-1.5">
          {!revealed && oppAnswer && (
            <>
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              {partner?.displayName || 'Partner'} locked in!
            </>
          )}
          {!revealed && myAnswer && !oppAnswer && 'Waiting for partner to answer...'}
        </div>
        <div className="flex items-center gap-2">
          {revealed && (
            <button
              type="button"
              onClick={handleNextQuestion}
              className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold"
            >
              {qIdx + 1 >= questions.length ? 'See Results' : 'Next Question →'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const reset = { phase: 'setup' };
              setState(reset);
              saveGame('trivia', reset);
            }}
            className="px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted"
          >
            End
          </button>
        </div>
      </div>
    </div>
  );
}
