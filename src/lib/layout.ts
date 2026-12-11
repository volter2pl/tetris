import { BOARD_COLS, VISIBLE_ROWS } from "@/lib/tetris/constants";

/** World units of breathing room around the well (rails, glow). */
export const WELL_MARGIN = 0.7;
export const SIDE_PANEL_WIDTH = 210;
export const SIDE_PANEL_GAP = 36;

export interface WellLayout {
  /** Screen pixels per board cell. */
  unit: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  compact: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * One source of truth for where the well sits on screen: the 3D camera is fitted to it and the
 * DOM HUD is positioned around it, so the two always line up.
 */
export const computeLayout = (viewportWidth: number, viewportHeight: number): WellLayout => {
  const compact = viewportWidth < 860;
  const top = compact ? 118 : 48;
  const bottom = compact ? 20 : 48;
  const side = compact ? 10 : SIDE_PANEL_WIDTH + SIDE_PANEL_GAP + 24;
  const availableHeight = Math.max(100, viewportHeight - top - bottom);
  const availableWidth = Math.max(100, viewportWidth - side * 2);
  const unit = Math.min(availableHeight / (VISIBLE_ROWS + WELL_MARGIN * 2), availableWidth / (BOARD_COLS + WELL_MARGIN * 2), 46);
  return {
    unit,
    centerX: viewportWidth / 2,
    centerY: top + availableHeight / 2,
    width: unit * BOARD_COLS,
    height: unit * VISIBLE_ROWS,
    compact,
    viewportWidth,
    viewportHeight,
  };
};
