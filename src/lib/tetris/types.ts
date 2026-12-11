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

export type GamePhase = "intro" | "countdown" | "playing" | "paused" | "over";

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
