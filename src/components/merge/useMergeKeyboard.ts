"use client";

import { useEffect } from "react";
import { MERGE_COLS } from "@/lib/merge/constants";
import { useMergeStore } from "@/store/mergeStore";

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
};

/** Arrows pick a column and drop, 1-5 drop straight into one; with a booster aimed they move its cursor. */
export const useMergeKeyboard = (onStart: () => void, onResume: () => void, onBotMove: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "KeyZ" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        const { demo, undo } = useMergeStore.getState();
        if (!event.repeat && !demo) undo();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const game = useMergeStore.getState();
      const { code } = event;
      const confirm = code === "Enter" || code === "Space";
      // A focused button or link answers Enter and Space itself.
      if (confirm && (event.target as HTMLElement | null)?.closest("button, a")) return;

      if (code === "KeyC") {
        if (!event.repeat && !game.demo) game.undo();
        return;
      }
      if (game.phase === "intro" || game.phase === "over") {
        if (!confirm) return;
        event.preventDefault();
        if (!event.repeat) onStart();
        return;
      }
      if (code === "Escape" || code === "KeyP") {
        event.preventDefault();
        if (event.repeat) return;
        if (game.aiming && !game.demo) game.cancelAim();
        else if (game.phase === "paused") onResume();
        else game.pauseGame();
        return;
      }
      // A demo can only be paused.
      if (game.phase !== "playing" || game.demo) return;

      const arrow = ARROWS[code];
      if (arrow) {
        event.preventDefault();
        const [dx, dy] = arrow;
        if (game.aiming) game.moveCursor(dx, dy);
        else if (dx) game.moveColumn(dx as -1 | 1);
        else if (dy > 0 && !event.repeat) game.drop();
        return;
      }
      if (event.repeat) return;
      if (confirm) {
        event.preventDefault();
        if (game.aiming) game.pick(game.cursor);
        else game.drop();
        return;
      }
      if (code === "KeyB") onBotMove();
      if (code === "KeyM") game.aim("hammer");
      if (code === "KeyZ") game.aim("swap");
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
      if (digit && Number(digit[1]) <= MERGE_COLS && !game.aiming) {
        game.setColumn(Number(digit[1]) - 1);
        game.drop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onStart, onResume, onBotMove]);
};
