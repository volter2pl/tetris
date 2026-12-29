"use client";

import { useEffect, useRef } from "react";

/** While `running`, calls `tick` every frame with the milliseconds since the last one. */
export const useGameLoop = (tick: (delta: number) => void, running: boolean) => {
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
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
  }, [tick, running]);
};
