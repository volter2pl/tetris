import { create } from "zustand";

/** What the picture is made of. Everything here only changes looks and battery use, never the rules. */
export interface Graphics {
  /** Bloom and the other full-screen effects: by far the most expensive part of a frame. */
  glow: boolean;
  /** The clear coat and sheen of the blocks. */
  gloss: boolean;
  /** Up to twice the CSS resolution. */
  sharp: boolean;
  /** 60 frames a second while something moves instead of 30. */
  smooth: boolean;
  /** Nothing behind the well: pixels that are off use no power on OLED screens. */
  black: boolean;
}

export const FULL_GRAPHICS: Graphics = { glow: true, gloss: true, sharp: true, smooth: true, black: false };
export const SAVING_GRAPHICS: Graphics = { glow: false, gloss: false, sharp: false, smooth: false, black: true };

const STORAGE_KEY = "lumen-graphics";
const KEYS = Object.keys(FULL_GRAPHICS) as (keyof Graphics)[];

/** Takes over what it understands of the stored settings; the rest stays at full. */
export const parseGraphics = (stored: string | null): Graphics => {
  const graphics = { ...FULL_GRAPHICS };
  try {
    const data = JSON.parse(stored ?? "null") as Partial<Record<keyof Graphics, unknown>> | null;
    for (const key of KEYS) {
      const value = data?.[key];
      if (typeof value === "boolean") graphics[key] = value;
    }
  } catch {
    // Unreadable settings are no reason not to play.
  }
  return graphics;
};

const load = () => {
  try {
    return parseGraphics(typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...FULL_GRAPHICS };
  }
};

/** Shared by both games and kept between visits. Nothing prerendered may depend on it. */
export const useGraphicsStore = create<Graphics>(load);

export const setGraphics = (change: Partial<Graphics>) => {
  useGraphicsStore.setState(change);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(useGraphicsStore.getState()));
  } catch {
    // Without storage the settings last until the page is closed.
  }
};

export const isSaving = (graphics: Graphics) => KEYS.every((key) => graphics[key] === SAVING_GRAPHICS[key]);
