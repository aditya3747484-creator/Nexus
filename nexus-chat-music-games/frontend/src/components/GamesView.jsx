import { useEffect, useState, useCallback } from 'react';
import {
  Gamepad2,
  Grid3X3,
  Sparkles,
  HelpCircle,
  Brain,
  ArrowLeft,
  ChevronRight,
  RotateCcw,
  Send,
  Trophy,
  RefreshCw
} from 'lucide-react';
import { io } from 'socket.io-client';
import { apiFetch } from '../api/client.js';

const TTT_WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function checkWinner(board) {
  for (const [a, b, c] of TTT_WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every(Boolean)) return { winner: 'draw', line: [] };
  return null;
}

const COUPLE_CARDS = [
  { cat: 'Truth', text: 'What was your very first impression of me?' },
  { cat: 'Truth', text: 'Which small thing I do always makes you smile without fail?' },
  { cat: 'Truth', text: 'What is a memory of us that you replay in your head the most?' },
  { cat: 'Truth', text: 'When did you realise you really liked me?' },
  { cat: 'Dare', text: 'Send me a voice note or message saying 3 things you love about today.' },
  { cat: 'Dare', text: 'Pick our next date idea right now and add it to Plans!' },
  { cat: 'Dare', text: 'Change your mood on Home to match how I make you feel right now.' },
  { cat: 'Dare', text: 'Take a cute selfie or share a random photo from your camera roll in Chat.' },
  { cat: 'Deep', text: 'Where do you hope the two of us are 3 years from today?' },
  { cat: 'Deep', text: 'What makes you feel most loved and understood by me?' },
  { cat: 'Deep', text: 'What is one dream trip or adventure we absolutely have to do together?' },
  { cat: 'Deep', text: 'If we could freeze one day together and live it twice, which day would it be?' },
  { cat: 'Would You Rather', text: 'Would you rather have a cozy rainy movie night at home or a midnight drive with music?' },
  { cat: 'Would You Rather', text: 'Would you rather cook dinner together from scratch or go stargazing with takeout?' },
  { cat: 'Would You Rather', text: 'Would you rather relive our first conversation or skip ahead to our next vacation?' },
  { cat: 'Would You Rather', text: 'Would you rather share one pair of headphones on a train or sing loudly in a car?' }
];

const QUIZ_QUESTIONS = [
  'What is my ultimate comfort food?',
  'What song reminds me of us the most?',
  'Am I more of an early bird or a night owl?',
  'What is my dream travel destination?',
  'What small habit of mine is the cutest?',
  'Coffee, tea, or hot chocolate?',
  'What was my favourite moment of ours recently?',
  'If I had a free weekend with zero plans, what would I do?'
];

const MEMORY_EMOJIS = ['💜', '🌙', '☕', '🎧', '✨', '🍓', '🌸', '🔥'];

