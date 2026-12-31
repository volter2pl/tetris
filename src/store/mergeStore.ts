"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { emitGameEvent } from "@/lib/audio/events";
import { isGrid } from "@/lib/savedGame";
import { FALL_MS, LAND_MS, LAUNCH_ROW, MERGE_COLS, MERGE_MS, SMASH_MS, SWAP_MS, TOTAL_ROWS } from "@/lib/merge/constants";
import { boosterPrice, chainCoins, MAX_UNDOS_IN_ROW, milestoneCoins, rollExp } from "@/lib/merge/economy";
import {
  applyGravity,
  applyMerges,
  canDropAnywhere,
  createEmptyBoard,
  findMerges,
  landingRow,
  mergePoints,
  placeTile,
  randomAt,
  removeTile,
  SEED_STEP,
  swapTiles,
} from "@/lib/merge/engine";
import type { BotView } from "@/lib/merge/ai/bot";
import type { AimedBooster, Booster, Cell, CoinReward, MergeBoard, MergePhase, MergeStage, MergeStepEffect, Snapshot, Tile } from "@/lib/merge/types";

export interface MergeStore {
  phase: MergePhase;
  stage: MergeStage;
  /** Milliseconds left in the current stage. */
  stageTimer: number;
  board: MergeBoard;
  /** The block waiting in the launch row, and the number that comes after it. */
  current: Tile | null;
  nextExp: number;
  /** Where the random numbers have got to. Kept here so an undone drop cannot reroll the next block. */
  seed: number;
  column: number;
  /** The biggest number merged in this game. */
  bestExp: number;
  score: number;
  coins: number;
  used: Record<Booster, number>;
  /** The game before each action (drop, hammer, swap) that still stands, oldest first: one entry per turn. */
  history: Snapshot[];
  /** Actions taken back since the player last made one. */
  undosInRow: number;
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
  aiming: AimedBooster | null;
  picked: Cell | null;
  cursor: Cell;
  lastDrop: { id: number; exp: number; x: number; toY: number } | null;
  effect: MergeStepEffect | null;
  smash: (Cell & Tile) | null;
  reward: CoinReward | null;
  /** The bot plays this game by itself, for show: it is neither saved nor counted. */
  demo: boolean;
  /** The score just before the bot's first move in the player's game, or null. Taking the move back does not clear it. */
  assistedFrom: number | null;

  startGame: () => void;
  startDemo: () => void;
  /** Call before the bot makes a move in the player's game. */
  markAssisted: () => void;
  /** Brings back a game kept by `savedMerge`, paused. */
  restoreGame: (saved: unknown) => void;
  quitToMenu: () => void;
  pauseGame: () => void;
  resumeGame: () => void;
  endGame: () => void;
  tick: (delta: number) => void;
  setColumn: (x: number) => void;
  moveColumn: (dir: -1 | 1) => void;
  drop: () => void;
  aim: (booster: AimedBooster) => void;
  cancelAim: () => void;
  moveCursor: (dx: number, dy: number) => void;
  /** Uses the aimed booster on a block; a swap needs two picks. */
  pick: (cell: Cell) => void;
  /** Takes back the last action with all it caused, even while the board is still busy with it or the game is over. */
  undo: () => void;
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
  seed: Math.floor(Math.random() * 2 ** 32),
  column: Math.floor(MERGE_COLS / 2),
  bestExp: 0,
  score: 0,
  coins: 0,
  used: { hammer: 0, swap: 0, undo: 0 },
  history: [] as Snapshot[],
  undosInRow: 0,
  chain: 0,
  moved: [] as number[],
  boosted: false,
  dropQueued: false,
  stuck: false,
  aiming: null as AimedBooster | null,
  picked: null as Cell | null,
  cursor: { x: Math.floor(MERGE_COLS / 2), y: TOTAL_ROWS - 1 },
  lastDrop: null as MergeStore["lastDrop"],
  effect: null as MergeStepEffect | null,
  smash: null as MergeStore["smash"],
  reward: null as CoinReward | null,
  demo: false,
  assistedFrom: null as number | null,
});

export const priceOf = (state: Pick<MergeStore, "used">, booster: Booster) => boosterPrice(booster, state.used[booster]);

/** What the bot may know: everything the player can see, and not the seed. */
export const botView = ({ board, current, nextExp, bestExp, coins, used }: MergeStore): BotView | null =>
  current && { board, current: current.exp, next: nextExp, bestExp, coins, hammers: used.hammer, swaps: used.swap };

/** The part of the score that may become the player's best: all of it, or what they had before the bot helped. */
export const countedScore = ({ demo, assistedFrom, score }: Pick<MergeStore, "demo" | "assistedFrom" | "score">) =>
  demo ? 0 : (assistedFrom ?? score);

const tileCount = (board: MergeBoard) => board.reduce((sum, row) => sum + row.filter(Boolean).length, 0);

