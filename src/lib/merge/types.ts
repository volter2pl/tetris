/** A numbered block. Its value is 2 to the power of `exp`. */
export interface Tile {
  /** Stable for the block's whole life, so the renderer can animate it from place to place. */
  id: number;
  exp: number;
}

export interface Cell {
  x: number;
  y: number;
}

/** Rows from the top; row 0 is the launch row above the well. */
export type MergeBoard = (Tile | null)[][];

/** One group of equal blocks collapsing into a single bigger one. */
export interface Merge {
  /** Where the bigger block appears. */
  at: Cell;
  /** Id of the block that stays and grows. */
  id: number;
  /** Exponent of the bigger block. */
  exp: number;
  /** The blocks that fly into it. */
  consumed: (Cell & Tile)[];
}

export type Booster = "hammer" | "swap";

export type MergePhase = "intro" | "playing" | "paused" | "over";

/** What the board is busy with; the player can act only when it is idle. */
export type MergeStage = "idle" | "landing" | "merging" | "falling";

export interface MergeStepEffect {
  id: number;
  merges: Merge[];
  /** 1 for the first step after a drop, 2 for the merge it caused, and so on. */
  chain: number;
  points: number;
}

export interface CoinReward {
  id: number;
  coins: number;
  reason: { type: "milestone"; exp: number } | { type: "chain"; length: number };
}
