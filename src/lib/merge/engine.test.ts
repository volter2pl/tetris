import { describe, expect, it } from "vitest";
import { MERGE_COLS, TOTAL_ROWS } from "./constants";
import { boosterPrice, chainCoins, milestoneCoins, rollExp, spawnRange } from "./economy";
import { applyGravity, applyMerges, canDropAnywhere, createEmptyBoard, deadExps, findMerges, landingRow, swapTiles, tileLabel } from "./engine";
import type { MergeBoard } from "./types";

/** Builds a board from its bottom rows; 0 is empty, other numbers are exponents. Ids are y * 10 + x. */
export const boardOf = (...rows: number[][]): MergeBoard => {
  const board = createEmptyBoard();
  rows.forEach((row, i) => {
    const y = TOTAL_ROWS - rows.length + i;
    row.forEach((exp, x) => {
      if (exp) board[y][x] = { id: y * 10 + x, exp };
    });
  });
  return board;
};
const exps = (board: MergeBoard) => board.map((row) => row.map((tile) => tile?.exp ?? 0));

describe("merging", () => {
  it.each([
    ["two", [3, 3, 0, 0, 0], 4],
    ["three", [3, 3, 3, 0, 0], 5],
    ["four", [3, 3, 3, 3, 0], 6],
  ])("doubles once per extra block: %s", (_, row, exp) => {
    const merges = findMerges(boardOf(row), []);
    expect(merges).toHaveLength(1);
    expect(merges[0].exp).toBe(exp);
  });

  it("does not merge diagonally or different numbers", () => {
    expect(findMerges(boardOf([1, 2, 0, 0, 0], [2, 1, 0, 0, 0]), [])).toEqual([]);
  });

  it("grows the block that moved last", () => {
    const board = boardOf([3, 3, 3, 0, 0]);
    const [merge] = findMerges(board, [71]);
    expect(merge.at).toEqual({ x: 1, y: 7 });
    expect(exps(applyMerges(board, [merge]))[7]).toEqual([0, 5, 0, 0, 0]);
  });

  it("merges separate groups at once", () => {
    expect(findMerges(boardOf([1, 1, 5, 2, 2]), [])).toHaveLength(2);
  });
});

describe("gravity and dropping", () => {
  it("closes gaps and reports what moved", () => {
    const { board, moved } = applyGravity(boardOf([4, 0, 0, 0, 0], [0, 0, 0, 0, 0], [2, 0, 0, 0, 0]));
    expect(exps(board).slice(-2)).toEqual([[4, 0, 0, 0, 0], [2, 0, 0, 0, 0]]);
    expect(moved).toEqual([50]);
  });

  it("lands on the stack, and takes only an equal block in a full column", () => {
    const board = boardOf(...[1, 2, 3, 4, 5, 6, 7].map((exp) => [exp, 0, 0, 0, 0]));
    expect(landingRow(board, 1, 9)).toBe(TOTAL_ROWS - 1);
    expect(landingRow(board, 0, 9)).toBeNull();
    expect(landingRow(board, 0, 1)).toBe(0);
  });

  it("knows when nothing fits", () => {
    const rows = Array.from({ length: 7 }, (_, y) => Array.from({ length: MERGE_COLS }, (_, x) => ((x + y) % 2) + 1));
    expect(canDropAnywhere(boardOf(...rows), 5)).toBe(false);
    expect(canDropAnywhere(boardOf(...rows), 1)).toBe(true);
  });

  it("swaps two blocks anywhere", () => {
    expect(exps(swapTiles(boardOf([1, 0, 0, 0, 4]), { x: 0, y: 7 }, { x: 4, y: 7 }))[7]).toEqual([4, 0, 0, 0, 1]);
  });
});

describe("dead blocks", () => {
  const dead = (row: number[], upcoming: number[], min: number) => [...deadExps(boardOf(row), upcoming, min)];

  it("writes off a lone number that is no longer dealt", () => {
    expect(dead([1, 2, 5, 0, 0], [6], 3)).toEqual([1, 2]);
    expect(dead([1, 2, 5, 0, 0], [6], 1)).toEqual([]);
  });

  it("spares a number with a pair on the board or on its way", () => {
    expect(dead([1, 4, 1, 0, 0], [], 3)).toEqual([]);
    expect(dead([1, 4, 0, 0, 0], [1], 3)).toEqual([]);
  });

  it("spares a number that smaller blocks can still make", () => {
    expect(dead([1, 2, 1, 0, 0], [], 3)).toEqual([]);
    expect(dead([1, 3, 1, 5, 1], [], 4)).toEqual([]);
    expect(dead([1, 3, 1, 5, 0], [], 4)).toEqual([3]);
  });
});

describe("economy", () => {
  it("deals 2 to 64 at first and drops small numbers later", () => {
    expect(spawnRange(0)).toEqual({ min: 1, max: 6 });
    expect(spawnRange(12)).toEqual({ min: 2, max: 7 });
    expect(rollExp(0, () => 0)).toBe(1);
    expect(rollExp(0, () => 0.999)).toBe(6);
  });

  it("pays once per new number, also when one is skipped", () => {
    expect(milestoneCoins(5, 6)).toBe(0);
    expect(milestoneCoins(6, 7)).toBe(20);
    expect(milestoneCoins(6, 8)).toBe(40);
  });

  it("pays only for long chains", () => {
    expect([2, 3, 4, 5].map(chainCoins)).toEqual([0, 0, 5, 10]);
  });

  it("raises the price with every use", () => {
    expect([0, 1, 2, 3].map((used) => boosterPrice("hammer", used))).toEqual([60, 90, 135, 205]);
    expect(boosterPrice("swap", 1)).toBe(135);
  });

  it("shortens long numbers", () => {
    expect([1, 9, 10, 11, 12, 19, 20, 21].map(tileLabel)).toEqual(["2", "512", "1K", "2K", "4K", "512K", "1M", "2M"]);
  });
});
