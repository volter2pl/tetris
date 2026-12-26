"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { emitGameEvent } from "@/lib/audio/events";
import { FALL_MS, LAND_MS, LAUNCH_ROW, MERGE_COLS, MERGE_MS, SMASH_MS, SWAP_MS, TOTAL_ROWS } from "@/lib/merge/constants";
import { boosterPrice, chainCoins, milestoneCoins, rollExp } from "@/lib/merge/economy";
import {
  applyGravity,
  applyMerges,
  canDropAnywhere,
  createEmptyBoard,
  findMerges,
  landingRow,
  mergePoints,
  placeTile,
  removeTile,
  swapTiles,
} from "@/lib/merge/engine";
import type { Booster, Cell, CoinReward, MergeBoard, MergePhase, MergeStage, MergeStepEffect, Tile } from "@/lib/merge/types";

export interface MergeStore {
  phase: MergePhase;
  stage: MergeStage;
  /** Milliseconds left in the current stage. */
  stageTimer: number;
  board: MergeBoard;
  /** The block waiting in the launch row, and the number that comes after it. */
  current: Tile | null;
  nextExp: number;
  column: number;
  /** The biggest number merged in this game. */
  bestExp: number;
  score: number;
  coins: number;
  used: Record<Booster, number>;
  /** Steps of the chain running now, or of the last one. */
  chain: number;
  /** Ids of the blocks that moved last, newest first: merges happen where they are. */
  moved: number[];
  /** The running chain was set off by a booster, not by a drop. */
  boosted: boolean;
  /** A drop asked for while the board was still busy; happens as soon as it settles. */
  dropQueued: boolean;
  /** The current block fits nowhere, but the player can still afford a booster. */
  stuck: boolean;
  /** The booster being aimed, the block already picked for a swap, and the keyboard's cursor. */
  aiming: Booster | null;
  picked: Cell | null;
  cursor: Cell;
  lastDrop: { id: number; exp: number; x: number; toY: number } | null;
  effect: MergeStepEffect | null;
  smash: (Cell & Tile) | null;
  reward: CoinReward | null;

  startGame: () => void;
  quitToMenu: () => void;
  pauseGame: () => void;
  resumeGame: () => void;
  endGame: () => void;
  tick: (delta: number) => void;
  setColumn: (x: number) => void;
  moveColumn: (dir: -1 | 1) => void;
  drop: () => void;
  aim: (booster: Booster) => void;
  cancelAim: () => void;
  moveCursor: (dx: number, dy: number) => void;
  /** Uses the aimed booster on a block; a swap needs two picks. */
  pick: (cell: Cell) => void;
}

