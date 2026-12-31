"use client";

import { useEffect } from "react";
import { setPlaying, startNewSession, suggestBreakIfDue } from "@/store/breakStore";

interface Game {
  phase: "intro" | "playing" | "paused" | "over";
  pauseGame: () => void;
  /** The game plays itself: watching it is not playing. */
  demo?: boolean;
}

const isPlayed = ({ phase, demo }: Game) => phase === "playing" && !demo;

/**
 * Measures the time spent playing and, once it is up, stops the game to suggest a break.
 * `goodMoment` tells whether a change of the state, from a game being played, is one to stop at:
 * the end of a move or of the game. Both arguments must be constants.
 */
export const useBreakReminder = <State extends Game>(
  store: { getState: () => State; subscribe: (listener: (state: State, previous: State) => void) => () => void },
  goodMoment: (state: State, previous: State) => boolean,
) => {
  useEffect(() => {
    setPlaying(isPlayed(store.getState()));
    // Straight from the store, not from a render: a page being hidden may never get to render again.
    const unsubscribe = store.subscribe((state, previous) => {
      setPlaying(isPlayed(state));
      if (!isPlayed(previous) || (state.phase !== "playing" && state.phase !== "over")) return;
      // Does nothing to a game that has just ended.
      if (goodMoment(state, previous) && suggestBreakIfDue()) state.pauseGame();
    });
    const onVisibility = () => document.hidden && startNewSession();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      setPlaying(false);
    };
  }, [store, goodMoment]);
};
