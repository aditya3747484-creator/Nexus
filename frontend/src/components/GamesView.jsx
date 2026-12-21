import { useEffect, useState, useCallback } from 'react';
import {
  Gamepad2,
  Grid3X3,
  CircleDot,
  Swords,
  Type,
  ArrowLeft,
  ChevronRight,
  RotateCcw,
  Heart,
  Send,
  Crown,
  ArrowUpDown,
  Volume2,
  VolumeX,
  Flag,
  Search,
  Star,
  Layers,
  Disc3,
  Crosshair,
  Check
} from 'lucide-react';
import InGameChatBar from './games/InGameChatBar.jsx';
import MemoryMatchGame, { createMemoryState } from './games/MemoryMatchGame.jsx';
import ReversiGame, { createInitialReversiState } from './games/ReversiGame.jsx';
import GomokuGame, { createInitialGomokuState } from './games/GomokuGame.jsx';
import { io } from 'socket.io-client';
import { getApiBase } from '../utils/serverConfig.js';
import { apiFetch } from '../api/client.js';
import ChessPiece from './ChessPiece.jsx';
import { playChessSound } from '../utils/chessSound.js';
import {
  PIECE_SYMBOLS,
  createInitialChessState,
  getLegalMoves,
  applyChessMove,
  findKing,
  getMaterialAdvantage
} from '../utils/chess.js';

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

function checkTttWinner(board) {
  for (const [a, b, c] of TTT_WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every(Boolean)) return { winner: 'draw', line: [] };
  return null;
}

const C4_ROWS = 6;
const C4_COLS = 7;

function createEmptyC4() {
  return Array.from({ length: C4_ROWS }, () => Array(C4_COLS).fill(null));
}

function checkC4Winner(grid) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      const p = grid[r][c];
      if (!p) continue;
      for (const [dr, dc] of dirs) {
        const line = [[r, c]];
        for (let k = 1; k < 4; k += 1) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr >= 0 && nr < C4_ROWS && nc >= 0 && nc < C4_COLS && grid[nr][nc] === p) {
            line.push([nr, nc]);
          }
        }
        if (line.length === 4) return { winner: p, line };
      }
    }
  }
  if (grid[0].every(Boolean)) return { winner: 'draw', line: [] };
  return null;
}

const RPS_CHOICES = [
  { id: 'rock', emoji: '🪨', label: 'Rock' },
  { id: 'paper', emoji: '📄', label: 'Paper' },
  { id: 'scissors', emoji: '✂️', label: 'Scissors' }
];