let idCounter = 0;
const nextId = () => {
  idCounter += 1;
  return idCounter;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const freshRound = () => ({
  stage: "idle" as MergeStage,
  stageTimer: 0,
  board: createEmptyBoard(),
  current: null as Tile | null,
  nextExp: 1,
  column: Math.floor(MERGE_COLS / 2),
  bestExp: 0,
  score: 0,
  coins: 0,
  used: { hammer: 0, swap: 0 },
  chain: 0,
  moved: [] as number[],
  boosted: false,
  dropQueued: false,
  stuck: false,
  aiming: null as Booster | null,
  picked: null as Cell | null,
  cursor: { x: Math.floor(MERGE_COLS / 2), y: TOTAL_ROWS - 1 },
  lastDrop: null as MergeStore["lastDrop"],
  effect: null as MergeStepEffect | null,
  smash: null as MergeStore["smash"],
  reward: null as CoinReward | null,
});

export const priceOf = (state: Pick<MergeStore, "used">, booster: Booster) => boosterPrice(booster, state.used[booster]);

const tileCount = (board: MergeBoard) => board.reduce((sum, row) => sum + row.filter(Boolean).length, 0);

/** Whether the booster can be bought and has something to work on. */
export const canUse = (state: Pick<MergeStore, "used" | "coins" | "board">, booster: Booster) =>
  state.coins >= priceOf(state, booster) && tileCount(state.board) >= (booster === "swap" ? 2 : 1);

const payCoins = (state: MergeStore, coins: number, reason: CoinReward["reason"]) => {
  if (!coins) return;
  state.coins += coins;
  state.reward = { id: nextId(), coins, reason };
  emitGameEvent({ type: "coins" });
};

const enter = (state: MergeStore, stage: MergeStage, duration: number) => {
  state.stage = stage;
  // Keep the overshoot of the previous stage, so chains take the same time at any frame rate.
  state.stageTimer = Math.min(0, state.stageTimer) + duration;
};

const finish = (state: MergeStore) => {
  state.phase = "over";
  state.aiming = null;
  state.picked = null;
  emitGameEvent({ type: "gameOver" });
};

const performDrop = (state: MergeStore) => {
  const tile = state.current;
  if (!tile) return;
  const y = landingRow(state.board, state.column, tile.exp);
  if (y === null) {
    emitGameEvent({ type: "denied" });
    return;
  }
  state.board = placeTile(state.board, { x: state.column, y }, tile);
  state.lastDrop = { id: tile.id, exp: tile.exp, x: state.column, toY: y };
  state.current = null;
  state.moved = [tile.id];
  state.chain = 0;
  state.boosted = false;
  state.stageTimer = 0;
  enter(state, "landing", LAND_MS);
  emitGameEvent({ type: "hardDrop", distance: y - LAUNCH_ROW });
};

/** The board has come to rest: pay for the chain, bring in the next block, see if it fits. */
const settle = (state: MergeStore) => {
  state.stage = "idle";
  state.stageTimer = 0;
  // Chains set off by a booster earn nothing, so boosters can never pay for themselves.
  if (!state.boosted) payCoins(state, chainCoins(state.chain), { type: "chain", length: state.chain });
  if (!state.current) {
    state.current = { id: nextId(), exp: state.nextExp };
    state.nextExp = rollExp(state.bestExp, Math.random);
  }
  state.stuck = !canDropAnywhere(state.board, state.current.exp);
  if (state.stuck) {
    state.dropQueued = false;
    if (!canUse(state, "hammer") && !canUse(state, "swap")) finish(state);
    return;
  }
  if (state.dropQueued) {
    state.dropQueued = false;
    performDrop(state);
  }
};

const mergeOrSettle = (state: MergeStore) => {
  const merges = findMerges(state.board, state.moved);
  if (!merges.length) {
    settle(state);
    return;
  }
  state.chain += 1;
  const points = mergePoints(merges, state.chain);
  state.score += points;
  state.board = applyMerges(state.board, merges);
  state.moved = merges.map((merge) => merge.id);
  state.effect = { id: nextId(), merges, chain: state.chain, points };
  const biggest = Math.max(...merges.map((merge) => merge.exp));
  emitGameEvent({ type: "merge", exp: biggest, chain: state.chain });
  if (biggest > state.bestExp) {
    const coins = milestoneCoins(state.bestExp, biggest);
    state.bestExp = biggest;
    payCoins(state, coins, { type: "milestone", exp: biggest });
  }
  enter(state, "merging", MERGE_MS);
};

const advance = (state: MergeStore) => {
  if (state.stage === "merging") {
    const { board, moved } = applyGravity(state.board);
    if (moved.length) {
      state.board = board;
      state.moved = [...moved, ...state.moved.filter((id) => !moved.includes(id))];
      enter(state, "falling", FALL_MS);
      return;
    }
  }
  mergeOrSettle(state);
};

const spend = (state: MergeStore, booster: Booster) => {
  state.coins -= priceOf(state, booster);
  state.used[booster] += 1;
  state.aiming = null;
  state.picked = null;
  state.chain = 0;
  state.moved = [];
  state.boosted = true;
  state.stageTimer = 0;
};

const isIdle = (state: MergeStore) => state.phase === "playing" && state.stage === "idle";

export const useMergeStore = create<MergeStore>()(
  immer((set, get) => ({
    phase: "intro",
    ...freshRound(),

    startGame: () =>
      set((state) => {
        Object.assign(state, freshRound());
        state.phase = "playing";
        state.current = { id: nextId(), exp: rollExp(0, Math.random) };
        state.nextExp = rollExp(0, Math.random);
        emitGameEvent({ type: "start" });
      }),

    quitToMenu: () =>
      set((state) => {
        Object.assign(state, freshRound());
        state.phase = "intro";
      }),

    pauseGame: () =>
      set((state) => {
        if (state.phase === "playing") state.phase = "paused";
      }),

    resumeGame: () =>
      set((state) => {
        if (state.phase === "paused") state.phase = "playing";
      }),

    endGame: () =>
      set((state) => {
        if (state.phase === "playing") finish(state);
      }),

    tick: (delta) => {
      // Most frames nothing is moving; leave the state object alone then.
      if (get().phase !== "playing" || get().stage === "idle") return;
      set((state) => {
        state.stageTimer -= delta;
        while (state.stage !== "idle" && state.stageTimer <= 0 && state.phase === "playing") advance(state);
      });
    },

    setColumn: (x) => {
      const column = clamp(x, 0, MERGE_COLS - 1);
      if (get().phase !== "playing" || get().aiming || get().column === column) return;
      set((state) => {
        state.column = column;
      });
      emitGameEvent({ type: "move" });
    },

    moveColumn: (dir) => get().setColumn(get().column + dir),

    drop: () =>
      set((state) => {
        if (state.phase !== "playing" || state.aiming) return;
        if (state.stage === "idle") performDrop(state);
        else state.dropQueued = true;
      }),

    aim: (booster) =>
      set((state) => {
        if (!isIdle(state)) return;
        state.picked = null;
        if (state.aiming === booster) {
          state.aiming = null;
          return;
        }
        if (!canUse(state, booster)) {
          emitGameEvent({ type: "denied" });
          return;
        }
        state.aiming = booster;
        // Start the keyboard's cursor on the top block of the current column, or of any other.
        const columns = [state.column, ...Array.from({ length: MERGE_COLS }, (_, x) => x)];
        for (const x of columns) {
          const y = state.board.findIndex((row) => row[x]);
          if (y >= 0) {
            state.cursor = { x, y };
            break;
          }
        }
        emitGameEvent({ type: "rotate" });
      }),

    cancelAim: () =>
      set((state) => {
        state.aiming = null;
        state.picked = null;
      }),

    moveCursor: (dx, dy) =>
      set((state) => {
        if (!state.aiming) return;
        state.cursor = {
          x: clamp(state.cursor.x + dx, 0, MERGE_COLS - 1),
          y: clamp(state.cursor.y + dy, LAUNCH_ROW + 1, TOTAL_ROWS - 1),
        };
      }),

    pick: (cell) =>
      set((state) => {
        const tile = state.board[cell.y]?.[cell.x];
        if (!isIdle(state) || !state.aiming || !tile) return;
        state.cursor = { ...cell };

        if (state.aiming === "hammer") {
          spend(state, "hammer");
          state.smash = { ...cell, ...tile };
          state.board = removeTile(state.board, cell);
          enter(state, "merging", SMASH_MS);
          emitGameEvent({ type: "smash" });
          return;
        }

        const first = state.picked;
        if (!first) {
          state.picked = { ...cell };
          emitGameEvent({ type: "rotate" });
          return;
        }
        if (first.x === cell.x && first.y === cell.y) {
          state.picked = null;
          return;
        }
        // Two equal numbers would trade places for nothing; take the new one as the first pick.
        if (state.board[first.y][first.x]?.exp === tile.exp) {
          state.picked = { ...cell };
          return;
        }
        const firstTile = state.board[first.y][first.x]!;
        spend(state, "swap");
        state.board = swapTiles(state.board, first, cell);
        state.moved = [firstTile.id, tile.id];
        enter(state, "landing", SWAP_MS);
        emitGameEvent({ type: "swap" });
      }),
  })),
);

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  // Handy for poking at the game from the console while developing.
  (window as Window & { __merge?: typeof useMergeStore }).__merge = useMergeStore;
}
