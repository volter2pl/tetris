"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type BotAction, chooseAction } from "@/lib/merge/ai/bot";
import { loadNet } from "@/lib/merge/ai/load";
import { botView, type MergeStore, useMergeStore } from "@/store/mergeStore";

/** Pauses that let a viewer follow: before the bot decides, and between aiming and acting. */
const THINK_MS = 260;
const AIM_MS = 240;
/** How long a booster is held over each block it is meant for; a demo has more to explain. */
const BOOSTER_MS = 480;
const DEMO_BOOSTER_MS = 1000;

const store = useMergeStore.getState;
const isReady = (state: MergeStore) => state.phase === "playing" && state.stage === "idle";
const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** Waits until the board has come to rest; false when the game was stopped or left before that. */
const rest = () =>
  new Promise<boolean>((resolve) => {
    const check = (state: MergeStore) => {
      if (state.phase === "playing" && state.stage !== "idle") return false;
      resolve(isReady(state));
      return true;
    };
    if (check(store())) return;
    const unsubscribe = useMergeStore.subscribe((state) => {
      if (check(state)) unsubscribe();
    });
  });

/** Makes the move the way a player would, step by step. `goOn` is asked after every pause. */
const perform = async (action: BotAction, goOn: () => boolean) => {
  if (action.kind === "drop") {
    if (store().column !== action.x) {
      store().setColumn(action.x);
      await sleep(AIM_MS);
      if (!goOn()) return;
      // The player may have moved the block meanwhile.
      store().setColumn(action.x);
    }
    store().drop();
    return;
  }
  store().aim(action.kind);
  for (const cell of action.kind === "hammer" ? [action.at] : [action.from, action.to]) {
    store().moveCursor(cell.x - store().cursor.x, cell.y - store().cursor.y);
    await sleep(store().demo ? DEMO_BOOSTER_MS : BOOSTER_MS);
    if (!goOn() || store().aiming !== action.kind) return;
    store().pick(cell);
  }
};

/** Plays the demo while it is on, and makes single moves in the player's game when asked. */
export const useMergeBot = () => {
  const demoRunning = useMergeStore((s) => s.demo && s.phase === "playing");
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  // Fetched ahead, so the bot answers at once and is there offline as well.
  useEffect(() => {
    loadNet().catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const net = await loadNet();
      setFailed(false);
      return net;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!demoRunning) return;
    let on = true;
    const goOn = () => on && isReady(store());
    void (async () => {
      const net = await load();
      while (net && on) {
        // Left over from a move the pause cut short.
        store().cancelAim();
        if (!(await rest())) return;
        await sleep(THINK_MS);
        if (!goOn()) return;
        const view = botView(store());
        const action = view && chooseAction(net, view);
        if (!action) return;
        await perform(action, goOn);
      }
    })();
    return () => {
      on = false;
    };
  }, [demoRunning, load]);

  const startDemo = useCallback(async () => {
    if ((await load()) && store().phase === "intro") store().startDemo();
  }, [load]);

  /** One move for the player. From then on the score no longer counts. */
  const makeMove = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const net = await load();
      if (!net || !(await rest()) || store().demo) return;
      store().cancelAim();
      const view = botView(store());
      const action = view && chooseAction(net, view);
      if (!action) return;
      store().markAssisted();
      const { board } = store();
      await perform(action, () => isReady(store()) && store().board === board);
    } finally {
      busy.current = false;
    }
  }, [load]);

  return { failed, startDemo, makeMove };
};
