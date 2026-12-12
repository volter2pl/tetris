import * as THREE from "three";
import { BOARD_COLS, HIDDEN_ROWS, TETROMINOES, VISIBLE_ROWS } from "@/lib/tetris/constants";
import type { TetrominoKey } from "@/lib/tetris/types";

/** Mutable, frame-rate driven values shared by scene components (no React state involved). */
export const fx = {
  shake: 0,
  energy: 0,
  aberration: 0,
};

export const kick = (shake: number, energy: number, aberration = 0) => {
  fx.shake = Math.min(1, fx.shake + shake);
  fx.energy = Math.min(1.5, fx.energy + energy);
  fx.aberration = Math.min(1, fx.aberration + aberration);
};

export interface ParticleSpawn {
  x: number;
  y: number;
  color: THREE.Color;
  count: number;
  spread: number;
  power: number;
  up: number;
  /** Rows per second squared pulling down; defaults to a heavy fall. */
  gravity?: number;
  /** Steady push added to every particle, e.g. wind. */
  drift?: { x: number; y: number };
  /** Lifetime range in seconds, [min, max]. */
  life?: [number, number];
}

export const particleQueue: ParticleSpawn[] = [];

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

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
