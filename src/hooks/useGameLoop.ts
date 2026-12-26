"use client";

import { useEffect, useRef } from "react";

/** Calls `tick` every frame with the milliseconds since the last one. */
export const useGameLoop = (tick: (delta: number) => void) => {
  const raf = useRef<number | null>(null);

  useEffect(() => {
    let last = performance.now();
    const loop = (time: number) => {
      const delta = time - last;
      last = time;
      tick(delta);
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [tick]);
};
