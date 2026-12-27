"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  type Board,
  blowAwayTop,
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
import {
  BOARD_COLS,
  BOARD_ROWS,
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  RELAX_LEVEL_MAX,
  RELAX_LEVEL_MIN,
  SOFT_DROP_MS,
  TETROMINO_KEYS,
  WIND_PAUSE_MS,
  WIND_ROWS,
} from "@/lib/tetris/constants";
import { emitGameEvent } from "@/lib/audio/events";
import { isGrid } from "@/lib/savedGame";
import type {
  ActivePiece,
  GameMode,
  GamePhase,
  GameStats,
  HardDropEffect,
  LineClearEffect,
  TetrominoKey,
  WindClearEffect,
} from "@/lib/tetris/types";

export interface TetrisStore {
  phase: GamePhase;
  mode: GameMode;
  /** The level relax mode plays at; picked on the start screen. */
  relaxLevel: number;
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
  windEffect: WindClearEffect | null;
  /** Relax mode: the piece waiting for the wind to clear room for it, and how long it still waits. */
  windPending: ActivePiece | null;
  windTimer: number;
  /** Starts a game; without a mode, in the mode of the last one. */
  startGame: (mode?: GameMode) => void;
  /** Brings back a game kept by `savedTetris`, paused. */
  restoreGame: (saved: unknown) => void;
  quitToMenu: () => void;
  setRelaxLevel: (level: number) => void;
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

const baseStats = (level = 1): GameStats => ({
  score: 0,
  level,
  lines: 0,
  speedMs: computeSpeed(level),
  combo: 0,
});

/** Relax mode keeps no score at all. */
const addScore = (state: TetrisStore, points: number) => {
  if (state.mode === "classic") state.stats.score += points;
};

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

/**
 * Relax mode instead of a game over: the top rows of the stack blow away like clouds while the game
 * stands still, and then the piece that did not fit comes in. At least WIND_ROWS rows go, more if
 * the piece still would not fit.
 */
const startWind = (state: TetrisStore, piece: ActivePiece) => {
  const timestamp = now();
  let cleared = blowAwayTop(state.board, WIND_ROWS);
  for (let rows = WIND_ROWS + 1; rows <= BOARD_ROWS && !canPlace(piece.matrix, piece.position, cleared.board); rows += 1) {
    cleared = blowAwayTop(state.board, rows);
  }
  const { board, cells, shifts } = cleared;
  state.board = board;
  state.active = null;
  state.windPending = piece;
  state.windTimer = WIND_PAUSE_MS;
  state.softDropping = false;
  state.windEffect = { id: `wind-${timestamp}`, cells, shifts, timestamp };
  emitGameEvent({ type: "windClear" });
};

const setActive = (state: TetrisStore, piece: ActivePiece) => {
  if (!canPlace(piece.matrix, piece.position, state.board)) {
    if (state.mode === "relax") {
      startWind(state, piece);
      return;
    }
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
    // Relax mode stays at the level picked on the start screen.
    if (state.mode === "classic") {
      state.stats.level = computeLevel(state.stats.lines);
      state.stats.speedMs = computeSpeed(state.stats.level);
    }
    const points =
      state.mode === "classic" ? computeScore(cleared.length, previousLevel) + (state.stats.combo - 1) * 50 * previousLevel : 0;
    addScore(state, points);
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

const clampRelaxLevel = (level: number) => Math.min(RELAX_LEVEL_MAX, Math.max(RELAX_LEVEL_MIN, Math.round(level) || RELAX_LEVEL_MIN));

const resetRound = (state: TetrisStore, level: number) => {
  state.board = createEmptyBoard();
  state.active = null;
  state.queue = [];
  state.hold = null;
  state.canHold = true;
  state.stats = baseStats(level);
  state.recentEffect = null;
  state.lastDrop = null;
  state.windEffect = null;
  state.windPending = null;
  state.windTimer = 0;
  state.softDropping = false;
};

/** What makes up a game in progress; effects are left out, so they do not play again. */
const pickSaved = ({
  mode, board, active, ghostY, queue, hold, canHold, stats, dropAccumulator, lockTimer, lockResets, windPending, windTimer,
}: TetrisStore) => ({
  mode, board, active, ghostY, queue, hold, canHold, stats, dropAccumulator, lockTimer, lockResets, windPending, windTimer,
});
type SavedTetris = ReturnType<typeof pickSaved>;

/** The unfinished game in a form that can be stored, or null when there is none. */
export const savedTetris = (state: TetrisStore): SavedTetris | null =>
  state.phase === "playing" || state.phase === "paused" ? pickSaved(state) : null;

export const useTetrisStore = create<TetrisStore>()(
  immer((set) => ({
    phase: "intro",
    mode: "classic",
    relaxLevel: RELAX_LEVEL_MIN,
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
    windEffect: null,
    windPending: null,
    windTimer: 0,

    startGame: (mode) =>
      set((state) => {
        if (mode) state.mode = mode;
        resetRound(state, state.mode === "relax" ? state.relaxLevel : 1);
        state.phase = "playing";
        spawnNext(state);
        emitGameEvent({ type: "start" });
      }),

    restoreGame: (saved) => {
      const game = saved as SavedTetris | null;
      if (!game || !isGrid(game.board, BOARD_ROWS, BOARD_COLS) || !(game.active || game.windPending)) return;
      // Ids start over with the page, so the piece needs one that the next pieces will not repeat.
      const renew = (piece: ActivePiece | null) => piece && { ...piece, id: spawnPiece(piece.type).id };
      set((state) => {
        resetRound(state, 1);
        Object.assign(state, game, { active: renew(game.active), windPending: renew(game.windPending) });
        // The clock starts over too: old times would make the blocks flash as if just locked.
        state.board = game.board.map((row) => row.map((cell) => cell && { ...cell, lockedAt: -1e9 }));
        state.phase = "paused";
      });
    },

    quitToMenu: () =>
      set((state) => {
        resetRound(state, 1);
        state.phase = "intro";
      }),

    setRelaxLevel: (level) =>
      set((state) => {
        state.relaxLevel = clampRelaxLevel(level);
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
          addScore(state, 1);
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
        addScore(state, distance * 2);
        emitGameEvent({ type: "hardDrop", distance });
        lockPiece(state);
      }),

    tick: (delta) => {
      // Avoid creating a new state object every frame when nothing is happening.
      const { phase, active, windPending } = useTetrisStore.getState();
      if (phase !== "playing") return;

      if (windPending) {
        set((state) => {
          state.windTimer -= delta;
          if (state.windTimer > 0 || !state.windPending) return;
          const piece = state.windPending;
          state.windPending = null;
          setActive(state, piece);
        });
        return;
      }
      if (!active) return;

      set((state) => {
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
          if (state.softDropping) addScore(state, 1);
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