function getRpsWinner(a, b) {
  if (a === b) return 'draw';
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'paper' && b === 'rock') ||
    (a === 'scissors' && b === 'paper')
  ) {
    return 'p1';
  }
  return 'p2';
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export default function GamesView({ currentUser }) {
  const [activeGame, setActiveGame] = useState(null); // null | 'tictactoe' | 'connect4' | 'hangman' | 'rps'

  // 0. Chess
  const [chess, setChess] = useState(() => createInitialChessState());
  const [chessSelected, setChessSelected] = useState(null); // [r, c]
  const [chessFlipped, setChessFlipped] = useState(false);
  const [pendingPromo, setPendingPromo] = useState(null); // { fromR, fromC, toR, toC }
  const [chessSound, setChessSound] = useState(true);

  // 1. Tic-Tac-Toe
  const [ttt, setTtt] = useState({
    board: Array(9).fill(null),
    turn: 'X',
    scores: { X: 0, O: 0, draws: 0 }
  });

  // 2. Connect 4
  const [c4, setC4] = useState({
    grid: createEmptyC4(),
    turn: 'R', // 'R' (Red/Accent) | 'Y' (Yellow/Gold)
    scores: { R: 0, Y: 0, draws: 0 }
  });

  // 3. Rock Paper Scissors
  const [rps, setRps] = useState({
    picks: {}, // { [userId]: { name, choice } }
    scores: {} // { [userId]: number }
  });

  // 4. Secret Word Hangman
  const [hangman, setHangman] = useState({
    setterId: null,
    setterName: '',
    word: '',
    hint: '',
    guessed: []
  });
  const [secretWordInput, setSecretWordInput] = useState('');
  const [secretHintInput, setSecretHintInput] = useState('');

  // 5. NexPlay Hub & Phase 1 games
  const [gamesSocket, setGamesSocket] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nexplay_favorites') || '[]'); } catch { return []; }
  });
  const [recentGames, setRecentGames] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nexplay_recent') || '[]'); } catch { return []; }
  });
  const [inviteSentFor, setInviteSentFor] = useState(null);
  const [memoryState, setMemoryState] = useState(() => createMemoryState('easy'));
  const [reversiState, setReversiState] = useState(() => createInitialReversiState());
  const [gomokuState, setGomokuState] = useState(() => createInitialGomokuState());

  const openGame = (gameId) => {
    setActiveGame(gameId);
    setRecentGames((prev) => {
      const next = [gameId, ...prev.filter((id) => id !== gameId)].slice(0, 4);
      try { localStorage.setItem('nexplay_recent', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleFavorite = (e, gameId) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(gameId) ? prev.filter((id) => id !== gameId) : [...prev, gameId];
      try { localStorage.setItem('nexplay_favorites', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const sendGameInvite = async (gameTitle) => {
    try {
      await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ body: `Want to play ${gameTitle} on NexPlay? 🎮` })
      });
      setInviteSentFor(gameTitle);
      setTimeout(() => setInviteSentFor((cur) => (cur === gameTitle ? null : cur)), 2500);
    } catch {
      // Ignore
    }
  };

  const loadGame = useCallback(async (gameKey) => {
    try {
      const res = await apiFetch(`/api/games/${gameKey}`);
      if (!res.state) return;
      if (gameKey === 'chess' && Array.isArray(res.state.board)) {
        setChess(res.state);
        setChessSelected(null);
      } else if (gameKey === 'tictactoe' && Array.isArray(res.state.board)) setTtt(res.state);
      else if (gameKey === 'connect4' && Array.isArray(res.state.grid)) setC4(res.state);
      else if (gameKey === 'rps' && res.state.picks) setRps(res.state);
      else if (gameKey === 'hangman' && typeof res.state.word === 'string') setHangman(res.state);
      else if (gameKey === 'memory' && Array.isArray(res.state.deck)) setMemoryState(res.state);
      else if (gameKey === 'reversi' && Array.isArray(res.state.board)) setReversiState(res.state);
      else if (gameKey === 'gomoku' && Array.isArray(res.state.board)) setGomokuState(res.state);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadGame('chess');
    loadGame('tictactoe');
    loadGame('connect4');
    loadGame('rps');
    loadGame('hangman');
    loadGame('memory');
    loadGame('reversi');
    loadGame('gomoku');
  }, [loadGame]);

  useEffect(() => {
    const socket = io(getApiBase() || '/', { withCredentials: true, transports: ['websocket', 'polling'] });
    setGamesSocket(socket);
    socket.on('games:state_updated', ({ gameKey, state }) => {
      if (!state) return;
      if (gameKey === 'chess' && Array.isArray(state.board)) {
        setChess(state);
        setChessSelected(null);
        if (state.lastSound && chessSound) playChessSound(state.lastSound);
      }
      if (gameKey === 'tictactoe' && Array.isArray(state.board)) setTtt(state);
      if (gameKey === 'connect4' && Array.isArray(state.grid)) setC4(state);
      if (gameKey === 'rps' && state.picks) setRps(state);
      if (gameKey === 'hangman' && typeof state.word === 'string') setHangman(state);
      if (gameKey === 'memory' && Array.isArray(state.deck)) setMemoryState(state);
      if (gameKey === 'reversi' && Array.isArray(state.board)) setReversiState(state);
      if (gameKey === 'gomoku' && Array.isArray(state.board)) setGomokuState(state);
    });
    return () => {
      setGamesSocket(null);
      socket.disconnect();
    };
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

  // Chess Handlers
  const chessLegalMoves = chessSelected
    ? getLegalMoves(chess, chessSelected[0], chessSelected[1])
    : [];
  const chessCheckKing =
    chess.status === 'check' || chess.status === 'checkmate'
      ? findKing(chess.board, chess.turn)
      : null;

  const handleChessSquareClick = (r, c) => {
    if (chess.status === 'checkmate' || chess.status === 'stalemate' || pendingPromo) return;
    const clickedPiece = chess.board[r]?.[c];

    if (chessSelected) {
      const [sr, sc] = chessSelected;
      if (sr === r && sc === c) {
        setChessSelected(null);
        return;
      }
      const isLegal = chessLegalMoves.some(([mr, mc]) => mr === r && mc === c);
      if (isLegal) {
        const movingPiece = chess.board[sr][sc];
        if (movingPiece?.type === 'p' && (r === 0 || r === 7)) {
          setPendingPromo({ fromR: sr, fromC: sc, toR: r, toC: c });
          return;
        }
        const nextState = applyChessMove(chess, sr, sc, r, c);
        setChess(nextState);
        setChessSelected(null);
        if (chessSound && nextState.lastSound) playChessSound(nextState.lastSound);
        saveGameState('chess', nextState);
        return;
      }
    }

    if (clickedPiece && clickedPiece.color === chess.turn) {
      setChessSelected([r, c]);
    } else {
      setChessSelected(null);
    }
  };

  const handleChessPromote = (promoType) => {
    if (!pendingPromo) return;
    const { fromR, fromC, toR, toC } = pendingPromo;
    const nextState = applyChessMove(chess, fromR, fromC, toR, toC, promoType);
    setChess(nextState);
    setChessSelected(null);
    setPendingPromo(null);
    if (chessSound && nextState.lastSound) playChessSound(nextState.lastSound);
    saveGameState('chess', nextState);
  };

  const handleChessNewGame = () => {
    const nextState = createInitialChessState(chess.scores || { w: 0, b: 0, draws: 0 });
    setChess(nextState);
    setChessSelected(null);
    setPendingPromo(null);
    saveGameState('chess', nextState);
  };

  const handleChessResign = () => {
    if (chess.status === 'checkmate' || chess.status === 'stalemate' || chess.status === 'resigned') return;
    const winner = chess.turn === 'w' ? 'b' : 'w';
    const nextScores = { ...(chess.scores || { w: 0, b: 0, draws: 0 }) };
    nextScores[winner] = (nextScores[winner] || 0) + 1;
    const nextState = {
      ...chess,
      status: 'resigned',
      winner,
      scores: nextScores,
      lastSound: 'end'
    };
    setChess(nextState);
    setChessSelected(null);
    if (chessSound) playChessSound('end');
    saveGameState('chess', nextState);
  };

  // Tic-Tac-Toe Handlers
  const tttResult = checkTttWinner(ttt.board);
  const handleTttCell = (idx) => {
    if (ttt.board[idx] || tttResult) return;
    const nextBoard = [...ttt.board];
    nextBoard[idx] = ttt.turn;
    const res = checkTttWinner(nextBoard);
    const nextScores = { ...ttt.scores };
    if (res?.winner === 'X') nextScores.X += 1;
    else if (res?.winner === 'O') nextScores.O += 1;
    else if (res?.winner === 'draw') nextScores.draws += 1;

    const nextState = { board: nextBoard, turn: ttt.turn === 'X' ? 'O' : 'X', scores: nextScores };
    setTtt(nextState);
    saveGameState('tictactoe', nextState);
  };

  // Connect 4 Handlers
  const c4Result = checkC4Winner(c4.grid);
  const handleC4Drop = (col) => {
    if (c4Result) return;
    let targetRow = -1;
    for (let r = C4_ROWS - 1; r >= 0; r -= 1) {
      if (!c4.grid[r][col]) {
        targetRow = r;
        break;
      }
    }
    if (targetRow === -1) return;

    const nextGrid = c4.grid.map((row) => [...row]);
    nextGrid[targetRow][col] = c4.turn;
    const res = checkC4Winner(nextGrid);
    const nextScores = { ...c4.scores };
    if (res?.winner === 'R') nextScores.R += 1;
    else if (res?.winner === 'Y') nextScores.Y += 1;
    else if (res?.winner === 'draw') nextScores.draws += 1;

    const nextState = { grid: nextGrid, turn: c4.turn === 'R' ? 'Y' : 'R', scores: nextScores };
    setC4(nextState);
    saveGameState('connect4', nextState);
  };

  // Rock Paper Scissors Handlers
  const rpsEntries = Object.entries(rps.picks || {});
  const myRpsPick = rps.picks?.[currentUser.id];
  const rpsBothPicked = rpsEntries.length >= 2;
  let rpsOutcomeText = '';
  if (rpsBothPicked) {
    const [[uid1, p1], [uid2, p2]] = rpsEntries;
    const w = getRpsWinner(p1.choice, p2.choice);
    rpsOutcomeText =
      w === 'draw' ? "It's a Tie!" : w === 'p1' ? `${p1.name} Wins! 🎉` : `${p2.name} Wins! 🎉`;
  }

  const handleRpsPick = (choiceId) => {
    if (myRpsPick) return;
    const nextPicks = {
      ...(rps.picks || {}),
      [currentUser.id]: {
        name: currentUser.displayName || currentUser.username,
        choice: choiceId
      }
    };
    const nextScores = { ...(rps.scores || {}) };
    const entries = Object.entries(nextPicks);
    if (entries.length === 2) {
      const [[u1, p1], [u2, p2]] = entries;
      const w = getRpsWinner(p1.choice, p2.choice);
      if (w === 'p1') nextScores[u1] = (nextScores[u1] || 0) + 1;
      if (w === 'p2') nextScores[u2] = (nextScores[u2] || 0) + 1;
    }
    const nextState = { picks: nextPicks, scores: nextScores };
    setRps(nextState);
    saveGameState('rps', nextState);
  };

  const handleRpsNextRound = () => {
    const nextState = { picks: {}, scores: rps.scores || {} };
    setRps(nextState);
    saveGameState('rps', nextState);
  };

  // Hangman Handlers
  const cleanWord = (hangman.word || '').toUpperCase();
  const wrongGuesses = (hangman.guessed || []).filter((ch) => !cleanWord.includes(ch));
  const livesLeft = Math.max(0, 6 - wrongGuesses.length);
  const wordLetters = cleanWord.split('').filter((c) => /[A-Z]/.test(c));
  const hangmanWon =
    cleanWord.length > 0 && wordLetters.every((c) => (hangman.guessed || []).includes(c));
  const hangmanLost = cleanWord.length > 0 && livesLeft === 0;
  const isHangmanSetter = hangman.setterId === currentUser.id;

  const handleStartHangman = (e) => {
    e.preventDefault();
    const cleaned = secretWordInput
      .toUpperCase()
      .replace(/[^A-Z ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length < 2) return;
    const nextState = {
      setterId: currentUser.id,
      setterName: currentUser.displayName || currentUser.username,
      word: cleaned,
      hint: secretHintInput.trim().slice(0, 80),
      guessed: []
    };
    setHangman(nextState);
    setSecretWordInput('');
    setSecretHintInput('');
    saveGameState('hangman', nextState);
  };

  const handleGuessLetter = (letter) => {
    if (!cleanWord || hangmanWon || hangmanLost || isHangmanSetter) return;
    if ((hangman.guessed || []).includes(letter)) return;
    const nextState = {
      ...hangman,
      guessed: [...(hangman.guessed || []), letter]
    };
    setHangman(nextState);
    saveGameState('hangman', nextState);
  };

  const handleResetHangman = () => {
    const nextState = { setterId: null, setterName: '', word: '', hint: '', guessed: [] };
    setHangman(nextState);
    saveGameState('hangman', nextState);
  };

  const gameCards = [
    {
      id: 'chess',
      title: 'Chess',
      desc: 'Full 2-player Chess with check, castling & promotion synced live',
      category: 'Strategy',
      tags: ['Duo Live'],
      icon: Crown
    },
    {
      id: 'reversi',
      title: 'Reversi / Othello',
      desc: 'Classic 8×8 disc-flipping strategy with smart AI, undo & live duo sync',
      category: 'Strategy',
      tags: ['Duo Live', 'vs AI'],
      icon: Disc3
    },
    {
      id: 'gomoku',
      title: 'Gomoku (5-in-a-Row)',
      desc: 'Crisp 13×13 board — outthink your partner or AI to connect five stones',
      category: 'Strategy',
      tags: ['Duo Live', 'vs AI'],
      icon: Crosshair
    },
    {
      id: 'memory',
      title: 'Memory Match',
      desc: 'Race to find matching pairs live together or beat your offline solo best',
      category: 'Puzzle',
      tags: ['Duo Live', 'Offline'],
      icon: Layers
    },
    {
      id: 'connect4',
      title: 'Connect 4',
      desc: 'Drop discs live & race for 4-in-a-row',
      category: 'Strategy',
      tags: ['Duo Live'],
      icon: CircleDot
    },
    {
      id: 'tictactoe',
      title: 'Tic-Tac-Toe',
      desc: 'Classic 3×3 live synced board with score counter',
      category: 'Classic',
      tags: ['Duo Live'],
      icon: Grid3X3
    },
    {
      id: 'hangman',
      title: 'Secret Word Hangman',
      desc: 'Set a secret word or inside joke for your partner to guess',
      category: 'Puzzle',
      tags: ['Duo Live'],
      icon: Type
    },
    {
      id: 'rps',
      title: 'Rock Paper Scissors',
      desc: 'Secret simultaneous picks revealed live when both lock in',
      category: 'Classic',
      tags: ['Duo Live'],
      icon: Swords
    }
  ];

  const categories = ['All', 'Favorites', 'Strategy', 'Puzzle', 'Classic'];
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredGames = gameCards.filter((g) => {
    if (categoryFilter === 'Favorites' && !favorites.includes(g.id)) return false;
    if (categoryFilter !== 'All' && categoryFilter !== 'Favorites' && g.category !== categoryFilter) {
      return false;
    }
    if (
      normalizedQuery &&
      !g.title.toLowerCase().includes(normalizedQuery) &&
      !g.desc.toLowerCase().includes(normalizedQuery) &&
      !g.category.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  const recentCards = recentGames
    .map((id) => gameCards.find((g) => g.id === id))
    .filter(Boolean)
    .slice(0, 3);

  const activeMeta = gameCards.find((g) => g.id === activeGame);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {!activeGame ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 px-1">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center">
                    <Gamepad2 className="h-5 w-5" />
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">NexPlay</h1>
                </div>
                <p className="text-xs sm:text-sm nx-text-muted">
                  Lightweight strategy, puzzle & duo games synced live inside Nexus
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 nx-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search games..."
                  className="w-full rounded-xl border border-white/10 bg-black/25 pl-9 pr-3 py-2 text-xs outline-none focus:border-white/25 transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    categoryFilter === cat
                      ? 'nx-accent-bg border-transparent'
                      : 'border-white/10 bg-white/[0.04] nx-text-muted hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {recentCards.length > 0 && categoryFilter === 'All' && !normalizedQuery && (
              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted px-1">
                  Continue Playing
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {recentCards.map((g) => {
                    const Icon = g.icon;
                    return (
                      <button
                        key={`recent-${g.id}`}
                        type="button"
                        onClick={() => openGame(g.id)}
                        className="text-left rounded-2xl border border-white/10 nx-card-interactive px-4 py-3 flex items-center gap-3 transition-all"
                      >
                        <div className="h-9 w-9 rounded-xl nx-accent-pill flex items-center justify-center shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{g.title}</div>
                          <div className="text-[10px] nx-text-muted">{g.category}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredGames.length === 0 ? (
              <div className="rounded-3xl border border-white/10 nx-subtle p-10 text-center space-y-1">
                <div className="text-sm font-semibold">No matching games</div>
                <div className="text-xs nx-text-muted">Try another search term or switch categories.</div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredGames.map((g) => {
                  const Icon = g.icon;
                  const isFav = favorites.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => openGame(g.id)}
                      className="group text-left rounded-3xl border border-white/[0.08] nx-card-interactive p-5 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between gap-4 min-h-[156px]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="h-12 w-12 rounded-2xl nx-accent-pill border border-white/10 flex items-center justify-center group-hover:scale-105 transition-transform">
                          <Icon className="h-6 w-6" />
                        </div>
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => toggleFavorite(e, g.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') toggleFavorite(e, g.id);
                          }}
                          className={`p-2 rounded-xl border transition-colors ${
                            isFav
                              ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                              : 'border-white/10 bg-white/[0.03] nx-text-muted hover:text-white'
                          }`}
                          aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                        >
                          <Star className={`h-4 w-4 ${isFav ? 'fill-amber-300' : ''}`} />
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="text-base font-semibold">{g.title}</h2>
                            {g.tags.map((t) => (
                              <span
                                key={t}
                                className="px-2 py-0.5 rounded-full text-[10px] font-medium border border-white/10 bg-white/[0.05] nx-text-muted"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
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
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b border-white/10 nx-surface px-4 py-3">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveGame(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <button
                type="button"
                onClick={() => sendGameInvite(activeMeta?.title || 'a game')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/10 text-xs font-medium transition-colors"
              >
                {inviteSentFor === activeMeta?.title ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Invited</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>Invite</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-xl mx-auto">
              {/* 0. Chess */}
              {activeGame === 'chess' && (() => {
                const mat = getMaterialAdvantage(chess.captured);
                const isOver = ['checkmate', 'stalemate', 'resigned'].includes(chess.status);
                const files = chessFlipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
                const ranks = chessFlipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
                const topColor = chessFlipped ? 'w' : 'b';
                const bottomColor = chessFlipped ? 'b' : 'w';

                const renderCapturedBar = (side) => {
                  const list = chess.captured?.[side] || [];
                  const enemy = side === 'w' ? 'b' : 'w';
                  const lead = mat.leader === side ? mat.diff : 0;
                  return (
                    <div className="flex items-center justify-between px-2 py-1.5 rounded-xl nx-subtle min-h-[32px]">
                      <div className="flex items-center gap-1 text-xs font-semibold">
                        <span className={`h-2.5 w-2.5 rounded-full border ${side === 'w' ? 'bg-white border-zinc-400' : 'bg-zinc-900 border-zinc-600'}`} />
                        <span>{side === 'w' ? 'White' : 'Black'}</span>
                        {chess.turn === side && !isOver && (
                          <span className="px-1.5 py-0.5 rounded-full nx-accent-pill text-[10px]">Turn</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="flex items-center -space-x-1">
                          {list.map((t, i) => (
                            <ChessPiece key={i} type={t} color={enemy} className="w-4 h-4" />
                          ))}
                        </div>
                        {lead > 0 && (
                          <span className="text-[11px] font-bold nx-accent-text ml-1">+{lead}</span>
                        )}
                      </div>
                    </div>
                  );
                };

                const movePairs = [];
                const hist = chess.history || [];
                for (let i = 0; i < hist.length; i += 2) {
                  movePairs.push({ num: i / 2 + 1, w: hist[i], b: hist[i + 1] || '' });
                }

                return (
                  <div className="rounded-3xl border nx-card p-4 sm:p-6 space-y-3.5">
                    {/* Match Scoreboard */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl nx-subtle p-2">
                        <div className="text-[10px] nx-text-muted">White Wins</div>
                        <div className="text-base font-bold">{chess.scores?.w || 0}</div>
                      </div>
                      <div className="rounded-2xl nx-subtle p-2">
                        <div className="text-[10px] nx-text-muted">Draws</div>
                        <div className="text-base font-bold">{chess.scores?.draws || 0}</div>
                      </div>
                      <div className="rounded-2xl nx-subtle p-2">
                        <div className="text-[10px] nx-text-muted">Black Wins</div>
                        <div className="text-base font-bold">{chess.scores?.b || 0}</div>
                      </div>
                    </div>

                    {/* Status & Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold">
                        {chess.status === 'checkmate'
                          ? `Checkmate! ${chess.winner === 'w' ? 'White' : 'Black'} Wins! 🎉`
                          : chess.status === 'resigned'
                          ? `${chess.winner === 'w' ? 'White' : 'Black'} Wins by Resignation`
                          : chess.status === 'stalemate'
                          ? 'Stalemate — Draw!'
                          : chess.status === 'check'
                          ? `${chess.turn === 'w' ? 'White' : 'Black'} is in Check!`
                          : `${chess.turn === 'w' ? 'White' : 'Black'} to move`}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setChessSound((s) => !s)}
                          title={chessSound ? 'Mute sounds' : 'Enable sounds'}
                          className="p-1.5 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
                        >
                          {chessSound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setChessFlipped((f) => !f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-medium"
                        >
                          <ArrowUpDown className="h-3.5 w-3.5" />
                          Flip
                        </button>
                        {!isOver && hist.length > 0 && (
                          <button
                            type="button"
                            onClick={handleChessResign}
                            title="Resign game"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/30 text-rose-500 text-xs font-medium"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleChessNewGame}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-medium"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          New
                        </button>
                      </div>
                    </div>

                    {renderCapturedBar(topColor)}

                    {/* 8x8 Chess Board with Coordinates */}
                    <div className="relative max-w-md mx-auto aspect-square rounded-2xl overflow-hidden border-2 border-[var(--nx-border)] shadow-lg">
                      <div className="grid grid-cols-8 grid-rows-8 h-full w-full">
                        {Array.from({ length: 8 }).map((_, dispR) =>
                          Array.from({ length: 8 }).map((__, dispC) => {
                            const r = chessFlipped ? 7 - dispR : dispR;
                            const c = chessFlipped ? 7 - dispC : dispC;
                            const isDarkSq = (r + c) % 2 === 1;
                            const piece = chess.board[r]?.[c];
                            const isSelected = chessSelected?.[0] === r && chessSelected?.[1] === c;
                            const isLegal = chessLegalMoves.some(([mr, mc]) => mr === r && mc === c);
                            const isLast =
                              (chess.lastMove?.from?.[0] === r && chess.lastMove?.from?.[1] === c) ||
                              (chess.lastMove?.to?.[0] === r && chess.lastMove?.to?.[1] === c);
                            const isCheckSq = chessCheckKing?.[0] === r && chessCheckKing?.[1] === c;

                            let sqBg = isDarkSq ? 'bg-[#769656]' : 'bg-[#eeeed2]';
                            if (isLast) sqBg = isDarkSq ? 'bg-[#baca2b]' : 'bg-[#f6f669]';
                            if (isSelected) sqBg = 'bg-sky-400';
                            if (isCheckSq) sqBg = 'bg-rose-500';

                            const coordColor = isDarkSq ? 'text-[#eeeed2]/80' : 'text-[#769656]/85';

                            return (
                              <button
                                key={`${r}-${c}`}
                                type="button"
                                onClick={() => handleChessSquareClick(r, c)}
                                className={`relative flex items-center justify-center select-none transition-colors ${sqBg}`}
                                aria-label={`${files[dispC]}${ranks[dispR]}`}
                              >
                                {dispC === 0 && (
                                  <span className={`absolute top-0.5 left-1 text-[9px] font-bold leading-none ${coordColor}`}>
                                    {ranks[dispR]}
                                  </span>
                                )}
                                {dispR === 7 && (
                                  <span className={`absolute bottom-0.5 right-1 text-[9px] font-bold leading-none ${coordColor}`}>
                                    {files[dispC]}
                                  </span>
                                )}
                                {piece && <ChessPiece type={piece.type} color={piece.color} />}
                                {isLegal && !piece && (
                                  <span className="h-3 w-3 rounded-full bg-black/25 pointer-events-none" />
                                )}
                                {isLegal && piece && (
                                  <span className="absolute inset-1 rounded-full border-[3px] border-black/30 pointer-events-none" />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>

                      {/* Pawn Promotion Picker */}
                      {pendingPromo && (
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
                          <div className="rounded-2xl nx-card border p-4 space-y-3 text-center">
                            <div className="text-xs font-semibold">Promote Pawn to</div>
                            <div className="flex gap-2">
                              {['q', 'r', 'b', 'n'].map((type) => (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => handleChessPromote(type)}
                                  className="h-12 w-12 rounded-xl nx-subtle border flex items-center justify-center hover:border-[var(--nx-accent)]"
                                >
                                  <ChessPiece type={type} color={chess.turn} className="w-9 h-9" />
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {renderCapturedBar(bottomColor)}

                    {/* Move History */}
                    {movePairs.length > 0 && (
                      <div className="rounded-2xl nx-subtle p-2.5 max-h-24 overflow-y-auto flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {movePairs.map((m) => (
                          <span key={m.num} className="tabular-nums">
                            <span className="nx-text-muted">{m.num}.</span>{' '}
                            <span className="font-medium">{m.w}</span>{' '}
                            {m.b && <span className="font-medium">{m.b}</span>}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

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
                      onClick={() => {
                        const next = { ...ttt, board: Array(9).fill(null), turn: 'X' };
                        setTtt(next);
                        saveGameState('tictactoe', next);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-medium"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      New Round
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = { board: Array(9).fill(null), turn: 'X', scores: { X: 0, O: 0, draws: 0 } };
                        setTtt(next);
                        saveGameState('tictactoe', next);
                      }}
                      className="px-4 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted"
                    >
                      Reset Scores
                    </button>
                  </div>
                </div>
              )}

              {/* 2. Connect 4 */}
              {activeGame === 'connect4' && (
                <div className="rounded-3xl border nx-card p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Red 🔴</div>
                      <div className="text-lg font-bold text-rose-500">{c4.scores?.R || 0}</div>
                    </div>
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Draws</div>
                      <div className="text-lg font-bold">{c4.scores?.draws || 0}</div>
                    </div>
                    <div className="rounded-2xl nx-subtle p-2.5">
                      <div className="text-[11px] nx-text-muted">Gold 🟡</div>
                      <div className="text-lg font-bold text-amber-400">{c4.scores?.Y || 0}</div>
                    </div>
                  </div>

                  <div className="text-center text-sm font-semibold">
                    {c4Result
                      ? c4Result.winner === 'draw'
                        ? "It's a Draw!"
                        : `${c4Result.winner === 'R' ? 'Red 🔴' : 'Gold 🟡'} Wins! 🎉`
                      : `Tap a column · ${c4.turn === 'R' ? 'Red 🔴' : 'Gold 🟡'}'s Turn`}
                  </div>

                  <div className="rounded-2xl nx-subtle p-2.5 sm:p-3 border border-[var(--nx-border)]">
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                      {c4.grid.map((row, rIdx) =>
                        row.map((cell, cIdx) => {
                          const isWin = c4Result?.line?.some(([wr, wc]) => wr === rIdx && wc === cIdx);
                          return (
                            <button
                              key={`${rIdx}-${cIdx}`}
                              type="button"
                              onClick={() => handleC4Drop(cIdx)}
                              className={`aspect-square rounded-full border transition-all flex items-center justify-center ${
                                cell === 'R'
                                  ? 'bg-rose-500 border-rose-400 shadow-inner'
                                  : cell === 'Y'
                                  ? 'bg-amber-400 border-amber-300 shadow-inner'
                                  : 'nx-bg border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
                              } ${isWin ? 'ring-2 ring-white scale-105' : ''}`}
                              aria-label={`Drop in column ${cIdx + 1}`}
                            />
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...c4, grid: createEmptyC4(), turn: 'R' };
                        setC4(next);
                        saveGameState('connect4', next);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-medium"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      New Round
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = { grid: createEmptyC4(), turn: 'R', scores: { R: 0, Y: 0, draws: 0 } };
                        setC4(next);
                        saveGameState('connect4', next);
                      }}
                      className="px-4 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted"
                    >
                      Reset Scores
                    </button>
                  </div>
                </div>
              )}

              {/* 3. Secret Word Hangman */}
              {activeGame === 'hangman' && (
                <div className="rounded-3xl border nx-card p-6 space-y-5">
                  {!cleanWord ? (
                    <form onSubmit={handleStartHangman} className="space-y-4">
                      <div className="text-center space-y-1">
                        <h2 className="text-base font-semibold">Set a Secret Word for Your Partner</h2>
                        <p className="text-xs nx-text-muted">
                          Enter a word or short phrase (letters only) — your partner will guess it live!
                        </p>
                      </div>
                      <input
                        type="password"
                        required
                        placeholder="Secret word or phrase..."
                        value={secretWordInput}
                        onChange={(e) => setSecretWordInput(e.target.value)}
                        className="w-full rounded-2xl border nx-subtle px-4 py-2.5 text-sm outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Optional hint (e.g. 'Our first movie')"
                        value={secretHintInput}
                        onChange={(e) => setSecretHintInput(e.target.value)}
                        className="w-full rounded-2xl border nx-subtle px-4 py-2.5 text-sm outline-none"
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-2xl nx-accent-bg text-sm font-medium flex items-center justify-center gap-2"
                      >
                        <Send className="h-4 w-4" />
                        Start Round
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="nx-text-muted">
                          Set by <strong>{hangman.setterName}</strong>
                        </span>
                        <div className="flex items-center gap-1 text-rose-500">
                          {Array.from({ length: 6 }).map((_, i) => (
                            <Heart
                              key={i}
                              className={`h-4 w-4 ${i < livesLeft ? 'fill-current' : 'opacity-20'}`}
                            />
                          ))}
                        </div>
                      </div>

                      {hangman.hint && (
                        <div className="text-center text-xs nx-text-muted">
                          Hint: <strong>{hangman.hint}</strong>
                        </div>
                      )}

                      <div className="flex flex-wrap justify-center gap-1.5 py-3">
                        {cleanWord.split('').map((ch, idx) =>
                          ch === ' ' ? (
                            <div key={idx} className="w-4" />
                          ) : (
                            <div
                              key={idx}
                              className="w-8 h-10 rounded-xl nx-subtle border border-[var(--nx-border)] flex items-center justify-center text-lg font-bold"
                            >
                              {(hangman.guessed || []).includes(ch) || hangmanLost || isHangmanSetter
                                ? ch
                                : ''}
                            </div>
                          )
                        )}
                      </div>

                      {hangmanWon && (
                        <div className="rounded-2xl bg-emerald-500/15 text-emerald-400 p-3 text-center text-xs font-semibold">
                          Guessed it! 🎉
                        </div>
                      )}
                      {hangmanLost && (
                        <div className="rounded-2xl bg-rose-500/15 text-rose-400 p-3 text-center text-xs font-semibold">
                          Out of lives! The word was {cleanWord}.
                        </div>
                      )}

                      {isHangmanSetter && !hangmanWon && !hangmanLost ? (
                        <div className="rounded-2xl nx-subtle p-3 text-center text-xs nx-text-muted">
                          Watching your partner guess live... ({livesLeft} lives left)
                        </div>
                      ) : (
                        !hangmanWon &&
                        !hangmanLost && (
                          <div className="grid grid-cols-7 gap-1.5">
                            {ALPHABET.map((letter) => {
                              const used = (hangman.guessed || []).includes(letter);
                              const hit = used && cleanWord.includes(letter);
                              return (
                                <button
                                  key={letter}
                                  type="button"
                                  disabled={used}
                                  onClick={() => handleGuessLetter(letter)}
                                  className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                                    hit
                                      ? 'nx-accent-bg border-transparent'
                                      : used
                                      ? 'opacity-30 nx-subtle'
                                      : 'nx-subtle hover:border-[var(--nx-accent)]'
                                  }`}
                                >
                                  {letter}
                                </button>
                              );
                            })}
                          </div>
                        )
                      )}

                      <button
                        type="button"
                        onClick={handleResetHangman}
                        className="w-full py-2 rounded-xl border border-[var(--nx-border)] text-xs font-medium nx-text-muted"
                      >
                        New Secret Word
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* 4. Rock Paper Scissors */}
              {activeGame === 'rps' && (
                <div className="rounded-3xl border nx-card p-6 space-y-5">
                  <div className="flex items-center justify-around text-center">
                    {Object.keys(rps.scores || {}).length === 0 ? (
                      <span className="text-xs nx-text-muted">First to lock in starts the match!</span>
                    ) : (
                      Object.entries(rps.scores || {}).map(([uid, score]) => (
                        <div key={uid} className="rounded-2xl nx-subtle px-4 py-2">
                          <div className="text-[11px] nx-text-muted">
                            {rps.picks?.[uid]?.name || (uid === currentUser.id ? 'You' : 'Partner')}
                          </div>
                          <div className="text-lg font-bold nx-accent-text">{score}</div>
                        </div>
                      ))
                    )}
                  </div>

                  {!myRpsPick ? (
                    <div className="space-y-3">
                      <div className="text-center text-sm font-semibold">Pick your move secretly</div>
                      <div className="grid grid-cols-3 gap-3">
                        {RPS_CHOICES.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleRpsPick(c.id)}
                            className="rounded-2xl border nx-subtle hover:border-[var(--nx-accent)] p-4 flex flex-col items-center gap-1.5 transition-all"
                          >
                            <span className="text-3xl">{c.emoji}</span>
                            <span className="text-xs font-medium">{c.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : !rpsBothPicked ? (
                    <div className="rounded-2xl nx-subtle p-5 text-center space-y-2">
                      <div className="text-3xl">
                        {RPS_CHOICES.find((c) => c.id === myRpsPick.choice)?.emoji}
                      </div>
                      <div className="text-xs nx-text-muted">
                        Locked in! Waiting for your partner to pick on their device...
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 text-center">
                      <div className="text-base font-bold nx-accent-text">{rpsOutcomeText}</div>
                      <div className="grid grid-cols-2 gap-3">
                        {rpsEntries.map(([uid, p]) => {
                          const meta = RPS_CHOICES.find((c) => c.id === p.choice);
                          return (
                            <div key={uid} className="rounded-2xl nx-subtle p-4 space-y-1">
                              <div className="text-3xl">{meta?.emoji}</div>
                              <div className="text-xs font-semibold">{p.name}</div>
                              <div className="text-[11px] nx-text-muted">{meta?.label}</div>
                            </div>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={handleRpsNextRound}
                        className="w-full py-2.5 rounded-2xl nx-accent-bg text-sm font-medium"
                      >
                        Play Next Round
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 5. Memory Match */}
              {activeGame === 'memory' && (
                <MemoryMatchGame
                  onlineState={memoryState}
                  onSaveOnline={(next) => {
                    setMemoryState(next);
                    saveGameState('memory', next);
                  }}
                />
              )}

              {/* 6. Reversi / Othello */}
              {activeGame === 'reversi' && (
                <ReversiGame
                  onlineState={reversiState}
                  onSaveOnline={(next) => {
                    setReversiState(next);
                    saveGameState('reversi', next);
                  }}
                />
              )}

              {/* 7. Gomoku (5-in-a-Row) */}
              {activeGame === 'gomoku' && (
                <GomokuGame
                  onlineState={gomokuState}
                  onSaveOnline={(next) => {
                    setGomokuState(next);
                    saveGameState('gomoku', next);
                  }}
                />
              )}
            </div>
          </div>
          <InGameChatBar
            currentUser={currentUser}
            socket={gamesSocket}
            gameTitle={activeMeta?.title}
          />
        </>
      )}
    </div>
  );
}
