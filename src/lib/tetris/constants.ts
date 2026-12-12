import { TetrominoKey, TetrominoShape } from "./types";

export const BOARD_COLS = 10;
export const BOARD_ROWS = 22;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = BOARD_ROWS - VISIBLE_ROWS;
export const SPAWN_ROW = 1;
export const TETROMINO_KEYS: TetrominoKey[] = ["I", "J", "L", "O", "S", "T", "Z"];

export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const DAS_MS = 150;
export const ARR_MS = 40;
/** Soft drop pace: fast enough to save time, slow enough to stop next to a gap. */
export const SOFT_DROP_MS = 70;

/** Relax mode: the levels a player can pick, and the start level when nothing was picked yet. */
export const RELAX_LEVEL_MIN = 1;
export const RELAX_LEVEL_MAX = 10;
/** Relax mode: rows the wind blows away when a new piece no longer fits. */
export const WIND_ROWS = 4;
/** How long the bottom rows take to blow away before the stack above settles. */
export const WIND_DISSOLVE_MS = 1250;
/** The whole pause, from the first gust until the next piece appears. */
export const WIND_PAUSE_MS = 1700;

/** SRS rotation states: 0, R, 2, L. */
export const TETROMINOES: Record<TetrominoKey, TetrominoShape> = {
  I: {
    color: "#3ee8ff",
    glow: "#9ff6ff",
    rotations: [
      [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      [
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
      ],
      [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
      ],
      [
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
      ],
    ],
  },
  J: {
    color: "#4f7dff",
    glow: "#9db6ff",
    rotations: [
      [
        [1, 0, 0],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 1],
        [0, 1, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 0, 1],
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [1, 1, 0],
      ],
    ],
  },
  L: {
    color: "#ff9636",
    glow: "#ffc98f",
    rotations: [
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 1],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0],
      ],
      [
        [1, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
      ],
    ],
  },
  O: {
    color: "#ffd43b",
    glow: "#fff0a0",
    rotations: [
      [
        [1, 1],
        [1, 1],
      ],
    ],
  },
  S: {
    color: "#3dffa2",
    glow: "#a5ffd5",
    rotations: [
      [
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 0, 1],
      ],
      [
        [0, 0, 0],
        [0, 1, 1],
        [1, 1, 0],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
  },
  T: {
    color: "#b86bff",
    glow: "#dcb8ff",
    rotations: [
      [
        [0, 1, 0],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
  },
  Z: {
    color: "#ff4d7d",
    glow: "#ffa3bd",
    rotations: [
      [
        [1, 1, 0],
        [0, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 0, 1],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 0],
        [0, 1, 1],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0],
      ],
    ],
  },
};

type Kick = [number, number];

/** SRS wall kicks, (x, y) with y pointing up, keyed by "from>to". */
const JLSTZ_KICKS: Record<string, Kick[]> = {
  "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const I_KICKS: Record<string, Kick[]> = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

/** Kick offsets in board space (y pointing down). */
export const getKicks = (type: TetrominoKey, from: number, to: number): Kick[] => {
  if (type === "O") return [[0, 0]];
  const table = type === "I" ? I_KICKS : JLSTZ_KICKS;
  return (table[`${from}>${to}`] ?? [[0, 0]]).map(([x, y]) => [x, -y] as Kick);
};

export const SCORE_TABLE: Record<number, number> = {
  0: 0,
  1: 100,
  2: 300,
  3: 500,
  4: 800,
};

export const CLEAR_LABELS: Record<number, string> = {
  1: "Single",
  2: "Double",
  3: "Triple",
  4: "Tetris",
};
