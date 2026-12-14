export const PIECE_SYMBOLS = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function getMaterialAdvantage(captured) {
  const wPoints = (captured?.w || []).reduce((sum, t) => sum + (PIECE_VALUES[t] || 0), 0);
  const bPoints = (captured?.b || []).reduce((sum, t) => sum + (PIECE_VALUES[t] || 0), 0);
  const diff = Math.abs(wPoints - bPoints);
  const leader = wPoints > bPoints ? 'w' : bPoints > wPoints ? 'b' : null;
  return { wPoints, bPoints, diff, leader };
}

export function createInitialBoard() {
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let c = 0; c < 8; c += 1) {
    board[0][c] = { type: back[c], color: 'b' };
    board[1][c] = { type: 'p', color: 'b' };
    board[6][c] = { type: 'p', color: 'w' };
    board[7][c] = { type: back[c], color: 'w' };
  }
  return board;
}

export function createInitialChessState(prevScores = null) {
  return {
    board: createInitialBoard(),
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    lastMove: null,
    captured: { w: [], b: [] },
    history: [],
    scores: prevScores || { w: 0, b: 0, draws: 0 },
    lastSound: null,
    status: 'playing',
    winner: null
  };
}

function cloneBoard(board) {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function isSquareAttacked(board, targetR, targetC, byColor) {
  const pawnDir = byColor === 'w' ? -1 : 1;
  for (const dc of [-1, 1]) {
    const pr = targetR - pawnDir;
    const pc = targetC + dc;
    if (inBounds(pr, pc) && board[pr][pc]?.color === byColor && board[pr][pc]?.type === 'p') {
      return true;
    }
  }

  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1]
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc) && board[nr][nc]?.color === byColor && board[nr][nc]?.type === 'n') {
      return true;
    }
  }

  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const kr = targetR + dr;
      const kc = targetC + dc;
      if (inBounds(kr, kc) && board[kr][kc]?.color === byColor && board[kr][kc]?.type === 'k') {
        return true;
      }
    }
  }

  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function findKing(board, color) {
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (board[r][c]?.color === color && board[r][c]?.type === 'k') {
        return [r, c];
      }
    }
  }
  return null;
}

export function isKingInCheck(board, color) {
  const pos = findKing(board, color);
  if (!pos) return false;
  return isSquareAttacked(board, pos[0], pos[1], color === 'w' ? 'b' : 'w');
}

function getPseudoMoves(state, r, c) {
  const { board, castling, enPassant } = state;
  const piece = board[r]?.[c];
  if (!piece) return [];
  const { type, color } = piece;
  const enemy = color === 'w' ? 'b' : 'w';
  const moves = [];

  if (type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !board[r + 2 * dir][c]) {
        moves.push([r + 2 * dir, c]);
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      if (board[nr][nc]?.color === enemy) {
        moves.push([nr, nc]);
      } else if (enPassant && enPassant[0] === nr && enPassant[1] === nc) {
        moves.push([nr, nc]);
      }
    }
  } else if (type === 'n') {
    const offsets = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc]?.color !== color) {
        moves.push([nr, nc]);
      }
    }
  } else if (type === 'b' || type === 'r' || type === 'q') {
    const dirs = [];
    if (type === 'b' || type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (type === 'r' || type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        if (!board[nr][nc]) {
          moves.push([nr, nc]);
        } else {
          if (board[nr][nc].color === enemy) moves.push([nr, nc]);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'k') {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && board[nr][nc]?.color !== color) {
          moves.push([nr, nc]);
        }
      }
    }
    const homeRow = color === 'w' ? 7 : 0;
    if (r === homeRow && c === 4 && !isKingInCheck(board, color)) {
      const kSide = color === 'w' ? castling?.wK : castling?.bK;
      const qSide = color === 'w' ? castling?.wQ : castling?.bQ;
      if (
        kSide &&
        !board[homeRow][5] &&
        !board[homeRow][6] &&
        board[homeRow][7]?.type === 'r' &&
        board[homeRow][7]?.color === color &&
        !isSquareAttacked(board, homeRow, 5, enemy) &&
        !isSquareAttacked(board, homeRow, 6, enemy)
      ) {
        moves.push([homeRow, 6]);
      }
      if (
        qSide &&
        !board[homeRow][3] &&
        !board[homeRow][2] &&
        !board[homeRow][1] &&
        board[homeRow][0]?.type === 'r' &&
        board[homeRow][0]?.color === color &&
        !isSquareAttacked(board, homeRow, 3, enemy) &&
        !isSquareAttacked(board, homeRow, 2, enemy)
      ) {
        moves.push([homeRow, 2]);
      }
    }
  }

  return moves;
}

