"use client";

import { useEffect, useState } from "react";
import { type GameId, readSave, writeSave } from "@/lib/savedGame";

export interface SavedGame<State> {
  id: GameId;
  store: { getState: () => State; subscribe: (listener: (state: State, previous: State) => void) => () => void };
  /** What to keep of the game, or null when there is no unfinished game. */
  save: (state: State) => unknown;
  /** Brings a saved game back, paused; ignores data it cannot use. */
  restore: (data: unknown) => void;
  /** Whether the change is worth a write; the rest is caught when the game pauses or the page goes away. */
  changed: (state: State, previous: State) => boolean;
}

/**
 * Restores the unfinished game when the page opens, then keeps the save up to date. Returns true
 * once restoring is done; until then the store may still say there is no game. `game` must be a constant.
 */
export const useSavedGame = <State>(game: SavedGame<State>) => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { id, store, save, restore, changed } = game;
    // Coming back from the other game's page, the store may still hold a game of its own.
    if (save(store.getState()) === null) restore(readSave(id));
    // Only known on the client, after the prerendered page has been hydrated.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);

    const write = () => writeSave(id, save(store.getState()));
    const unsubscribe = store.subscribe((state, previous) => {
      if (changed(state, previous)) write();
    });
    // Phones often kill a hidden page without another word. Hiding also pauses, which saves too.
    const onVisibility = () => document.hidden && write();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", write);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", write);
    };
  }, [game]);
  return ready;
};
