"use client";

import { useEffect, useState } from "react";
import { computeLayout, type WellLayout, type WellSpec } from "@/lib/layout";

/** The well's place on screen, kept up to date with the window. `spec` must be a constant. */
export const useWellLayout = (spec: WellSpec) => {
  const [layout, setLayout] = useState<WellLayout | null>(null);
  useEffect(() => {
    // Android may draw the page under its navigation bar. Browsers disagree on whether innerHeight,
    // 100dvh or only the safe area tells about it, so take the smallest height any of them gives.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:calc(100dvh - env(safe-area-inset-bottom, 0px))";
    document.body.append(probe);
    const update = () => setLayout(computeLayout(window.innerWidth, Math.min(window.innerHeight, probe.offsetHeight || Infinity), spec));
    update();
    window.addEventListener("resize", update);
    // The safe area can change without the window being resized.
    const observer = new ResizeObserver(update);
    observer.observe(probe);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
      probe.remove();
    };
  }, [spec]);
  return layout;
};
