import type { Random } from "./engine";
import type { Booster } from "./types";

/** Numbers dealt at the start: 2 to 64. */
const START_SPAWN_MAX = 6;
/** The biggest number dealt stays this many doublings below the biggest one made so far. */
const SPAWN_GAP = 5;
const SPAWN_SPAN = 6;

/**
 * The range of numbers dealt grows with the biggest number made so far. Small ones stop coming, so
 * leftovers in the well get ever harder to match: that is what the hammer is for.
 */
export const spawnRange = (bestExp: number): { min: number; max: number } => {
  const max = Math.max(START_SPAWN_MAX, bestExp - SPAWN_GAP);
  return { min: max - SPAWN_SPAN + 1, max };
};

/** Too small to be dealt any more. Such blocks are drawn grey: a pair now has to come from the board. */
export const isOutgrown = (exp: number, bestExp: number) => exp < spawnRange(bestExp).min;

export const rollExp = (bestExp: number, random: Random): number => {
  const { min, max } = spawnRange(bestExp);
  return min + Math.floor(random() * (max - min + 1));
};

/*
 * Coins last for one game only and the prices climb steeply, so the boosters rescue a game a few
 * times instead of carrying it. Simulated games run about a third to a half longer with them; with
 * gently rising prices and coins for every short chain they ran more than twice as long.
 */

/** The first number worth coins: 128. */
export const FIRST_MILESTONE = 7;
const MILESTONE_COINS = 20;

/** Coins for the numbers made for the first time in a game, when the biggest one grows. */
export const milestoneCoins = (previousBest: number, best: number) =>
  Math.max(0, best - Math.max(previousBest, FIRST_MILESTONE - 1)) * MILESTONE_COINS;

/** Shorter chains happen by themselves and pay nothing. */
export const MIN_REWARDED_CHAIN = 4;

export const chainCoins = (length: number) => Math.max(0, length - MIN_REWARDED_CHAIN + 1) * 5;

/** Undo is there to take back a slip of the finger, so it is free. */
const BASE_PRICE: Record<Booster, number> = { hammer: 60, swap: 90, undo: 0 };
/** How many actions can be taken back one after another; any new action allows it again. */
export const MAX_UNDOS_IN_ROW = 1;
const PRICE_GROWTH = 1.5;

/** Every use makes the next one in the same game half as dear again, rounded to 5 coins. */
export const boosterPrice = (booster: Booster, used: number) => Math.round((BASE_PRICE[booster] * PRICE_GROWTH ** used) / 5) * 5;