/** Whether the booster can be bought and has something to work on. */
export const canUse = (
  state: Pick<MergeStore, "used" | "coins" | "board" | "history" | "undosInRow" | "dropQueued">,
  booster: Booster,
) => {
  const price = priceOf(state, booster);
  if (booster === "undo") {
    // A queued drop has not happened yet, so it can always be called off. Otherwise the price is
    // paid after going back, from the coins the player had then.
    const last = state.history[state.history.length - 1];
    return state.dropQueued || (!!last && state.undosInRow < MAX_UNDOS_IN_ROW && last.coins >= price);
  }
  return state.coins >= price && tileCount(state.board) >= (booster === "swap" ? 2 : 1);
};

const roll = (state: MergeStore) => {
  state.seed = (state.seed + SEED_STEP) | 0;
  return rollExp(state.bestExp, () => randomAt(state.seed));
};

/** Call right before an action changes anything. */
const remember = (state: MergeStore) => {
  const { board, current, nextExp, seed, column, bestExp, score, coins, used, stuck } = state;
  state.history.push({ board, current, nextExp, seed, column, bestExp, score, coins, used: { ...used }, stuck });
  state.undosInRow = 0;
};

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
  remember(state);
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
    state.nextExp = roll(state);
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

const spend = (state: MergeStore, booster: AimedBooster) => {
  remember(state);
  state.coins -= priceOf(state, booster);
  state.used[booster] += 1;
  state.aiming = null;
  state.picked = null;
  state.chain = 0;
  state.moved = [];
  state.boosted = true;
  state.stageTimer = 0;
};

const begin = (state: MergeStore, demo: boolean) => {
  Object.assign(state, freshRound());
  state.demo = demo;
  state.phase = "playing";
  state.current = { id: nextId(), exp: roll(state) };
  state.nextExp = roll(state);
  emitGameEvent({ type: "start" });
};

const isIdle = (state: MergeStore) => state.phase === "playing" && state.stage === "idle";

/** What makes up a game in progress; effects are left out, so they do not play again. */
const pickSaved = ({
  stage, stageTimer, board, current, nextExp, seed, column, bestExp, score, coins, used, history, undosInRow,
  chain, moved, boosted, dropQueued, stuck, aiming, picked, cursor, assistedFrom,
}: MergeStore) => ({
  stage, stageTimer, board, current, nextExp, seed, column, bestExp, score, coins, used, undosInRow,
  chain, moved, boosted, dropQueued, stuck, aiming, picked, cursor, assistedFrom,
  // Undo never reaches further back, and the whole history of a long game would fill the storage.
  history: history.slice(-MAX_UNDOS_IN_ROW),
  lastId: idCounter,
});
type SavedMerge = ReturnType<typeof pickSaved>;

/** The unfinished game in a form that can be stored, or null when there is none. */
export const savedMerge = (state: MergeStore): SavedMerge | null =>
  !state.demo && (state.phase === "playing" || state.phase === "paused") ? pickSaved(state) : null;

export const useMergeStore = create<MergeStore>()(
  immer((set, get) => ({
    phase: "intro",
    ...freshRound(),

    startGame: () => set((state) => begin(state, false)),

    startDemo: () => set((state) => begin(state, true)),

    markAssisted: () =>
      set((state) => {
        if (!state.demo) state.assistedFrom ??= state.score;
      }),

    restoreGame: (saved) => {
      const game = saved as SavedMerge | null;
      if (!game || !isGrid(game.board, TOTAL_ROWS, MERGE_COLS)) return;
      // Ids start over with the page; new blocks must not repeat those of the saved ones.
      idCounter = Math.max(idCounter, game.lastId);
      set((state) => {
        Object.assign(state, freshRound(), game);
        state.phase = "paused";
      });
    },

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

    undo: () =>
      set((state) => {
        if (state.phase !== "playing" && state.phase !== "over") return;
        if (!canUse(state, "undo")) {
          emitGameEvent({ type: "denied" });
          return;
        }
        emitGameEvent({ type: "undo" });
        // The last thing the player did was to ask for a drop that is still waiting.
        if (state.dropQueued) {
          state.dropQueued = false;
          return;
        }
        const price = priceOf(state, "undo");
        const undos = state.used.undo + 1;
        state.undosInRow += 1;
        Object.assign(state, state.history.pop());
        state.coins -= price;
        state.used.undo = undos;
        state.phase = "playing";
        state.stage = "idle";
        state.stageTimer = 0;
        state.chain = 0;
        state.moved = [];
        state.aiming = null;
        state.picked = null;
        state.lastDrop = null;
        state.effect = null;
        state.smash = null;
        state.reward = null;
      }),
  })),
);

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  // Handy for poking at the game from the console while developing.
  (window as Window & { __merge?: typeof useMergeStore }).__merge = useMergeStore;
}
