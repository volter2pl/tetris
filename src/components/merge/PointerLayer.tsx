"use client";

import { useRef } from "react";
import type { PointerEvent } from "react";
import type { WellLayout } from "@/lib/layout";
import { LAUNCH_ROW, MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { useMergeStore } from "@/store/mergeStore";

/**
 * Mouse and touch: the block follows the pointer and drops where it is let go. With a booster
 * aimed, a tap picks a block instead. Lies under the HUD, so buttons never drop a block.
 */
export const PointerLayer = ({ layout }: { layout: WellLayout }) => {
  const pressed = useRef<number | null>(null);

  const cellAt = (event: PointerEvent) => ({
    x: Math.floor((event.clientX - (layout.centerX - layout.width / 2)) / layout.unit),
    y: Math.floor((event.clientY - (layout.centerY - layout.height / 2)) / layout.unit) + LAUNCH_ROW,
  });
  // One column of slack on either side; further out, letting go cancels the drop.
  const near = (x: number) => x >= -1 && x <= MERGE_COLS;

  const follow = (event: PointerEvent) => {
    const { x, y } = cellAt(event);
    const { aiming, cursor, moveCursor, setColumn } = useMergeStore.getState();
    if (!near(x)) return;
    if (aiming) moveCursor(x - cursor.x, y - cursor.y);
    else setColumn(x);
  };

  return (
    <div
      className="absolute inset-0 z-[5] touch-none"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        pressed.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (event.isPrimary) follow(event);
      }}
      onPointerUp={(event) => {
        if (pressed.current !== event.pointerId) return;
        pressed.current = null;
        const cell = cellAt(event);
        const { aiming, pick, drop } = useMergeStore.getState();
        if (aiming) {
          if (cell.x >= 0 && cell.x < MERGE_COLS && cell.y > LAUNCH_ROW && cell.y < TOTAL_ROWS) pick(cell);
        } else if (near(cell.x)) drop();
      }}
      onPointerCancel={() => {
        pressed.current = null;
      }}
    />
  );
};
