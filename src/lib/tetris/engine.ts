import { BOARD_COLS, BOARD_ROWS, SCORE_TABLE, SPAWN_ROW, TETROMINOES, TETROMINO_KEYS, getKicks } from "./constants";
import { ActivePiece, BoardCell, ClearedCell, TetrominoKey } from "./types";

export type Board = (BoardCell | null)[][];

export const createEmptyBoard = (): Board =>
  Array.from({ length: BOARD_ROWS }, () => Array.from({ length: BOARD_COLS }, () => null));

export const pickBag = (): TetrominoKey[] => {
  const bag = [...TETROMINO_KEYS];
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
};

let spawnCounter = 0;

export const spawnPiece = (type: TetrominoKey): ActivePiece => {
  const matrix = TETROMINOES[type].rotations[0];
  spawnCounter += 1;
  return {
    id: spawnCounter,
    type,
    rotationIndex: 0,
    matrix,
    position: { x: Math.floor((BOARD_COLS - matrix[0].length) / 2), y: SPAWN_ROW },
  };
};

export const canPlace = (matrix: number[][], position: { x: number; y: number }, board: Board): boolean => {
  for (let y = 0; y < matrix.length; y += 1) {
    for (let x = 0; x < matrix[y].length; x += 1) {
      if (!matrix[y][x]) continue;
      const boardX = position.x + x;
      const boardY = position.y + y;
      if (boardX < 0 || boardX >= BOARD_COLS || boardY >= BOARD_ROWS) return false;
      if (boardY >= 0 && board[boardY][boardX]) return false;
    }
  }
  return true;
};

/** Rotates with SRS wall kicks. Returns null when no kick fits. */
export const rotateWithKicks = (piece: ActivePiece, dir: 1 | -1, board: Board): ActivePiece | null => {
  const rotations = TETROMINOES[piece.type].rotations;
  const to = (piece.rotationIndex + dir + 4) % 4;
  const matrix = rotations[to % rotations.length];
  for (const [dx, dy] of getKicks(piece.type, piece.rotationIndex, to)) {
    const position = { x: piece.position.x + dx, y: piece.position.y + dy };
    if (canPlace(matrix, position, board)) {
      return { ...piece, rotationIndex: to, matrix, position };
    }
  }
  return null;
};

export const translatePiece = (piece: ActivePiece, offset: { x: number; y: number }): ActivePiece => ({
  ...piece,
  position: { x: piece.position.x + offset.x, y: piece.position.y + offset.y },
});

export const pieceCells = (piece: ActivePiece, y = piece.position.y) => {
  const cells: { x: number; y: number }[] = [];
  piece.matrix.forEach((row, rowIdx) =>
    row.forEach((value, colIdx) => {
      if (value) cells.push({ x: piece.position.x + colIdx, y: y + rowIdx });
    }),
  );
  return cells;
};

export const mergePiece = (board: Board, piece: ActivePiece, timestamp: number): Board => {
  const draft = board.map((row) => [...row]);
  for (const { x, y } of pieceCells(piece)) {
    if (y < 0 || y >= BOARD_ROWS) continue;
    draft[y][x] = { type: piece.type, id: `${piece.id}-${y}-${x}`, glow: 1, lockedAt: timestamp };
  }
  return draft;
};

export const sweepLines = (board: Board): { board: Board; cleared: number[]; cells: ClearedCell[]; shifts: number[] } => {
  const kept: Board = [];
  const keptShift: number[] = [];
  const cleared: number[] = [];
  const cells: ClearedCell[] = [];
  // Walk bottom-up so we know how many cleared rows sit below each kept row.
  for (let y = BOARD_ROWS - 1; y >= 0; y -= 1) {
    if (board[y].every(Boolean)) {
      cleared.push(y);
      board[y].forEach((cell, x) => cell && cells.push({ x, y, type: cell.type }));
    } else {
      kept.unshift([...board[y]]);
      keptShift.unshift(cleared.length);
    }
  }
  while (kept.length < BOARD_ROWS) {
    kept.unshift(Array.from({ length: BOARD_COLS }, () => null));
    keptShift.unshift(0);
  }
  return { board: kept, cleared: cleared.reverse(), cells, shifts: keptShift };
};

/**
 * Clears the top of the stack: the highest occupied row and the `rows - 1` rows under it, whatever
 * they hold. Nothing is above them, so nothing moves; every shift is 0.
 */
export const blowAwayTop = (board: Board, rows: number): { board: Board; cells: ClearedCell[]; shifts: number[] } => {
  const top = board.findIndex((row) => row.some(Boolean));
  const shifts = Array<number>(BOARD_ROWS).fill(0);
  if (top < 0) return { board, cells: [], shifts };
  const end = Math.min(BOARD_ROWS, top + rows);
  const cells: ClearedCell[] = [];
  for (let y = top; y < end; y += 1) {
    board[y].forEach((cell, x) => cell && cells.push({ x, y, type: cell.type }));
  }
  const next = board.map((row, y) => (y >= top && y < end ? Array.from({ length: BOARD_COLS }, () => null) : [...row]));
  return { board: next, cells, shifts };
};

export const ghostDropY = (piece: ActivePiece, board: Board): number => {
  let test = piece.position.y;
  while (canPlace(piece.matrix, { x: piece.position.x, y: test + 1 }, board)) {
    test += 1;
  }
  return test;
};

export const computeLevel = (lines: number) => Math.floor(lines / 10) + 1;

/** Guideline gravity curve, in ms per row. */
export const computeSpeed = (level: number) => {
  const seconds = Math.pow(0.8 - (level - 1) * 0.007, level - 1);
  return Math.max(16, seconds * 1000);
};

export const computeScore = (rows: number, level: number) => (SCORE_TABLE[rows] ?? 0) * level;
