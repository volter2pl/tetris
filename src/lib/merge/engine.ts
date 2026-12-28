import { LAUNCH_ROW, MERGE_COLS, TOTAL_ROWS } from "./constants";
import type { Cell, Merge, MergeBoard, Tile } from "./types";

export type Random = () => number;

/** The random number (0 to 1) that belongs to a seed (mulberry32); step the seed by SEED_STEP for the next one. */
export const SEED_STEP = 0x6d2b79f5;
export const randomAt = (seed: number) => {
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

export const createEmptyBoard = (): MergeBoard =>
  Array.from({ length: TOTAL_ROWS }, () => Array.from({ length: MERGE_COLS }, () => null));

const cloneBoard = (board: MergeBoard): MergeBoard => board.map((row) => [...row]);

export const tileValue = (exp: number) => 2 ** exp;

/** Digits only up to 512, then 1K, 2K, 4K and so on, then 1M: longer numbers would not fit on a block. */
export const tileLabel = (exp: number) => {
  if (exp < 10) return String(2 ** exp);
  if (exp < 20) return `${2 ** (exp - 10)}K`;
  if (exp < 30) return `${2 ** (exp - 20)}M`;
  return `${2 ** (exp - 30)}G`;
};

export const maxExp = (board: MergeBoard) => board.reduce((max, row) => row.reduce((m, tile) => Math.max(m, tile?.exp ?? 0), max), 0);

/**
 * Where a block dropped in the column comes to rest, or null when it cannot be dropped there. A
 * full column still takes a block equal to its top one: the block rests in the launch row, and the
 * merge pulls it into the well.
 */
export const landingRow = (board: MergeBoard, x: number, exp: number): number | null => {
  let y = LAUNCH_ROW;
  while (y + 1 < TOTAL_ROWS && !board[y + 1][x]) y += 1;
  if (y > LAUNCH_ROW) return y;
  return board[LAUNCH_ROW + 1][x]?.exp === exp ? LAUNCH_ROW : null;
};

export const canDropAnywhere = (board: MergeBoard, exp: number) => board[0].some((_, x) => landingRow(board, x, exp) !== null);

export const placeTile = (board: MergeBoard, { x, y }: Cell, tile: Tile): MergeBoard => {
  const next = cloneBoard(board);
  next[y][x] = tile;
  return next;
};

export const removeTile = (board: MergeBoard, { x, y }: Cell): MergeBoard => {
  const next = cloneBoard(board);
  next[y][x] = null;
  return next;
};

export const swapTiles = (board: MergeBoard, a: Cell, b: Cell): MergeBoard => {
  const next = cloneBoard(board);
  [next[a.y][a.x], next[b.y][b.x]] = [next[b.y][b.x], next[a.y][a.x]];
  return next;
};

/** All blocks connected by their sides to the one at (x, y) that carry the same number. */
const groupAt = (board: MergeBoard, start: Cell, seen: boolean[][]): Cell[] => {
  const exp = board[start.y][start.x]!.exp;
  const group: Cell[] = [];
  const stack = [start];
  seen[start.y][start.x] = true;
  while (stack.length) {
    const cell = stack.pop()!;
    group.push(cell);
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      if (board[y]?.[x]?.exp !== exp || seen[y][x]) continue;
      seen[y][x] = true;
      stack.push({ x, y });
    }
  }
  return group;
};

/**
 * Finds every group of two or more equal neighbours. Each extra block doubles the result: two 4s
 * make 8, three make 16, four make 32. The bigger block appears where the most recently moved
 * block of the group is (`moved`, newest first), so it grows where the player just dropped it.
 */
export const findMerges = (board: MergeBoard, moved: number[]): Merge[] => {
  const seen = board.map((row) => row.map(() => false));
  const rank = (cell: Cell) => {
    const index = moved.indexOf(board[cell.y][cell.x]!.id);
    return index < 0 ? Infinity : index;
  };
  const merges: Merge[] = [];
  // Bottom-up, so equally ranked blocks collapse towards the floor.
  for (let y = TOTAL_ROWS - 1; y >= 0; y -= 1) {
    for (let x = 0; x < MERGE_COLS; x += 1) {
      if (!board[y][x] || seen[y][x]) continue;
      const group = groupAt(board, { x, y }, seen);
      if (group.length < 2) continue;
      const at = group.reduce((best, cell) => (rank(cell) < rank(best) || (rank(cell) === rank(best) && cell.y > best.y) ? cell : best));
      const tile = board[at.y][at.x]!;
      merges.push({
        at,
        id: tile.id,
        exp: tile.exp + group.length - 1,
        consumed: group.filter((cell) => cell !== at).map((cell) => ({ ...cell, ...board[cell.y][cell.x]! })),
      });
    }
  }
  return merges;
};

export const applyMerges = (board: MergeBoard, merges: Merge[]): MergeBoard => {
  const next = cloneBoard(board);
  for (const { at, id, exp, consumed } of merges) {
    for (const { x, y } of consumed) next[y][x] = null;
    next[at.y][at.x] = { id, exp };
  }
  return next;
};

/** Lets every block fall as far as it can. `moved` lists the ids of those that did. */
export const applyGravity = (board: MergeBoard): { board: MergeBoard; moved: number[] } => {
  const next = createEmptyBoard();
  const moved: number[] = [];
  for (let x = 0; x < MERGE_COLS; x += 1) {
    let floor = TOTAL_ROWS - 1;
    for (let y = TOTAL_ROWS - 1; y >= 0; y -= 1) {
      const tile = board[y][x];
      if (!tile) continue;
      next[floor][x] = tile;
      if (floor !== y) moved.push(tile.id);
      floor -= 1;
    }
  }
  return { board: next, moved };
};

/**
 * Numbers on the board that can never merge again: too small to be dealt any more (below `minDealt`),
 * alone, and impossible to make from the smaller blocks left. `upcoming` are the numbers already
 * dealt but not on the board yet. In doubt a number counts as alive, so none is written off too early.
 */
export const deadExps = (board: MergeBoard, upcoming: number[], minDealt: number): Set<number> => {
  const onBoard = board.flatMap((row) => row.flatMap((tile) => (tile ? [tile.exp] : [])));
  // The most blocks of each number there could ever be; the same block may be counted towards several.
  const most = Array.from({ length: Math.max(0, minDealt) }, () => 0);
  for (const exp of [...onBoard, ...upcoming]) if (exp < minDealt) most[exp] += 1;
  for (let exp = 1; exp < minDealt; exp += 1) {
    for (let from = 1; from < exp; from += 1) most[exp] += Math.floor(most[from] / (exp - from + 1));
  }
  return new Set(onBoard.filter((exp) => exp < minDealt && most[exp] < 2));
};

/** Every merged block is worth its number, times the step of the chain it was made in. */
export const mergePoints = (merges: Merge[], chain: number) => merges.reduce((sum, { exp }) => sum + tileValue(exp) * chain, 0);
