import { MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { boosterPrice, spawnRange } from "@/lib/merge/economy";
import type { MergeBoard } from "@/lib/merge/types";

/** All the network is told about a game that has come to rest. */
export interface Position {
  board: MergeBoard;
  /** The waiting block. */
  current: number;
  bestExp: number;
  coins: number;
  hammers: number;
  swaps: number;
}

/*
 * The inputs, in the order of ml/merge/net.hpp: which number lies where, how neighbours differ,
 * how high the columns are, the waiting block, and what the coins can buy. Each is on or off.
 */
const H1 = 128;
const H2 = 32;
const CLASSES = 21;
const DIFFS = 9;
const WELL_ROWS = TOTAL_ROWS - 1;
/** Pairs of cells whose numbers are compared: dy, dx. */
const PAIRS = [[1, 0], [0, 1], [2, 0], [0, 2], [1, 1], [1, -1]];
const pairCount = ([dy, dx]: number[]) => (WELL_ROWS - dy) * (MERGE_COLS - Math.abs(dx));
const HEIGHT = WELL_ROWS * MERGE_COLS * CLASSES + PAIRS.reduce((sum, pair) => sum + pairCount(pair) * DIFFS, 0);
const CURRENT = HEIGHT + MERGE_COLS * 8;
const TOP = CURRENT + CLASSES;
const HAMMERS = TOP + MERGE_COLS * 14;
const SWAPS = HAMMERS + 12;
const AFFORD_HAMMER = SWAPS + 12;
const AFFORD_SWAP = AFFORD_HAMMER + 24;
const BEST = AFFORD_SWAP + 24;
const FEATURES = BEST + 12;

const REST = H1 + H2 * H1 + H2 + H2 + 1;
export const NET_BYTES = (FEATURES + REST) * 4 + FEATURES * H1;

const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

/** Estimates how many drops, in hundreds, a position still has ahead of it. */
export type Net = (position: Position) => number;

/** Unpacks the file written by ml/merge/export.py. */
export const createNet = (file: ArrayBuffer): Net => {
  // A missing file can come back as a web page, not as an error.
  if (file.byteLength !== NET_BYTES) throw new Error(`The network has ${file.byteLength} bytes, not ${NET_BYTES}`);
  const scale = new Float32Array(file, 0, FEATURES);
  const rest = new Float32Array(file, FEATURES * 4, REST);
  const packed = new Int8Array(file, (FEATURES + REST) * 4);
  const w1 = new Float32Array(FEATURES * H1);
  for (let i = 0; i < w1.length; i += 1) w1[i] = packed[i] * scale[Math.floor(i / H1)];
  const b1 = rest.subarray(0, H1);
  const w2 = rest.subarray(H1, H1 + H2 * H1);
  const b2 = rest.subarray(H1 + H2 * H1, H1 + H2 * H1 + H2);
  const w3 = rest.subarray(H1 + H2 * H1 + H2, H1 + H2 * H1 + 2 * H2);
  const b3 = rest[REST - 1];
  const hidden = new Float32Array(H1);

  const add = (feature: number) => {
    for (let j = 0, i = feature * H1; j < H1; j += 1, i += 1) hidden[j] += w1[i];
  };

  return ({ board, current, bestExp, coins, hammers, swaps }) => {
    hidden.set(b1);
    // Numbers count from the smallest one dealt, so a board looks the same at 4K and at 4M.
    const { min } = spawnRange(bestExp);
    const classOf = (exp: number) => clamp(exp - min, -10, 10) + 10;
    for (let y = 1; y < TOTAL_ROWS; y += 1) {
      for (let x = 0; x < MERGE_COLS; x += 1) {
        const tile = board[y][x];
        if (tile) add(((y - 1) * MERGE_COLS + x) * CLASSES + classOf(tile.exp));
      }
    }
    let base = WELL_ROWS * MERGE_COLS * CLASSES;
    for (const [dy, dx] of PAIRS) {
      for (let y = 1; y + dy < TOTAL_ROWS; y += 1) {
        for (let x = Math.max(0, -dx); x < MERGE_COLS - Math.max(0, dx); x += 1) {
          const a = board[y][x];
          const b = board[y + dy][x + dx];
          if (a && b) add(base + clamp(a.exp - b.exp, -4, 4) + 4);
          base += DIFFS;
        }
      }
    }
    for (let x = 0; x < MERGE_COLS; x += 1) {
      let y = 1;
      while (y < TOTAL_ROWS && !board[y][x]) y += 1;
      add(HEIGHT + x * 8 + TOTAL_ROWS - y);
      add(TOP + x * 14 + (y === TOTAL_ROWS ? 13 : clamp(board[y][x]!.exp - current, -6, 6) + 6));
    }
    add(CURRENT + classOf(current));
    add(HAMMERS + Math.min(hammers, 11));
    add(SWAPS + Math.min(swaps, 11));
    // Eighths of the price saved up, to three times the price.
    const hammerSaved = Math.min(24, Math.floor((coins * 8) / boosterPrice("hammer", hammers)));
    const swapSaved = Math.min(24, Math.floor((coins * 8) / boosterPrice("swap", swaps)));
    for (let i = 0; i < hammerSaved; i += 1) add(AFFORD_HAMMER + i);
    for (let i = 0; i < swapSaved; i += 1) add(AFFORD_SWAP + i);
    add(BEST + Math.min(bestExp, 11));

    let value = b3;
    for (let k = 0; k < H2; k += 1) {
      let sum = b2[k];
      for (let j = 0, i = k * H1; j < H1; j += 1, i += 1) if (hidden[j] > 0) sum += w2[i] * hidden[j];
      if (sum > 0) value += sum * w3[k];
    }
    return value;
  };
};
