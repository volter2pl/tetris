"use client";

import { useEffect, useRef } from "react";

/**
 * For a window over the game: keeps keys away from the game, closes on Escape and takes the focus
 * once `shown`. Returns the ref for the window's element.
 */
export const useDialog = (onClose: () => void, shown = true) => {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (shown) dialog.current?.focus();
  }, [shown]);

  useEffect(() => {
    // Caught before the games' own shortcuts, which would start or resume one behind the window.
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.code !== "Escape") return;
      event.preventDefault();
      if (!event.repeat) onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return dialog;
};
