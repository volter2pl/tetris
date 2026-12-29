/**
 * How often the scene is drawn. Drawing is by far the most expensive thing the games do, so it runs
 * at full pace only while something moves and stops altogether behind a paused or finished game.
 */

/** How long the scene stays lively after a change: longer than any animation a change starts. */
const SETTLE_MS = 1500;
/**
 * Smallest gaps between frames. Slightly under the target, so every screen gets an even rhythm:
 * 60 frames a second on 60 and 120 Hz, 90 on 90 Hz, 72 on 144 Hz.
 */
const LIVELY_GAP_MS = 10;
/** The gap when nothing moves, or always when smooth motion is off: about 30 frames a second on any screen. */
const CALM_GAP_MS = 28;

let livelyUntil = 0;
const listeners = new Set<() => void>();

/** Something is about to move: draw at full pace for a while, even if drawing had stopped. */
export const wake = (ms = SETTLE_MS) => {
  livelyUntil = Math.max(livelyUntil, performance.now() + ms);
  listeners.forEach((listener) => listener());
};

export const onWake = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Milliseconds to leave between frames now, or null when nothing needs drawing. */
export const frameGap = (now: number, still: boolean, smooth = true) => {
  if (now < livelyUntil) return smooth ? LIVELY_GAP_MS : CALM_GAP_MS;
  return still ? null : CALM_GAP_MS;
};
