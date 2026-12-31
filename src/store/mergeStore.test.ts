import { beforeEach, describe, expect, it } from "vitest";
import { MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { createEmptyBoard } from "@/lib/merge/engine";
import { countedScore, savedMerge, useMergeStore } from "./mergeStore";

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

  it("ends when nothing fits and no booster is affordable, but lets the fatal drop be taken back", () => {
    const rows = fullWell();
    rows[0] = [0, 2, 1, 2, 1];
    setUp(rows, 4, { nextExp: 5 });
    for (let i = 0; i < 2; i += 1) {
      dropAt(0);
      expect(game().phase).toBe("over");
      game().undo();
      expect(game().phase).toBe("playing");
      expect(game().stuck).toBe(false);
      expect(game().board[1][0]).toBeNull();
    }
  });

  it("undoes a drop with everything it earned, and deals the same next block again", () => {
    setUp([[6, 0, 0, 0, 0]], 6, { bestExp: 6 });
    const before = game();
    dropAt(0);
    const { nextExp } = game();
    expect(game().coins).toBe(20);
    game().undo();
    for (const key of ["board", "current", "nextExp", "bestExp", "score", "coins"] as const) expect(game()[key]).toEqual(before[key]);
    dropAt(0);
    expect(game().nextExp).toBe(nextExp);
  });

  it("undoes the hammer and the swap, giving back the coins and the price", () => {
    setUp([[2, 5, 2, 0, 5]], 3, { coins: 100 });
    game().aim("hammer");
    game().pick({ x: 1, y: FLOOR });
    settle();
    game().undo();
    expect(floor()).toEqual([2, 5, 2, 0, 5]);
    expect(game().coins).toBe(100);
    expect(game().used).toEqual({ hammer: 0, swap: 0, undo: 1 });

    game().startGame();
    setUp([[2, 5, 2, 0, 5]], 3, { coins: 100 });
    game().aim("swap");
    game().pick({ x: 1, y: FLOOR });
    game().pick({ x: 0, y: FLOOR });
    settle();
    game().undo();
    expect(floor()).toEqual([2, 5, 2, 0, 5]);
    expect(game().coins).toBe(100);
  });

  it("never undoes two turns in a row, but undoes a replayed one again", () => {
    setUp([], 1, { nextExp: 3 });
    dropAt(0);
    dropAt(2);
    game().undo();
    const board = game().board;
    game().undo();
    expect(game().board).toBe(board);
    // Wrong again, undo again, then right.
    dropAt(4);
    expect(game().board).not.toEqual(board);
    game().undo();
    expect(game().board).toEqual(board);
    game().undo();
    expect(game().board).toEqual(board);
    dropAt(3);
    expect(floor()[3]).toBe(3);
  });

  it("undoes a drop still in motion, but calls off a queued one first", () => {
    const before = game().board;
    game().drop();
    game().drop();
    game().undo();
    expect(game().dropQueued).toBe(false);
    expect(game().stage).toBe("landing");
    game().undo();
    expect(game().stage).toBe("idle");
    expect(game().board).toEqual(before);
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

  it("comes back from a save exactly where it was, even in the middle of a chain", () => {
    setUp([[4, 3, 0, 0, 0]], 3);
    dropAt(4);
    game().setColumn(2);
    game().drop();
    game().tick(50);
    expect(game().stage).not.toBe("idle");
    const before = savedMerge(game())!;
    const stored = JSON.parse(JSON.stringify(before));
    settle();
    const outcome = { board: floor(), score: game().score, next: game().nextExp };
    game().quitToMenu();
    expect(savedMerge(game())).toBeNull();
    game().restoreGame(stored);
    expect(game().phase).toBe("paused");
    expect({ ...savedMerge(game())!, lastId: 0 }).toEqual({ ...before, lastId: 0 });
    game().resumeGame();
    settle();
    expect({ board: floor(), score: game().score, next: game().nextExp }).toEqual(outcome);
    game().undo();
    expect(game().board.flat().filter(Boolean)).toHaveLength(3);
  });

  it("ignores a save it cannot read", () => {
    game().quitToMenu();
    for (const bad of [null, {}, { board: [] }]) game().restoreGame(bad);
    expect(game().phase).toBe("intro");
  });

  it("counts only the score from before the bot's first move", () => {
    setUp([[3, 0, 0, 0, 0]], 3, { score: 100 });
    game().markAssisted();
    dropAt(0);
    game().markAssisted();
    expect(game().score).toBe(116);
    expect(countedScore(game())).toBe(100);
    // Neither taking the move back nor reloading the page makes the help undone.
    game().undo();
    expect(countedScore(game())).toBe(100);
    const saved = JSON.parse(JSON.stringify(savedMerge(game())));
    game().quitToMenu();
    game().restoreGame(saved);
    expect(countedScore(game())).toBe(100);
    game().startGame();
    dropAt(0);
    expect(game().assistedFrom).toBeNull();
  });

  it("neither saves nor counts a demo", () => {
    game().startDemo();
    game().markAssisted();
    useMergeStore.setState({ score: 500 });
    expect(savedMerge(game())).toBeNull();
    expect(countedScore(game())).toBe(0);
  });
});
