import { LAUNCH_ROW, MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { boosterPrice, chainCoins, milestoneCoins, spawnRange } from "@/lib/merge/economy";
import { applyGravity, applyMerges, canDropAnywhere, findMerges, landingRow, placeTile, removeTile, swapTiles } from "@/lib/merge/engine";
import type { Cell, MergeBoard } from "@/lib/merge/types";
import type { Net, Position } from "./net";

export type BotAction = { kind: "drop"; x: number } | { kind: "hammer"; at: Cell } | { kind: "swap"; from: Cell; to: Cell };

/** What a player sees too; the seed of the random numbers is not here on purpose. */
export interface BotView extends Position {
  next: number;
}

/** One drop, in the unit the network counts in. */
const DROP = 0.01;
/** The hammer and the swap have hundreds of targets; only the most promising get a closer look. */
const CLOSER_LOOKS = 6;
/** Ids for the blocks dropped while looking ahead; those in the game are positive. */
const FIRST_ID = -1;
const SECOND_ID = -2;

/** Lets the merges run their course, as the store does, and pays for them. */
const playOut = (position: Position, start: MergeBoard, startMoved: number[], boosted: boolean): Position => {
  let board = start;
  let moved = startMoved;
  let { bestExp, coins } = position;
  let chain = 0;
  for (;;) {
    const merges = findMerges(board, moved);
    if (!merges.length) break;
    chain += 1;
    board = applyMerges(board, merges);
    const biggest = Math.max(...merges.map((merge) => merge.exp));
    if (biggest > bestExp) {
      coins += milestoneCoins(bestExp, biggest);
      bestExp = biggest;
    }
    const fallen = applyGravity(board);
    board = fallen.board;
    moved = [...fallen.moved, ...merges.map((merge) => merge.id).filter((id) => !fallen.moved.includes(id))];
  }
  if (!boosted) coins += chainCoins(chain);
  return { ...position, board, bestExp, coins };
};

/** The position after dropping the waiting block, with `next` waiting; null when it does not fit. */
const afterDrop = (position: Position, x: number, next: number, id: number): Position | null => {
  const y = landingRow(position.board, x, position.current);
  if (y === null) return null;
  const board = placeTile(position.board, { x, y }, { id, exp: position.current });
  return { ...playOut(position, board, [id], false), current: next };
};

const afterBooster = (position: Position, action: Exclude<BotAction, { kind: "drop" }>): Position => {
  const { board, coins, hammers, swaps } = position;
  if (action.kind === "hammer") {
    const fallen = applyGravity(removeTile(board, action.at));
    return playOut({ ...position, coins: coins - boosterPrice("hammer", hammers), hammers: hammers + 1 }, fallen.board, fallen.moved, true);
  }
  const { from, to } = action;
  const moved = [board[from.y][from.x]!.id, board[to.y][to.x]!.id];
  return playOut({ ...position, coins: coins - boosterPrice("swap", swaps), swaps: swaps + 1 }, swapTiles(board, from, to), moved, true);
};

const tilesOf = (board: MergeBoard): Cell[] => {
  const cells: Cell[] = [];
  for (let y = LAUNCH_ROW + 1; y < TOTAL_ROWS; y += 1) for (let x = 0; x < MERGE_COLS; x += 1) if (board[y][x]) cells.push({ x, y });
  return cells;
};

const canHammer = ({ coins, hammers }: Position) => coins >= boosterPrice("hammer", hammers);
const canSwap = ({ coins, swaps }: Position) => coins >= boosterPrice("swap", swaps);
const isOver = (position: Position) => !canDropAnywhere(position.board, position.current) && !canHammer(position) && !canSwap(position);

/**
 * The bot of ml/merge/bot.hpp: tries every column for the waiting block and for the next one,
 * averages over what may come after, and lets the network judge the boards. Null when nothing can be done.
 */
export const chooseAction = (net: Net, view: BotView): BotAction | null => {
  const value = (position: Position) => (isOver(position) ? 0 : net(position));

  /** The best the waiting block can lead to, when nobody knows yet what follows it. */
  const lastDrop = (position: Position) => {
    let best = -Infinity;
    for (let x = 0; x < MERGE_COLS; x += 1) {
      const after = afterDrop(position, x, 0, SECOND_ID);
      if (!after) continue;
      const { min, max } = spawnRange(after.bestExp);
      let sum = 0;
      for (let exp = min; exp <= max; exp += 1) sum += value({ ...after, current: exp });
      best = Math.max(best, DROP + sum / (max - min + 1));
    }
    return best > -Infinity ? best : value(position);
  };

  let best: BotAction | null = null;
  let bestValue = -Infinity;
  const offer = (action: BotAction, worth: number) => {
    if (worth <= bestValue) return;
    best = action;
    bestValue = worth;
  };

  for (let x = 0; x < MERGE_COLS; x += 1) {
    const after = afterDrop(view, x, view.next, FIRST_ID);
    if (after) offer({ kind: "drop", x }, DROP + lastDrop(after));
  }

  const boosters: { action: BotAction; after: Position; worth: number }[] = [];
  const consider = (action: Exclude<BotAction, { kind: "drop" }>) => {
    const after = afterBooster(view, action);
    boosters.push({ action, after, worth: value(after) });
  };
  const cells = canHammer(view) || canSwap(view) ? tilesOf(view.board) : [];
  cells.forEach((from, i) => {
    if (canHammer(view)) consider({ kind: "hammer", at: from });
    if (!canSwap(view)) return;
    for (const to of cells.slice(i + 1)) {
      if (view.board[from.y][from.x]!.exp !== view.board[to.y][to.x]!.exp) consider({ kind: "swap", from, to });
    }
  });
  boosters.sort((a, b) => b.worth - a.worth);
  for (const { action, after } of boosters.slice(0, CLOSER_LOOKS)) {
    let worth = -Infinity;
    for (let x = 0; x < MERGE_COLS; x += 1) {
      const dropped = afterDrop(after, x, view.next, FIRST_ID);
      if (dropped) worth = Math.max(worth, DROP + lastDrop(dropped));
    }
    offer(action, worth > -Infinity ? worth : value(after));
  }
  return best;
};