function buildShuffledDeck() {
  const doubled = [...MEMORY_EMOJIS, ...MEMORY_EMOJIS];
  for (let i = doubled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled.map((emoji, idx) => ({ id: idx, emoji, matched: false }));
}

export default function GamesView({ currentUser }) {
  const [activeGame, setActiveGame] = useState(null); // null | 'tictactoe' | 'truth_dare' | 'quiz' | 'memory'

  // Tic-Tac-Toe state
  const [ttt, setTtt] = useState({
    board: Array(9).fill(null),
    turn: 'X',
    scores: { X: 0, O: 0, draws: 0 }
  });

  // Truth or Dare state
  const [tdFilter, setTdFilter] = useState('All');
  const [tdState, setTdState] = useState({
    card: COUPLE_CARDS[0],
    drawnBy: ''
  });

  // Quiz state
  const [quizState, setQuizState] = useState({
    question: QUIZ_QUESTIONS[0],
    answers: {} // { [userId]: { name, text } }
  });
  const [myQuizAnswer, setMyQuizAnswer] = useState('');
  const [customQuestion, setCustomQuestion] = useState('');

  // Memory Match state
  const [cards, setCards] = useState(() => buildShuffledDeck());
  const [flipped, setFlipped] = useState([]);
  const [moves, setMoves] = useState(0);
  const [bestMoves, setBestMoves] = useState(() => {
    const raw = localStorage.getItem('nexus_memory_best_moves');
    return raw ? Number(raw) : null;
  });

  const loadGame = useCallback(async (gameKey) => {
    try {
      const res = await apiFetch(`/api/games/${gameKey}`);
      if (!res.state) return;
      if (gameKey === 'tictactoe' && Array.isArray(res.state.board)) {
        setTtt(res.state);
      } else if (gameKey === 'truth_dare' && res.state.card) {
        setTdState(res.state);
      } else if (gameKey === 'quiz' && res.state.question) {
        setQuizState(res.state);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadGame('tictactoe');
    loadGame('truth_dare');
    loadGame('quiz');
  }, [loadGame]);

  useEffect(() => {
    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('games:state_updated', ({ gameKey, state }) => {
      if (!state) return;
      if (gameKey === 'tictactoe' && Array.isArray(state.board)) setTtt(state);
      if (gameKey === 'truth_dare' && state.card) setTdState(state);
      if (gameKey === 'quiz' && state.question) setQuizState(state);
    });
    return () => socket.disconnect();
  }, []);

  const saveGameState = async (gameKey, nextState) => {
    try {
      await apiFetch(`/api/games/${gameKey}`, {
        method: 'PUT',
        body: JSON.stringify({ state: nextState })
      });
    } catch {
      // Ignore
    }
  };

  // Tic-Tac-Toe handlers
  const tttResult = checkWinner(ttt.board);
  const handleTttCell = (idx) => {
    if (ttt.board[idx] || tttResult) return;
    const nextBoard = [...ttt.board];
    nextBoard[idx] = ttt.turn;
    const res = checkWinner(nextBoard);
    const nextScores = { ...ttt.scores };
    if (res?.winner === 'X') nextScores.X += 1;
    else if (res?.winner === 'O') nextScores.O += 1;
    else if (res?.winner === 'draw') nextScores.draws += 1;

    const nextState = {
      board: nextBoard,
      turn: ttt.turn === 'X' ? 'O' : 'X',
      scores: nextScores
    };
    setTtt(nextState);
    saveGameState('tictactoe', nextState);
  };

  const handleTttNewRound = () => {
    const nextState = { ...ttt, board: Array(9).fill(null), turn: 'X' };
    setTtt(nextState);
    saveGameState('tictactoe', nextState);
  };

  const handleTttResetAll = () => {
    const nextState = { board: Array(9).fill(null), turn: 'X', scores: { X: 0, O: 0, draws: 0 } };
    setTtt(nextState);
    saveGameState('tictactoe', nextState);
  };

  // Truth/Dare handler
  const handleDrawCard = () => {
    const pool =
      tdFilter === 'All' ? COUPLE_CARDS : COUPLE_CARDS.filter((c) => c.cat === tdFilter);
    const filtered = pool.length > 1 ? pool.filter((c) => c.text !== tdState.card?.text) : pool;
    const picked = filtered[Math.floor(Math.random() * filtered.length)] || COUPLE_CARDS[0];
    const nextState = {
      card: picked,
      drawnBy: currentUser.displayName || currentUser.username
    };
    setTdState(nextState);
    saveGameState('truth_dare', nextState);
  };

  // Quiz handlers
  const handleNextQuizQuestion = (qText) => {
    const nextQ =
      qText ||
      QUIZ_QUESTIONS[(QUIZ_QUESTIONS.indexOf(quizState.question) + 1) % QUIZ_QUESTIONS.length];
    const nextState = { question: nextQ, answers: {} };
    setQuizState(nextState);
    setMyQuizAnswer('');
    setCustomQuestion('');
    saveGameState('quiz', nextState);
  };

  const handleSubmitQuizAnswer = (e) => {
    e.preventDefault();
    const trimmed = myQuizAnswer.trim();
    if (!trimmed) return;
    const nextState = {
      ...quizState,
      answers: {
        ...quizState.answers,
        [currentUser.id]: {
          name: currentUser.displayName || currentUser.username,
          text: trimmed
        }
      }
    };
    setQuizState(nextState);
    saveGameState('quiz', nextState);
  };

  // Memory Match handlers
  const handleFlipCard = (idx) => {
    if (flipped.length === 2 || flipped.includes(idx) || cards[idx].matched) return;
    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [first, second] = nextFlipped;
      if (cards[first].emoji === cards[second].emoji) {
        const nextCards = cards.map((c, i) =>
          i === first || i === second ? { ...c, matched: true } : c
        );
        setCards(nextCards);
        setFlipped([]);
        if (nextCards.every((c) => c.matched)) {
          if (bestMoves === null || nextMoves < bestMoves) {
            setBestMoves(nextMoves);
            localStorage.setItem('nexus_memory_best_moves', String(nextMoves));
          }
        }
      } else {
        setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  const handleResetMemory = () => {
    setCards(buildShuffledDeck());
    setFlipped([]);
    setMoves(0);
  };

  const gameCards = [
    {
      id: 'tictactoe',
      title: 'Tic-Tac-Toe',
      desc: 'Live synced 2-player board with score tracking',
      icon: Grid3X3
    },
    {
      id: 'truth_dare',
      title: 'Truth, Dare & Deep',
      desc: 'Draw synced couple cards, dares & would-you-rather',
      icon: Sparkles
    },
    {
      id: 'quiz',
      title: 'How Well Do You Know Me?',
      desc: 'Answer together privately, then reveal side-by-side',
      icon: HelpCircle
    },
    {
      id: 'memory',
      title: 'Memory Match',
      desc: 'Flip emoji pairs & beat your best move count',
      icon: Brain
    }
  ];

  const activeMeta = gameCards.find((g) => g.id === activeGame);
  const answerEntries = Object.entries(quizState.answers || {});
  const bothAnswered = answerEntries.length >= 2;
  const iAnswered = Boolean(quizState.answers?.[currentUser.id]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {!activeGame ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-6 w-6 nx-accent-text" />
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Couple Games</h1>
              </div>
              <p className="text-xs sm:text-sm nx-text-muted">
                Play live together across your phones or pass-and-play side by side ♡
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              {gameCards.map((g) => {
                const Icon = g.icon;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setActiveGame(g.id)}
                    className="group text-left rounded-3xl border nx-card-interactive p-5 sm:p-6 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between gap-5 min-h-[168px]"
                  >
                    <div className="h-14 w-14 rounded-2xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Icon className="h-7 w-7" />
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{g.title}</h2>
                        <p className="text-xs nx-text-muted leading-relaxed">{g.desc}</p>
                      </div>
                      <span className="h-8 w-8 rounded-full nx-accent-pill flex items-center justify-center shrink-0">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b nx-surface px-4 py-3">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveGame(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs nx-text-muted hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-xl mx-auto">
              {/* 1. Tic-Tac-Toe */}
              {activeGame === 'tictactoe' && (
                <div className="rounded-3xl border nx-card p-6 space-y-5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Player X</div>
                      <div className="text-lg font-bold nx-accent-text">{ttt.scores?.X || 0}</div>
                    </div>
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Draws</div>
                      <div className="text-lg font-bold">{ttt.scores?.draws || 0}</div>
                    </div>
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Player O</div>
                      <div className="text-lg font-bold text-rose-500">{ttt.scores?.O || 0}</div>
                    </div>
                  </div>

                  <div className="text-center text-sm font-semibold">
                    {tttResult
                      ? tttResult.winner === 'draw'
                        ? "It's a Draw!"
                        : `Player ${tttResult.winner} Wins! 🎉`
                      : `Turn: Player ${ttt.turn}`}
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto">
                    {ttt.board.map((cell, idx) => {
                      const isWinCell = tttResult?.line?.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleTttCell(idx)}
                          className={`aspect-square rounded-2xl border text-3xl font-bold flex items-center justify-center transition-all ${
                            isWinCell
                              ? 'nx-accent-bg border-transparent scale-105'
                              : 'nx-subtle hover:border-[var(--nx-border-strong)]'
                          } ${cell === 'O' && !isWinCell ? 'text-rose-500' : ''}`}
                        >
                          {cell}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleTttNewRound}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-medium"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      New Round
                    </button>
                    <button
                      type="button"
                      onClick={handleTttResetAll}
                      className="px-4 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted"
                    >
                      Reset Scores
                    </button>
                  </div>
                </div>
              )}

              {/* 2. Truth, Dare & Deep */}
              {activeGame === 'truth_dare' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2 justify-center">
                    {['All', 'Truth', 'Dare', 'Deep', 'Would You Rather'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTdFilter(cat)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium border ${
                          tdFilter === cat ? 'nx-accent-bg border-transparent' : 'nx-card nx-text-muted'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-3xl border nx-card p-7 text-center space-y-4 min-h-[220px] flex flex-col justify-center">
                    <span className="self-center px-3 py-1 rounded-full nx-accent-pill text-xs font-semibold uppercase tracking-wider">
                      {tdState.card?.cat}
                    </span>
                    <p className="text-lg sm:text-xl font-semibold leading-snug">
                      {tdState.card?.text}
                    </p>
                    {tdState.drawnBy && (
                      <p className="text-xs nx-text-muted">Drawn by {tdState.drawnBy}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDrawCard}
                    className="w-full py-3 rounded-2xl nx-accent-bg text-sm font-semibold flex items-center justify-center gap-2 shadow-md"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Draw Next Card (Synced)
                  </button>
                </div>
              )}

              {/* 3. How Well Do You Know Me? */}
              {activeGame === 'quiz' && (
                <div className="rounded-3xl border nx-card p-6 space-y-5">
                  <div className="space-y-2 text-center">
                    <span className="inline-block px-3 py-1 rounded-full nx-accent-pill text-[11px] font-semibold uppercase">
                      Live 2-Player Question
                    </span>
                    <h2 className="text-lg font-bold">{quizState.question}</h2>
                  </div>

                  {!iAnswered ? (
                    <form onSubmit={handleSubmitQuizAnswer} className="space-y-3">
                      <input
                        type="text"
                        required
                        placeholder="Type your answer privately..."
                        value={myQuizAnswer}
                        onChange={(e) => setMyQuizAnswer(e.target.value)}
                        className="w-full rounded-2xl border nx-subtle px-4 py-2.5 text-sm outline-none"
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-2xl nx-accent-bg text-sm font-medium flex items-center justify-center gap-2"
                      >
                        <Send className="h-4 w-4" />
                        Lock In Answer
                      </button>
                    </form>
                  ) : !bothAnswered ? (
                    <div className="rounded-2xl nx-subtle p-4 text-center text-xs nx-text-muted">
                      Your answer is locked in! Waiting for your partner to answer on their device...
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold nx-accent-text text-center">
                        Both Answered!
                      </div>
                      {answerEntries.map(([uid, ans]) => (
                        <div key={uid} className="rounded-2xl nx-subtle p-3.5">
                          <div className="text-xs font-semibold">{ans.name}</div>
                          <div className="text-sm mt-0.5">{ans.text}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-[var(--nx-border)] space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Or ask your own custom question..."
                        value={customQuestion}
                        onChange={(e) => setCustomQuestion(e.target.value)}
                        className="flex-1 rounded-xl border nx-subtle px-3 py-2 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => customQuestion.trim() && handleNextQuizQuestion(customQuestion.trim())}
                        className="px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium"
                      >
                        Ask
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleNextQuizQuestion()}
                      className="w-full py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted hover:text-[var(--nx-text)]"
                    >
                      Next Random Question
                    </button>
                  </div>
                </div>
              )}

              {/* 4. Memory Match */}
              {activeGame === 'memory' && (
                <div className="rounded-3xl border nx-card p-5 space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span>
                      Moves: <strong>{moves}</strong>
                    </span>
                    {bestMoves !== null && (
                      <span className="inline-flex items-center gap-1 nx-accent-text font-medium">
                        <Trophy className="h-3.5 w-3.5" />
                        Best: {bestMoves}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleResetMemory}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--nx-border)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restart
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2.5">
                    {cards.map((card, idx) => {
                      const shown = card.matched || flipped.includes(idx);
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => handleFlipCard(idx)}
                          className={`aspect-square rounded-2xl border text-2xl flex items-center justify-center transition-all ${
                            card.matched
                              ? 'nx-accent-pill border-[var(--nx-accent)]'
                              : shown
                              ? 'nx-card border-[var(--nx-border-strong)]'
                              : 'nx-subtle hover:border-[var(--nx-border-strong)]'
                          }`}
                        >
                          {shown ? card.emoji : '♡'}
                        </button>
                      );
                    })}
                  </div>

                  {cards.every((c) => c.matched) && (
                    <div className="rounded-2xl nx-accent-pill p-3 text-center text-xs font-semibold">
                      All pairs matched in {moves} moves! 🎉
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
