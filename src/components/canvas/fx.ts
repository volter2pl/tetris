import * as THREE from "three";
import { wake } from "./pace";

/** Mutable, frame-rate driven values shared by scene components (no React state involved). */
export const fx = {
  shake: 0,
  energy: 0,
  aberration: 0,
};

export const kick = (shake: number, energy: number, aberration = 0) => {
  wake();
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

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
