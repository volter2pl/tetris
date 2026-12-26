"use client";

import { useEffect, useState } from "react";
import { computeLayout, type WellLayout, type WellSpec } from "@/lib/layout";

/** The well's place on screen, kept up to date with the window. `spec` must be a constant. */
export const useWellLayout = (spec: WellSpec) => {
  const [layout, setLayout] = useState<WellLayout | null>(null);
  useEffect(() => {
    const update = () => setLayout(computeLayout(window.innerWidth, window.innerHeight, spec));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [spec]);
  return layout;
};
