import { LAUNCH_ROW, MERGE_COLS, MERGE_ROWS, TOTAL_ROWS } from "@/lib/merge/constants";

/** The grid on screen: the well plus the launch row above it, centred on the world's origin. */
export const HALF_W = MERGE_COLS / 2;
export const HALF_H = TOTAL_ROWS / 2;
/** World height of the well's rim and of its middle. */
export const WELL_TOP = HALF_H - (TOTAL_ROWS - MERGE_ROWS);
export const WELL_MIDDLE = (WELL_TOP - HALF_H) / 2;

export const cellToWorld = (col: number, row: number): [number, number] => [col - HALF_W + 0.5, HALF_H - (row - LAUNCH_ROW) - 0.5];

/** Deep, saturated colours, so a white number stands out on all of them; close numbers differ most. */
const TILE_COLORS = ["#1f5fe0", "#0b8f7f", "#6d2fd6", "#cf3340", "#c26a05", "#15803d", "#c81e6f", "#0b7f9e", "#8a4b1f", "#4338ca", "#a3123a", "#5b8a0a"];

/** For blocks with a number that is no longer dealt. */
export const OUTGROWN_COLOR = "#50535c";

export const tileColor = (exp: number) => TILE_COLORS[(exp - 1) % TILE_COLORS.length];
