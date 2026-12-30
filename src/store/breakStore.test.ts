import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseBreakMinutes, playOn, setBreakMinutes, setPlaying, startNewSession, suggestBreakIfDue, useBreakStore } from "./breakStore";

const pass = (minutes: number) => vi.advanceTimersByTime(minutes * 60_000);

describe("break reminder", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setBreakMinutes(15);
    startNewSession();
    setPlaying(true);
  });
  afterEach(() => {
    setPlaying(false);
    vi.useRealTimers();
  });

  const expectBreakAfter = (minutes: number) => {
    pass(minutes - 1);
    expect(suggestBreakIfDue()).toBe(false);
    pass(1);
    expect(suggestBreakIfDue()).toBe(true);
  };

  it("comes when the time is up and says how long the session has lasted", () => {
    expectBreakAfter(15);
    expect(useBreakStore.getState().suggestedAfter).toBe(15);
    playOn(30);
    expect(useBreakStore.getState().suggestedAfter).toBeNull();
    expectBreakAfter(30);
    expect(useBreakStore.getState().suggestedAfter).toBe(45);
  });

  it("forgets the extension when the player leaves", () => {
    expectBreakAfter(15);
    playOn(30);
    pass(5);
    startNewSession();
    expect(useBreakStore.getState().minutes).toBe(15);
    expectBreakAfter(15);
  });

  it("starts over when the player leaves from the break screen", () => {
    expectBreakAfter(15);
    setPlaying(false);
    startNewSession();
    expect(useBreakStore.getState().suggestedAfter).toBeNull();
    pass(1);
    setPlaying(true);
    expectBreakAfter(15);
  });

  it("can be turned off for the session only", () => {
    expectBreakAfter(15);
    playOn(0);
    pass(300);
    expect(suggestBreakIfDue()).toBe(false);
    startNewSession();
    expectBreakAfter(15);
  });

  it("neither counts a pause nor starts over after it", () => {
    pass(10);
    setPlaying(false);
    pass(60);
    setPlaying(true);
    expectBreakAfter(5);
  });

  it("never comes when it is off", () => {
    setBreakMinutes(0);
    pass(300);
    expect(suggestBreakIfDue()).toBe(false);
  });

  it("is set to 15 minutes until the player chooses otherwise", () => {
    expect(parseBreakMinutes("20")).toBe(20);
    expect(parseBreakMinutes("0")).toBe(0);
    for (const bad of [null, "", "7", "abc"]) expect(parseBreakMinutes(bad)).toBe(15);
  });
});
