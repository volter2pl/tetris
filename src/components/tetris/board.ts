import * as THREE from "three";
import { BOARD_COLS, HIDDEN_ROWS, TETROMINOES, VISIBLE_ROWS } from "@/lib/tetris/constants";
import type { TetrominoKey } from "@/lib/tetris/types";

export const cellToWorld = (col: number, row: number): [number, number] => [
  col - BOARD_COLS / 2 + 0.5,
  VISIBLE_ROWS / 2 - (row - HIDDEN_ROWS) - 0.5,
];

const colorCache = new Map<string, THREE.Color>();
export const pieceColor = (type: TetrominoKey, which: "color" | "glow" = "color") => {
  const key = `${type}-${which}`;
  let color = colorCache.get(key);
  if (!color) {
    color = new THREE.Color(TETROMINOES[type][which]);
    colorCache.set(key, color);
  }
  return color;
};
