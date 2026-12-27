"use client";

import { useEffect } from "react";
import { useTetrisStore } from "@/store/tetrisStore";
import { ARR_MS, DAS_MS } from "@/lib/tetris/constants";

const LEFT = new Set(["ArrowLeft", "KeyA"]);
const RIGHT = new Set(["ArrowRight", "KeyD"]);
const DOWN = new Set(["ArrowDown", "KeyS"]);

export const useKeyboardControls = (onStart: () => void, onResume: () => void) => {
  useEffect(() => {
    const store = useTetrisStore.getState;
    // Last pressed direction wins; releasing it falls back to the other if still held.
    const held: (-1 | 1)[] = [];
    let dasTimer: number | null = null;
    let arrTimer: number | null = null;

    const stopRepeat = () => {
      if (dasTimer !== null) window.clearTimeout(dasTimer);
      if (arrTimer !== null) window.clearInterval(arrTimer);
      dasTimer = null;
      arrTimer = null;
    };

    const startRepeat = (dir: -1 | 1) => {
      stopRepeat();
      store().move(dir);
      dasTimer = window.setTimeout(() => {
        arrTimer = window.setInterval(() => store().move(dir), ARR_MS);
      }, DAS_MS);
    };

    const press = (dir: -1 | 1) => {
      if (!held.includes(dir)) held.push(dir);
      startRepeat(dir);
    };

    const release = (dir: -1 | 1) => {
      const idx = held.indexOf(dir);
      if (idx >= 0) held.splice(idx, 1);
      stopRepeat();
      const fallback = held[held.length - 1];
      if (fallback) startRepeat(fallback);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const { phase, rotate, hardDrop, softDrop, holdPiece, pauseGame } = store();
      const code = event.code;
      // Leave browser shortcuts (Ctrl+C, Cmd+R, ...) alone instead of reading them as game input.
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (phase === "intro" || phase === "over") {
        if (code === "Enter" || code === "Space") {
          // A focused button (Relaks, a level arrow, Menu) answers Enter itself.
          if ((event.target as HTMLElement | null)?.closest("button")) return;
          event.preventDefault();
          if (!event.repeat) onStart();
        }
        return;
      }

      if (LEFT.has(code) || RIGHT.has(code)) {
        event.preventDefault();
        if (!event.repeat) press(LEFT.has(code) ? -1 : 1);
        return;
      }
      if (DOWN.has(code)) {
        event.preventDefault();
        softDrop(true);
        return;
      }
      if (event.repeat) return;

      switch (code) {
        case "ArrowUp":
        case "KeyW":
        case "KeyX":
          event.preventDefault();
          rotate(1);
          break;
        case "KeyZ":
        case "KeyQ":
          event.preventDefault();
          rotate(-1);
          break;
        case "Space":
          event.preventDefault();
          hardDrop();
          break;
        case "ShiftLeft":
        case "ShiftRight":
        case "KeyC":
          event.preventDefault();
          holdPiece();
          break;
        case "KeyP":
        case "Escape":
          event.preventDefault();
          if (phase === "playing") pauseGame();
          else if (phase === "paused") onResume();
          break;
        default:
          break;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (LEFT.has(event.code)) release(-1);
      else if (RIGHT.has(event.code)) release(1);
      else if (DOWN.has(event.code)) store().softDrop(false);
    };

    const handleBlur = () => {
      held.length = 0;
      stopRepeat();
      store().softDrop(false);
    };

    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      stopRepeat();
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [onStart, onResume]);
};
