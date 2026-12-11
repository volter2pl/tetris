"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  type Board,
  canPlace,
  computeLevel,
  computeScore,
  computeSpeed,
  createEmptyBoard,
  ghostDropY,
  mergePiece,
  pickBag,
  pieceCells,
  rotateWithKicks,
  spawnPiece,
  sweepLines,
  translatePiece,
} from "@/lib/tetris/engine";
import { LOCK_DELAY_MS, MAX_LOCK_RESETS, SOFT_DROP_MS, TETROMINO_KEYS } from "@/lib/tetris/constants";
import { emitGameEvent } from "@/lib/tetris/events";
import type {
  ActivePiece,
  GamePhase,
  GameStats,
  HardDropEffect,
  LineClearEffect,
  TetrominoKey,
} from "@/lib/tetris/types";

interface TetrisStore {
  phase: GamePhase;
  board: Board;
  active: ActivePiece | null;
  ghostY: number;
  queue: TetrominoKey[];
  hold: TetrominoKey | null;
  canHold: boolean;
  stats: GameStats;
  dropAccumulator: number;
  lockTimer: number;
  lockResets: number;
  softDropping: boolean;
  recentEffect: LineClearEffect | null;
  lastDrop: HardDropEffect | null;
  countdownUntil: number | null;
  startGame: (opts?: { skipCountdown?: boolean }) => void;
  pauseGame: () => void;
  resumeGame: () => void;
  tick: (delta: number) => void;
  move: (dir: -1 | 1) => boolean;
  softDrop: (active: boolean) => void;
  rotate: (dir: 1 | -1) => void;
  hardDrop: () => void;
  holdPiece: () => void;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

const baseStats = (): GameStats => ({
  score: 0,
  level: 1,
  lines: 0,
  speedMs: computeSpeed(1),
  combo: 0,
});

const QUEUE_MIN = 7;

const refillQueue = (state: TetrisStore) => {
  while (state.queue.length < QUEUE_MIN) state.queue.push(...pickBag());
};

const isGrounded = (state: TetrisStore) =>
  !!state.active && !canPlace(state.active.matrix, { x: state.active.position.x, y: state.active.position.y + 1 }, state.board);

/** A successful move or rotation on the ground buys the player more lock time, up to a limit. */
const afterManipulation = (state: TetrisStore) => {
  if (!state.active) return;
  state.ghostY = ghostDropY(state.active, state.board);
  if (isGrounded(state) && state.lockResets < MAX_LOCK_RESETS) {
    state.lockTimer = 0;
    state.lockResets += 1;
  }
};

const setActive = (state: TetrisStore, piece: ActivePiece) => {
  if (!canPlace(piece.matrix, piece.position, state.board)) {
    state.phase = "over";
    state.active = null;
    emitGameEvent({ type: "gameOver" });
    return;
  }
  state.active = piece;
  state.ghostY = ghostDropY(piece, state.board);
  state.lockTimer = 0;
  state.lockResets = 0;
  state.dropAccumulator = 0;
};

const spawnNext = (state: TetrisStore) => {
  refillQueue(state);
  setActive(state, spawnPiece(state.queue.shift() as TetrominoKey));
  refillQueue(state);
};

const lockPiece = (state: TetrisStore) => {
  if (!state.active) return;
  const timestamp = now();
  const merged = mergePiece(state.board, state.active, timestamp);
  const { board, cleared, cells, shifts } = sweepLines(merged);
  state.board = board;
  state.active = null;
  state.canHold = true;
  emitGameEvent({ type: "lock" });

  if (cleared.length) {
    const previousLevel = state.stats.level;
    state.stats.combo += 1;
    state.stats.lines += cleared.length;
    state.stats.level = computeLevel(state.stats.lines);
    state.stats.speedMs = computeSpeed(state.stats.level);
    const points = computeScore(cleared.length, previousLevel) + (state.stats.combo - 1) * 50 * previousLevel;
    state.stats.score += points;
    state.recentEffect = {
      id: `${timestamp}`,
      rows: cleared,
      cells,
      shifts,
      points,
      combo: state.stats.combo,
      timestamp,
    };
    emitGameEvent({ type: "clear", rows: cleared.length, combo: state.stats.combo });
    if (state.stats.level > previousLevel) emitGameEvent({ type: "levelUp", level: state.stats.level });
  } else {
    state.stats.combo = 0;
  }
  spawnNext(state);
};

export const useTetrisStore = create<TetrisStore>()(
  immer((set) => ({
    phase: "intro",
    board: createEmptyBoard(),
    active: null,
    ghostY: 0,
    queue: [...TETROMINO_KEYS],
    hold: null,
    canHold: true,
    stats: baseStats(),
    dropAccumulator: 0,
    lockTimer: 0,
    lockResets: 0,
    softDropping: false,
    recentEffect: null,
    lastDrop: null,
    countdownUntil: null,

    startGame: ({ skipCountdown } = {}) =>
      set((state) => {
        state.board = createEmptyBoard();
        state.queue = [];
        state.hold = null;
        state.canHold = true;
        state.stats = baseStats();
        state.recentEffect = null;
        state.lastDrop = null;
        state.softDropping = false;
        state.countdownUntil = skipCountdown ? null : now() + 3000;
        state.phase = skipCountdown ? "playing" : "countdown";
        spawnNext(state);
        emitGameEvent({ type: "start" });
      }),

    pauseGame: () =>
      set((state) => {
        if (state.phase === "playing") state.phase = "paused";
      }),

    resumeGame: () =>
      set((state) => {
        if (state.phase === "paused") state.phase = "playing";
      }),

    move: (dir) => {
      let moved = false;
      set((state) => {
        if (state.phase !== "playing" || !state.active) return;
        const next = translatePiece(state.active, { x: dir, y: 0 });
        if (!canPlace(next.matrix, next.position, state.board)) return;
        state.active = next;
        afterManipulation(state);
        moved = true;
      });
      if (moved) emitGameEvent({ type: "move" });
      return moved;
    },

    rotate: (dir) =>
      set((state) => {
        if (state.phase !== "playing" || !state.active) return;
        const rotated = rotateWithKicks(state.active, dir, state.board);
        if (!rotated) return;
        state.active = rotated;
        afterManipulation(state);
        emitGameEvent({ type: "rotate" });
      }),

    softDrop: (active) =>
      set((state) => {
        if (state.softDropping === active) return;
        state.softDropping = active;
        // Start from a clean slate: time banked under normal gravity must not be cashed in at
        // soft-drop speed, or the piece leaps several rows at once.
        state.dropAccumulator = 0;
        if (!active || state.phase !== "playing" || !state.active) return;
        // Respond immediately with one row, then continue at a steady pace.
        const next = translatePiece(state.active, { x: 0, y: 1 });
        if (canPlace(next.matrix, next.position, state.board)) {
          state.active = next;
          state.stats.score += 1;
        }
      }),

    holdPiece: () =>
      set((state) => {
        if (state.phase !== "playing" || !state.active || !state.canHold) return;
        const current = state.active.type;
        const held = state.hold;
        state.hold = current;
        state.canHold = false;
        if (held) setActive(state, spawnPiece(held));
        else spawnNext(state);
        emitGameEvent({ type: "hold" });
      }),

    hardDrop: () =>
      set((state) => {
        if (state.phase !== "playing" || !state.active) return;
        const distance = state.ghostY - state.active.position.y;
        state.lastDrop = {
          id: `${now()}`,
          type: state.active.type,
          cells: pieceCells(state.active).map(({ x, y }) => ({ x, fromY: y, toY: y + distance })),
        };
        state.active.position.y = state.ghostY;
        state.stats.score += distance * 2;
        emitGameEvent({ type: "hardDrop", distance });
        lockPiece(state);
      }),

    tick: (delta) => {
      // Avoid creating a new state object every frame when nothing is happening.
      const { phase, countdownUntil, active } = useTetrisStore.getState();
      const counting = phase === "countdown" && countdownUntil !== null && now() >= countdownUntil;
      if (!counting && (phase !== "playing" || !active)) return;

      set((state) => {
        if (counting) {
          state.phase = "playing";
          state.countdownUntil = null;
          state.dropAccumulator = 0;
          return;
        }
        if (!state.active) return;

        if (isGrounded(state)) {
          state.dropAccumulator = 0;
          state.lockTimer += delta;
          if (state.lockTimer >= LOCK_DELAY_MS) lockPiece(state);
          return;
        }

        state.dropAccumulator += delta;
        const interval = state.softDropping ? Math.min(state.stats.speedMs, SOFT_DROP_MS) : state.stats.speedMs;
        // Soft drop moves at most one row per frame, so it always stays readable and stoppable.
        let budget = state.softDropping ? 1 : Infinity;
        while (state.dropAccumulator >= interval && state.active && budget > 0) {
          budget -= 1;
          state.dropAccumulator -= interval;
          const next = translatePiece(state.active, { x: 0, y: 1 });
          if (!canPlace(next.matrix, next.position, state.board)) {
            state.dropAccumulator = 0;
            break;
          }
          state.active = next;
          if (state.softDropping) state.stats.score += 1;
        }
        if (state.softDropping) state.dropAccumulator = Math.min(state.dropAccumulator, interval);
      });
    },
  })),
);

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  // Handy for poking at the game from the console while developing.
  (window as Window & { __tetris?: typeof useTetrisStore }).__tetris = useTetrisStore;
}
