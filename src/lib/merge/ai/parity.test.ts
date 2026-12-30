import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rollExp } from "@/lib/merge/economy";
import { randomAt, SEED_STEP } from "@/lib/merge/engine";
import { useMergeStore } from "@/store/mergeStore";

interface Recorded {
  seed: number;
  /** Kind (0 drop, 1 hammer, 2 swap), x, y, x2, y2. */
  actions: [number, number, number, number, number][];
  scores: number[];
  coins: number[];
  board: number[][];
  current: number;
  next: number;
  best: number;
  over: boolean;
}
const games: Recorded[] = JSON.parse(readFileSync(new URL("./fixtures/games.json", import.meta.url), "utf8"));
const store = useMergeStore.getState;

/** Games played by the training simulator (ml/merge) have to go exactly the same way here. */
describe("the training simulator", () => {
  it.each(games)("plays by the rules of the game: seed $seed", (game) => {
    store().startGame();
    const roll = (k: number) => rollExp(0, () => randomAt((game.seed + SEED_STEP * k) | 0));
    useMergeStore.setState({ current: { id: 1e9, exp: roll(1) }, nextExp: roll(2), seed: (game.seed + SEED_STEP * 2) | 0 });
    game.actions.forEach(([kind, x, y, x2, y2], i) => {
      if (kind === 0) {
        store().setColumn(x);
        store().drop();
      } else {
        store().aim(kind === 1 ? "hammer" : "swap");
        store().pick({ x, y });
        if (kind === 2) store().pick({ x: x2, y: y2 });
      }
      for (let n = 0; store().stage !== "idle" && n < 100; n += 1) store().tick(1000);
      // Undo needs only the last turn; a growing history would slow the replay down.
      useMergeStore.setState({ history: [] });
      if (store().score !== game.scores[i] || store().coins !== game.coins[i]) {
        throw new Error(`action ${i}: score ${store().score}, not ${game.scores[i]}; coins ${store().coins}, not ${game.coins[i]}`);
      }
    });
    expect(store().board.map((row) => row.map((tile) => tile?.exp ?? 0))).toEqual(game.board);
    expect([store().current?.exp, store().nextExp, store().bestExp, store().phase === "over"]).toEqual([game.current, game.next, game.best, game.over]);
  });
});