function simulateMove(state, fromR, fromC, toR, toC, promoType = 'q') {
  const nextBoard = cloneBoard(state.board);
  const piece = nextBoard[fromR][fromC];
  let capturedPiece = nextBoard[toR][toC];

  // En passant capture
  if (
    piece.type === 'p' &&
    state.enPassant &&
    toR === state.enPassant[0] &&
    toC === state.enPassant[1] &&
    !capturedPiece
  ) {
    capturedPiece = nextBoard[fromR][toC];
    nextBoard[fromR][toC] = null;
  }

  // Castling rook move
  if (piece.type === 'k' && Math.abs(toC - fromC) === 2) {
    if (toC === 6) {
      nextBoard[fromR][5] = nextBoard[fromR][7];
      nextBoard[fromR][7] = null;
    } else if (toC === 2) {
      nextBoard[fromR][3] = nextBoard[fromR][0];
      nextBoard[fromR][0] = null;
    }
  }

  nextBoard[toR][toC] = { ...piece };
  nextBoard[fromR][fromC] = null;

  // Pawn promotion
  if (piece.type === 'p' && (toR === 0 || toR === 7)) {
    nextBoard[toR][toC].type = promoType;
  }

  return { nextBoard, capturedPiece };
}

export function getLegalMoves(state, r, c) {
  const piece = state.board[r]?.[c];
  if (!piece || piece.color !== state.turn) return [];
  const pseudo = getPseudoMoves(state, r, c);
  return pseudo.filter(([toR, toC]) => {
    const { nextBoard } = simulateMove(state, r, c, toR, toC);
    return !isKingInCheck(nextBoard, piece.color);
  });
}

function hasAnyLegalMove(state) {
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (state.board[r][c]?.color === state.turn && getLegalMoves(state, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

export function applyChessMove(state, fromR, fromC, toR, toC, promoType = 'q') {
  const piece = state.board[fromR]?.[fromC];
  if (!piece) return state;

  const { nextBoard, capturedPiece } = simulateMove(state, fromR, fromC, toR, toC, promoType);
  const nextCastling = { ...(state.castling || {}) };

  if (piece.type === 'k') {
    if (piece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (piece.type === 'r') {
    if (fromR === 7 && fromC === 7) nextCastling.wK = false;
    if (fromR === 7 && fromC === 0) nextCastling.wQ = false;
    if (fromR === 0 && fromC === 7) nextCastling.bK = false;
    if (fromR === 0 && fromC === 0) nextCastling.bQ = false;
  }
  if (toR === 7 && toC === 7) nextCastling.wK = false;
  if (toR === 7 && toC === 0) nextCastling.wQ = false;
  if (toR === 0 && toC === 7) nextCastling.bK = false;
  if (toR === 0 && toC === 0) nextCastling.bQ = false;

  const nextEnPassant =
    piece.type === 'p' && Math.abs(toR - fromR) === 2
      ? [(fromR + toR) / 2, fromC]
      : null;

  const nextCaptured = {
    w: [...(state.captured?.w || [])],
    b: [...(state.captured?.b || [])]
  };
  if (capturedPiece) {
    nextCaptured[piece.color].push(capturedPiece.type);
  }

  const files = 'abcdefgh';
  const toSq = `${files[toC]}${8 - toR}`;
  const isCastle = piece.type === 'k' && Math.abs(toC - fromC) === 2;
  let notation = '';
  if (isCastle) {
    notation = toC === 6 ? 'O-O' : 'O-O-O';
  } else {
    const pLetter = piece.type === 'p' ? (capturedPiece ? files[fromC] : '') : piece.type.toUpperCase();
    const capMark = capturedPiece ? 'x' : '';
    const promoMark = piece.type === 'p' && (toR === 0 || toR === 7) ? `=${promoType.toUpperCase()}` : '';
    notation = `${pLetter}${capMark}${toSq}${promoMark}`;
  }

  const nextScores = { ...(state.scores || { w: 0, b: 0, draws: 0 }) };
  const nextTurn = state.turn === 'w' ? 'b' : 'w';
  const nextState = {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    lastMove: { from: [fromR, fromC], to: [toR, toC] },
    captured: nextCaptured,
    history: [...(state.history || [])],
    scores: nextScores,
    lastSound: isCastle ? 'castle' : capturedPiece ? 'capture' : 'move',
    status: 'playing',
    winner: null
  };

  const inCheck = isKingInCheck(nextBoard, nextTurn);
  const anyMove = hasAnyLegalMove(nextState);
  if (!anyMove) {
    if (inCheck) {
      nextState.status = 'checkmate';
      nextState.winner = state.turn;
      nextState.scores[state.turn] = (nextState.scores[state.turn] || 0) + 1;
      nextState.lastSound = 'checkmate';
      notation += '#';
    } else {
      nextState.status = 'stalemate';
      nextState.winner = 'draw';
      nextState.scores.draws = (nextState.scores.draws || 0) + 1;
      nextState.lastSound = 'end';
    }
  } else if (inCheck) {
    nextState.status = 'check';
    nextState.lastSound = 'check';
    notation += '+';
  }

  nextState.history.push(notation);
  return nextState;
}
