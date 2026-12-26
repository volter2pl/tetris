export const MERGE_COLS = 5;
export const MERGE_ROWS = 7;
/** Row 0 of the board is the launch row above the well; the well itself is rows 1 to MERGE_ROWS. */
export const LAUNCH_ROW = 0;
export const TOTAL_ROWS = MERGE_ROWS + 1;

/** How long each stage of a move takes; the renderer animates within these times. */
export const LAND_MS = 130;
export const MERGE_MS = 190;
export const FALL_MS = 130;
/** Two blocks trading places, and a block being smashed. */
export const SWAP_MS = 260;
export const SMASH_MS = 220;
