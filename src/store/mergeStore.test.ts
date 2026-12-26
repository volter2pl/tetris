import { beforeEach, describe, expect, it } from "vitest";
import { MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { createEmptyBoard } from "@/lib/merge/engine";
import { useMergeStore } from "./mergeStore";

const game = () => useMergeStore.getState();
const FLOOR = TOTAL_ROWS - 1;

/** Sets the well up from its bottom rows of exponents, and the block about to be dropped. */
const setUp = (rows: number[][], current: number, extra: Partial<ReturnType<typeof game>> = {}) => {
  const board = createEmptyBoard();
  rows.forEach((row, i) =>
    row.forEach((exp, x) => {
      const y = TOTAL_ROWS - rows.length + i;
      if (exp) board[y][x] = { id: -(y * 10 + x) - 1, exp };
    }),
  );
  useMergeStore.setState({ board, current: { id: -1000, exp: current }, ...extra });
};
const settle = () => {
  for (let i = 0; i < 500 && game().stage !== "idle" && game().phase === "playing"; i += 1) game().tick(16);
};
const dropAt = (x: number) => {
  game().setColumn(x);
  game().drop();
  settle();
};
const floor = () => game().board[FLOOR].map((tile) => tile?.exp ?? 0);
const fullWell = () => Array.from({ length: TOTAL_ROWS - 1 }, (_, y) => Array.from({ length: MERGE_COLS }, (_, x) => ((x + y) % 2) + 1));

describe("merge store", () => {
  beforeEach(() => game().startGame());

  it("drops, chains, and multiplies later steps", () => {
    setUp([[4, 3, 0, 0, 0]], 3);
    dropAt(2);
    // 8 + 8 make 16 where the block fell, away from the other 16: no chain.
    expect(floor()).toEqual([4, 0, 4, 0, 0]);
    expect(game().score).toBe(16);

    setUp([[0, 4, 3, 0, 0]], 3, { score: 0 });
    dropAt(2);
    // On top this time: 16 falls next to the other 16 and they make 32.
    expect(floor().filter(Boolean)).toEqual([5]);
    expect(game().score).toBe(16 + 32 * 2);
    expect(game().chain).toBe(2);
  });

  it("performs a drop asked for while the board is busy", () => {
    game().drop();
    game().drop();
    settle();
    expect(game().board.flat().filter(Boolean).length + (game().score > 0 ? 1 : 0)).toBeGreaterThanOrEqual(2);
  });

  it("pays for a new biggest number once", () => {
    setUp([[6, 0, 0, 0, 0]], 6, { bestExp: 6 });
    dropAt(0);
    expect(game().coins).toBe(20);
    setUp([[6, 0, 0, 0, 0]], 6);
    dropAt(0);
    expect(game().coins).toBe(20);
  });

  it("smashes a block with the hammer and lets the rest fall", () => {
    setUp([[5, 0, 0, 0, 0], [1, 0, 0, 0, 0]], 3, { coins: 60 });
    game().aim("hammer");
    game().pick({ x: 0, y: FLOOR });
    settle();
    expect(floor()).toEqual([5, 0, 0, 0, 0]);
    expect(game().coins).toBe(0);
    expect(game().used.hammer).toBe(1);
    expect(game().current?.id).toBe(-1000);
  });

  it("swaps two blocks, then merges, without paying for the chain", () => {
    setUp([[2, 5, 2, 0, 5]], 3, { coins: 100 });
    game().aim("swap");
    game().pick({ x: 1, y: FLOOR });
    // Picking an equal block only moves the pick; nothing is spent.
    game().pick({ x: 4, y: FLOOR });
    expect(game().coins).toBe(100);
    game().pick({ x: 0, y: FLOOR });
    settle();
    expect(floor()).toEqual([6, 0, 2, 0, 2]);
    expect(game().coins).toBe(10);
  });

  it("refuses a booster the player cannot afford", () => {
    setUp([[1, 0, 0, 0, 0]], 3, { coins: 59 });
    game().aim("hammer");
    expect(game().aiming).toBeNull();
  });

  it("ends when nothing fits and no booster is affordable", () => {
    const rows = fullWell();
    rows[0] = [0, 2, 1, 2, 1];
    setUp(rows, 4, { nextExp: 5 });
    dropAt(0);
    expect(game().phase).toBe("over");
  });

  it("gives a stuck player with coins a way out", () => {
    const rows = fullWell();
    rows[0] = [0, 2, 1, 2, 1];
    setUp(rows, 4, { nextExp: 5, coins: 60 });
    dropAt(0);
    expect(game().phase).toBe("playing");
    expect(game().stuck).toBe(true);
    game().aim("hammer");
    game().pick({ x: 0, y: 1 });
    settle();
    expect(game().stuck).toBe(false);
  });

  it("stands still while paused", () => {
    game().drop();
    game().pauseGame();
    game().tick(5000);
    expect(game().stage).toBe("landing");
  });
});
