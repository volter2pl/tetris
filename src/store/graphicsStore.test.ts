import { describe, expect, it } from "vitest";
import { FULL_GRAPHICS, isSaving, parseGraphics, SAVING_GRAPHICS } from "./graphicsStore";

describe("graphics settings", () => {
  it("start at full quality", () => {
    expect(parseGraphics(null)).toEqual(FULL_GRAPHICS);
  });

  it("come back from storage", () => {
    expect(parseGraphics(JSON.stringify(SAVING_GRAPHICS))).toEqual(SAVING_GRAPHICS);
    expect(parseGraphics('{"glow":false}')).toEqual({ ...FULL_GRAPHICS, glow: false });
  });

  it("ignore what they cannot read", () => {
    for (const bad of ["{", "7", "[]", '{"glow":"no","other":false}']) expect(parseGraphics(bad)).toEqual(FULL_GRAPHICS);
  });

  it("count as saving only when everything is economical", () => {
    expect(isSaving(SAVING_GRAPHICS)).toBe(true);
    expect(isSaving({ ...SAVING_GRAPHICS, smooth: true })).toBe(false);
  });
});
