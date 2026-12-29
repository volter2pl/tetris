import { beforeEach, describe, expect, it, vi } from "vitest";

let pace: typeof import("./pace");

/** Frames drawn in one second on a screen refreshing `hz` times a second. */
const framesPerSecond = (hz: number, from: number) => {
  let last = -Infinity;
  let drawn = 0;
  for (let i = 0; i < hz; i += 1) {
    const now = from + (i * 1000) / hz;
    const gap = pace.frameGap(now, false);
    if (gap === null || now - last < gap) continue;
    last = now;
    drawn += 1;
  }
  return drawn;
};

describe("pace", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.spyOn(performance, "now").mockReturnValue(1000);
    pace = await import("./pace");
  });

  it("draws at full pace after a change, without exceeding what the eye needs", () => {
    pace.wake();
    expect(framesPerSecond(60, 1000)).toBe(60);
    expect(framesPerSecond(90, 1000)).toBe(90);
    expect(framesPerSecond(120, 1000)).toBe(60);
  });

  it("slows down to about 30 frames when nothing happens", () => {
    for (const hz of [60, 90, 120]) expect(framesPerSecond(hz, 1000)).toBe(30);
  });

  it("never exceeds the calm pace when smooth motion is off", () => {
    pace.wake();
    expect(pace.frameGap(1100, false, false)).toBe(pace.frameGap(5000, false));
    expect(pace.frameGap(5000, true, false)).toBeNull();
  });

  it("stops behind a paused game, but only once it has settled", () => {
    pace.wake();
    expect(pace.frameGap(1100, true)).not.toBeNull();
    expect(pace.frameGap(5000, true)).toBeNull();
  });

  it("tells a stopped scene to start again", () => {
    const listener = vi.fn();
    const off = pace.onWake(listener);
    pace.wake();
    off();
    pace.wake();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
