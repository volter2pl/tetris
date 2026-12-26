"use client";

import { useEffect } from "react";

/** Pauses when the tab is hidden, so nobody loses a game to a notification. */
export const usePauseWhenHidden = (pause: () => void) => {
  useEffect(() => {
    const onVisibility = () => document.hidden && pause();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [pause]);
};
