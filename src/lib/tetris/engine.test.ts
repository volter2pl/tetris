import { describe, expect, it } from "vitest";
import { BOARD_COLS, BOARD_ROWS, TETROMINO_KEYS } from "./constants";
import {
  type Board,
  blowAwayTop,
  canPlace,
  computeLevel,
  computeScore,
  createEmptyBoard,
  ghostDropY,
  mergePiece,
  pickBag,
  rotateWithKicks,
  spawnPiece,
  sweepLines,
} from "./engine";

const fillRow = (board: Board, y: number, except: number[] = []) => {
  for (let x = 0; x < BOARD_COLS; x += 1) {
    if (!except.includes(x)) board[y][x] = { type: "I", id: `${y}-${x}`, glow: 1, lockedAt: 0 };
  }
};

describe("tetris engine", () => {
  it("deals every piece once per bag", () => {
    expect([...pickBag()].sort()).toEqual([...TETROMINO_KEYS].sort());
  });

  it("spawns every piece inside an empty board", () => {
    const board = createEmptyBoard();
    for (const type of TETROMINO_KEYS) {
      const piece = spawnPiece(type);
      expect(canPlace(piece.matrix, piece.position, board)).toBe(true);
    }
  });

  it("drops the ghost to the floor and locks four cells there", () => {
    const board = createEmptyBoard();
    const piece = spawnPiece("O");
    const y = ghostDropY(piece, board);
    const merged = mergePiece(board, { ...piece, position: { ...piece.position, y } }, 0);
    expect(merged.flat().filter(Boolean)).toHaveLength(4);
    expect(merged[BOARD_ROWS - 1].filter(Boolean)).toHaveLength(2);
  });

  it("returns to the start after four rotations", () => {
    const board = createEmptyBoard();
    for (const type of TETROMINO_KEYS) {
      const start = { ...spawnPiece(type), position: { x: 3, y: 8 } };
      let piece = start;
      for (let i = 0; i < 4; i += 1) piece = rotateWithKicks(piece, 1, board)!;
      expect(piece.matrix).toEqual(start.matrix);
      expect(piece.position).toEqual(start.position);
    }
  });

  it("clears full rows and drops what was above them", () => {
    const board = createEmptyBoard();
    fillRow(board, BOARD_ROWS - 1);
    fillRow(board, BOARD_ROWS - 2, [0]);
    const result = sweepLines(board);
    expect(result.cleared).toEqual([BOARD_ROWS - 1]);
    expect(result.cells).toHaveLength(BOARD_COLS);
    expect(result.board[BOARD_ROWS - 1].filter(Boolean)).toHaveLength(BOARD_COLS - 1);
    expect(result.shifts[BOARD_ROWS - 1]).toBe(1);
  });

  it("blows away only the top of the stack", () => {
    const board = createEmptyBoard();
    for (let y = BOARD_ROWS - 6; y < BOARD_ROWS; y += 1) fillRow(board, y, [0]);
    const result = blowAwayTop(board, 4);
    expect(result.board.filter((row) => row.some(Boolean))).toHaveLength(2);
    expect(result.board[BOARD_ROWS - 1].some(Boolean)).toBe(true);
  });

  it("scores and levels by the guideline", () => {
    expect(computeLevel(9)).toBe(1);
    expect(computeLevel(10)).toBe(2);
    expect(computeScore(4, 2)).toBe(computeScore(4, 1) * 2);
  });
});
