"use client";

import { useEffect, useRef } from "react";

const GAME_ENTRY = "lumen-game";

const onGameEntry = () => (window.history.state as Record<string, unknown> | null)?.[GAME_ENTRY] === true;

/**
 * Makes the system Back gesture (Android's back button, browser Back, iOS edge swipe where it
 * works) step out of the game one level at a time instead of leaving the page:
 * playing → pause → start screen → whatever came before the game.
 *
 * While a game is on, the page sits on an extra history entry of its own. Back pops it; the game
 * pauses and puts the entry back, so the next Back is caught again. Back from the pause (or the
 * game-over screen) pops it for good and goes to the start screen. Leaving through the on-screen
 * Menu button pops the entry too, so history never fills up with stale game entries.
 *
 * A window open over the menu or the game (`closeWindow` is set) is one more level: Back closes just that.
 *
 * `ready` is false while a saved game may still be on its way back: a reloaded page can sit on a
 * game entry already, and it must not be popped just because the game is not there yet.
 */
export const useBackNavigation = (
  phase: "intro" | "playing" | "paused" | "over",
  pauseGame: () => void,
  quitToMenu: () => void,
  ready: boolean,
  closeWindow: (() => void) | null,
) => {
  const game = useRef({ phase, pauseGame, quitToMenu, closeWindow });
  useEffect(() => {
    game.current = { phase, pauseGame, quitToMenu, closeWindow };
  }, [phase, pauseGame, quitToMenu, closeWindow]);
  const inGame = phase !== "intro" || closeWindow !== null;

  useEffect(() => {
    if (!ready) return;
    if (inGame && !onGameEntry()) {
      // Next.js merges its own router state into this, so its navigation keeps working.
      window.history.pushState({ ...(window.history.state ?? {}), [GAME_ENTRY]: true }, "");
    } else if (!inGame && onGameEntry()) {
      window.history.back();
    }
  }, [inGame, ready]);

  useEffect(() => {
    const onPopState = () => {
      const { phase: current, pauseGame, quitToMenu, closeWindow } = game.current;
      if (closeWindow) closeWindow();
      if (current === "playing" || (closeWindow && current !== "intro")) {
        if (current === "playing" && !closeWindow) pauseGame();
        window.history.pushState({ ...(window.history.state ?? {}), [GAME_ENTRY]: true }, "");
      } else if (closeWindow) {
        return;
      } else if (current === "paused" || current === "over") {
        quitToMenu();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
};
