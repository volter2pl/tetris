import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rollExp } from "@/lib/merge/economy";
import { randomAt, SEED_STEP } from "@/lib/merge/engine";
import { botView, useMergeStore } from "@/store/mergeStore";
import { type BotAction, chooseAction } from "./bot";
import { createNet } from "./net";

const file = readFileSync(new URL("../../../../public/merge-bot.bin", import.meta.url));
const net = createNet(new Uint8Array(file).buffer);
const games: { seed: number; actions: number[][] }[] = JSON.parse(readFileSync(new URL("./fixtures/bot.json", import.meta.url), "utf8"));
const store = useMergeStore.getState;

const perform = (action: BotAction) => {
  if (action.kind === "drop") {
    store().setColumn(action.x);
    store().drop();
  } else {
    store().aim(action.kind);
    for (const cell of action.kind === "hammer" ? [action.at] : [action.from, action.to]) store().pick(cell);
  }
  for (let n = 0; store().stage !== "idle" && n < 100; n += 1) store().tick(1000);
};
const result = () => [store().board.map((row) => row.map((tile) => tile?.exp ?? 0)), store().coins, store().bestExp, store().used];

describe("the bot", () => {
  it.each(games)("chooses the moves it chose in training: seed $seed", ({ seed, actions }) => {
    store().startGame();
    const roll = (k: number) => rollExp(0, () => randomAt((seed + SEED_STEP * k) | 0));
    useMergeStore.setState({ current: { id: 1e9, exp: roll(1) }, nextExp: roll(2), seed: (seed + SEED_STEP * 2) | 0 });
    actions.forEach(([kind, x, y, x2, y2], i) => {
      const expected = [{ kind: "drop", x }, { kind: "hammer", at: { x, y } }, { kind: "swap", from: { x, y }, to: { x: x2, y: y2 } }][kind] as BotAction;
      const chosen = chooseAction(net, botView(store())!)!;
      const before = store();
      perform(chosen);
      const outcome = result();
      useMergeStore.setState(before, true);
      perform(expected);
      // Two hammer blows can lead to the very same board; then either will do.
      if (JSON.stringify(chosen) !== JSON.stringify(expected)) expect(outcome, `action ${i}: ${JSON.stringify(chosen)}`).toEqual(result());
      useMergeStore.setState({ history: [] });
    });
    // Close to a thousand decisions; slow machines need more than the default five seconds.
  }, 60_000);

  it("refuses a file that is not the network", () => {
    expect(() => createNet(new ArrayBuffer(1000))).toThrow();
  });
});
