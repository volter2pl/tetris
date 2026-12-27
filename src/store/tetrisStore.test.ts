import { beforeEach, describe, expect, it } from "vitest";
import { BOARD_COLS, BOARD_ROWS, WIND_PAUSE_MS } from "@/lib/tetris/constants";
import { savedTetris, useTetrisStore } from "./tetrisStore";

const game = () => useTetrisStore.getState();

/** Drops pieces straight down until the well is full. */
const stackUp = (until: () => boolean) => {
  for (let i = 0; i < 60 && !until(); i += 1) game().hardDrop();
};

describe("tetris store", () => {
  beforeEach(() => game().quitToMenu());

  it("falls with gravity and only while playing", () => {
    game().startGame("classic");
    const y = game().active!.position.y;
    game().tick(1000);
    expect(game().active!.position.y).toBe(y + 1);
    game().pauseGame();
    game().tick(5000);
    expect(game().active!.position.y).toBe(y + 1);
    game().resumeGame();
    game().tick(1000);
    expect(game().active!.position.y).toBe(y + 2);
  });

  it("clears a line, scores it and counts it", () => {
    game().startGame("classic");
    useTetrisStore.setState((state) => {
      for (let x = 0; x < BOARD_COLS; x += 1) state.board[BOARD_ROWS - 1][x] = { type: "I", id: `${x}`, glow: 1, lockedAt: 0 };
    });
    game().hardDrop();
    expect(game().stats.lines).toBe(1);
    expect(game().stats.score).toBeGreaterThanOrEqual(100);
    expect(game().recentEffect?.rows).toEqual([BOARD_ROWS - 1]);
  });

  it("holds once per piece", () => {
    game().startGame("classic");
    const first = game().active!.type;
    game().holdPiece();
    expect(game().hold).toBe(first);
    const second = game().active!.id;
    game().holdPiece();
    expect(game().active!.id).toBe(second);
  });

  it("ends a classic game when the well is full", () => {
    game().startGame("classic");
    stackUp(() => game().phase === "over");
    expect(game().phase).toBe("over");
  });

  it("blows the top away in relax mode instead, and keeps no score", () => {
    game().startGame("relax");
    stackUp(() => game().windPending !== null);
    expect(game().phase).toBe("playing");
    expect(game().windPending).not.toBeNull();
    game().tick(WIND_PAUSE_MS + 1);
    expect(game().active).not.toBeNull();
    expect(game().stats.score).toBe(0);
  });

  it("comes back from a save exactly where it was, paused", () => {
    game().startGame("classic");
    game().hardDrop();
    game().holdPiece();
    game().tick(1700);
    const before = savedTetris(game())!;
    const stored = JSON.parse(JSON.stringify(before));
    game().quitToMenu();
    expect(savedTetris(game())).toBeNull();
    game().restoreGame(stored);
    expect(game().phase).toBe("paused");
    const after = savedTetris(game())!;
    expect(after.active!.position).toEqual(before.active!.position);
    expect({ ...after, active: null, board: null }).toEqual({ ...before, active: null, board: null });
    expect(after.board.map((row) => row.map((cell) => cell?.type))).toEqual(before.board.map((row) => row.map((cell) => cell?.type)));
    game().resumeGame();
    const { id } = game().active!;
    game().hardDrop();
    expect(game().active!.id).not.toBe(id);
  });

  it("ignores a save it cannot read", () => {
    for (const bad of [null, {}, { board: [] }]) game().restoreGame(bad);
    expect(game().phase).toBe("intro");
  });
});
