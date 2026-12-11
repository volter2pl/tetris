"use client";

import { useCallback, useEffect, useState } from "react";
import { getSoundscape } from "@/lib/audio/soundscape";
import { onGameEvent } from "@/lib/tetris/events";

const STORAGE_KEY = "lumen-muted";

export const useImmersiveAudio = () => {
  // Only read on the client; the HUD that shows it is never server-rendered.
  const [muted, setMutedState] = useState(() => typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1");

  useEffect(() => {
    const scape = getSoundscape();
    if (scape) scape.muted = muted;
    // Only the initial value matters here; later changes go through toggleMute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => onGameEvent((event) => getSoundscape()?.handle(event)), []);

  /** Must be called from a user gesture: browsers only start audio after one. */
  const arm = useCallback(async () => {
    await getSoundscape()?.arm();
  }, []);

  const toggleMute = useCallback(() => {
    setMutedState((prev) => {
      const next = !prev;
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      const scape = getSoundscape();
      scape?.setMuted(next);
      if (!next) void scape?.arm();
      return next;
    });
  }, []);

  return { muted, arm, toggleMute };
};
