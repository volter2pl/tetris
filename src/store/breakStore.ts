import { create } from "zustand";

/** Minutes of play before a break is suggested; 0 is never. */
export const BREAK_CHOICES = [0, 5, 10, 15, 20, 30, 60] as const;
export type BreakMinutes = (typeof BREAK_CHOICES)[number];

/** For everyone who has not chosen yet, players from before the setting existed included. */
const DEFAULT_MINUTES: BreakMinutes = 15;

const STORAGE_KEY = "lumen-break";
const MINUTE_MS = 60_000;

export const parseBreakMinutes = (stored: string | null): BreakMinutes =>
  BREAK_CHOICES.find((minutes) => String(minutes) === stored) ?? DEFAULT_MINUTES;

const load = () => {
  try {
    return parseBreakMinutes(typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_MINUTES;
  }
};

interface BreakStore {
  /** The setting, kept between visits. Nothing prerendered may depend on it. */
  minutes: BreakMinutes;
  /** While a break is being suggested: how many minutes the session has lasted. */
  suggestedAfter: number | null;
}

/** Shared by both games, as is the session: switching between them does not start a new one. */
export const useBreakStore = create<BreakStore>(() => ({ minutes: load(), suggestedAfter: null }));

/*
 * The session: time spent playing since the app was last opened or brought back. Pauses and menus
 * neither count nor start it over.
 */
let banked = 0;
let playingSince: number | null = null;
/** The played time at which the next break is suggested. */
let dueAt = Infinity;

const played = () => banked + (playingSince === null ? 0 : performance.now() - playingSince);

const countFromNow = (minutes: BreakMinutes) => {
  dueAt = minutes ? played() + minutes * MINUTE_MS : Infinity;
};
countFromNow(useBreakStore.getState().minutes);

export const setPlaying = (playing: boolean) => {
  if (playing === (playingSince !== null)) return;
  banked = played();
  playingSince = playing ? performance.now() : null;
};

/** The player left the app: whatever was chosen for the old session is forgotten. */
export const startNewSession = () => {
  banked = 0;
  if (playingSince !== null) playingSince = performance.now();
  countFromNow(useBreakStore.getState().minutes);
  useBreakStore.setState({ suggestedAfter: null });
};

/** Changes the setting; the time runs anew from this moment. */
export const setBreakMinutes = (minutes: BreakMinutes) => {
  useBreakStore.setState({ minutes });
  countFromNow(minutes);
  try {
    window.localStorage.setItem(STORAGE_KEY, String(minutes));
  } catch {
    // Without storage the setting lasts until the page is closed.
  }
};

/** Call when a move is over. Returns true when the game should stop for the suggestion. */
export const suggestBreakIfDue = () => {
  if (played() < dueAt) return false;
  useBreakStore.setState({ suggestedAfter: Math.floor(played() / MINUTE_MS) });
  return true;
};

/** Answers the suggestion: play on for this long, in this session only. Without a choice, as set. */
export const playOn = (minutes: BreakMinutes = useBreakStore.getState().minutes) => {
  countFromNow(minutes);
  useBreakStore.setState({ suggestedAfter: null });
};
