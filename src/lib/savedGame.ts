/**
 * Unfinished games kept in localStorage, so a game survives the phone killing the app in the
 * background. Raise VERSION whenever the shape of what the stores save changes: older saves are
 * then ignored instead of being read wrong.
 */
const VERSION = 1;

export type GameId = "tetris" | "merge";

const keyOf = (game: GameId) => `lumen-save-${game}`;

/** Storage can be full or blocked (private mode); the game must go on without it. */
export const writeSave = (game: GameId, data: unknown) => {
  try {
    if (data === null) window.localStorage.removeItem(keyOf(game));
    else window.localStorage.setItem(keyOf(game), JSON.stringify({ version: VERSION, data }));
  } catch {}
};

export const readSave = (game: GameId): unknown => {
  try {
    const save = JSON.parse(window.localStorage.getItem(keyOf(game)) ?? "null");
    return save?.version === VERSION ? (save.data ?? null) : null;
  } catch {
    return null;
  }
};

export const isGrid = (board: unknown, rows: number, cols: number) =>
  Array.isArray(board) && board.length === rows && board.every((row) => Array.isArray(row) && row.length === cols);
