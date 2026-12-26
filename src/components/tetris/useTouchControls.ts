"use client";

import { useEffect } from "react";
import { useTetrisStore } from "@/store/tetrisStore";

const CELL_SWIPE = 28;
const DROP_FLICK_VELOCITY = 1.1; // px per ms
const SOFT_DROP_DISTANCE = 36;
const HOLD_SWIPE = 70;
const TAP_MAX_MS = 220;

interface TouchSnapshot {
  startX: number;
  startY: number;
  anchorX: number;
  lastY: number;
  lastTime: number;
  startTime: number;
  acted: boolean;
}

/** Swipe sideways to move, flick down to hard drop, drag down to soft drop, swipe up to hold, tap to rotate. */
export const useTouchControls = () => {
  useEffect(() => {
    if (typeof window === "undefined" || !("ontouchstart" in window)) return;
    const store = useTetrisStore.getState;
    let snap: TouchSnapshot | null = null;

    const isUi = (event: TouchEvent) => (event.target as HTMLElement | null)?.closest("button, a, [data-no-gesture]");

    const onStart = (event: TouchEvent) => {
      if (store().phase !== "playing" || isUi(event)) return;
      const t = event.touches[0];
      const time = performance.now();
      snap = { startX: t.clientX, startY: t.clientY, anchorX: t.clientX, lastY: t.clientY, lastTime: time, startTime: time, acted: false };
    };

    const onMove = (event: TouchEvent) => {
      if (!snap || store().phase !== "playing") return;
      event.preventDefault();
      const t = event.touches[0];
      const time = performance.now();
      const dx = t.clientX - snap.anchorX;
      const vy = (t.clientY - snap.lastY) / Math.max(1, time - snap.lastTime);

      if (vy > DROP_FLICK_VELOCITY && t.clientY - snap.startY > 40) {
        store().hardDrop();
        snap = null;
        return;
      }
      if (Math.abs(dx) >= CELL_SWIPE) {
        const steps = Math.trunc(dx / CELL_SWIPE);
        for (let i = 0; i < Math.abs(steps); i += 1) store().move(steps > 0 ? 1 : -1);
        snap.anchorX += steps * CELL_SWIPE;
        snap.acted = true;
      }
      const totalDy = t.clientY - snap.startY;
      if (totalDy > SOFT_DROP_DISTANCE && Math.abs(t.clientX - snap.startX) < totalDy) {
        store().softDrop(true);
        snap.acted = true;
      }
      if (-totalDy > HOLD_SWIPE && !snap.acted) {
        store().holdPiece();
        snap.acted = true;
      }
      snap.lastY = t.clientY;
      snap.lastTime = time;
    };

    const onEnd = (event: TouchEvent) => {
      store().softDrop(false);
      if (!snap) return;
      const t = event.changedTouches[0];
      const quick = performance.now() - snap.startTime < TAP_MAX_MS;
      const still = Math.hypot(t.clientX - snap.startX, t.clientY - snap.startY) < 14;
      if (!snap.acted && quick && still) {
        store().rotate(t.clientX < window.innerWidth / 3 ? -1 : 1);
      }
      snap = null;
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);
};
