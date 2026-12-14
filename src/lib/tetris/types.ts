export type TetrominoKey = "I" | "J" | "L" | "O" | "S" | "T" | "Z";

export interface TetrominoShape {
  rotations: number[][][];
  color: string;
  glow: string;
}

export interface ActivePiece {
  /** Unique per spawn, lets the renderer snap instead of interpolating when a new piece appears. */
  id: number;
  type: TetrominoKey;
  rotationIndex: number;
  matrix: number[][];
  position: {
    x: number;
    y: number;
  };
}

export interface BoardCell {
  type: TetrominoKey;
  id: string;
  glow: number;
  lockedAt: number;
}

export type GamePhase = "intro" | "playing" | "paused" | "over";

/** Classic: score and rising speed. Relax: a fixed level, no score, and no game over. */
export type GameMode = "classic" | "relax";

export interface GameStats {
  score: number;
  level: number;
  lines: number;
  speedMs: number;
  combo: number;
}

export interface ClearedCell {
  x: number;
  y: number;
  type: TetrominoKey;
}

export interface LineClearEffect {
  id: string;
  rows: number[];
  /** The cells that were removed, for the shatter effect. */
  cells: ClearedCell[];
  /** For every row of the new board: how many rows its contents fell. */
  shifts: number[];
  points: number;
  combo: number;
  timestamp: number;
}

export interface HardDropEffect {
  id: string;
  type: TetrominoKey;
  cells: { x: number; fromY: number; toY: number }[];
}

/** Relax mode: the top rows of the stack blown away because the next piece did not fit. */
export interface WindClearEffect {
  id: string;
  /** The cells that were removed, for the dissolve effect. */
  cells: ClearedCell[];
  /** For every row of the new board: how many rows its contents fell. */
  shifts: number[];
  timestamp: number;
}
