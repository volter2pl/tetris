/** World units of breathing room around the well (rails, glow). */
export const WELL_MARGIN = 0.7;
export const SIDE_PANEL_WIDTH = 210;
export const SIDE_PANEL_GAP = 36;

/** What a game asks of the layout: the size of its grid and the room it needs around it. */
export interface WellSpec {
  cols: number;
  rows: number;
  /** The most screen pixels a cell may take. */
  maxUnit: number;
  /** Pixels kept free under the well on small screens. */
  compactBottom: number;
}

export interface WellLayout {
  /** Screen pixels per board cell. */
  unit: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  compact: boolean;
  viewportWidth: number;
  /** Down to the system bar, if the page reaches under one; can be less than the page's height. */
  viewportHeight: number;
}

/**
 * One source of truth for where the well sits on screen: the 3D camera is fitted to it and the
 * DOM HUD is positioned around it, so the two always line up.
 */
export const computeLayout = (viewportWidth: number, viewportHeight: number, spec: WellSpec): WellLayout => {
  const compact = viewportWidth < 860;
  const top = compact ? 118 : 48;
  const bottom = compact ? spec.compactBottom : 48;
  const side = compact ? 10 : SIDE_PANEL_WIDTH + SIDE_PANEL_GAP + 24;
  const availableHeight = Math.max(100, viewportHeight - top - bottom);
  const availableWidth = Math.max(100, viewportWidth - side * 2);
  const unit = Math.min(availableHeight / (spec.rows + WELL_MARGIN * 2), availableWidth / (spec.cols + WELL_MARGIN * 2), spec.maxUnit);
  return {
    unit,
    centerX: viewportWidth / 2,
    centerY: top + availableHeight / 2,
    width: unit * spec.cols,
    height: unit * spec.rows,
    compact,
    viewportWidth,
    viewportHeight,
  };
};
