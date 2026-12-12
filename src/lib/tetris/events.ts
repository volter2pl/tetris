export type GameEvent =
  | { type: "move" }
  | { type: "rotate" }
  | { type: "hold" }
  | { type: "lock" }
  | { type: "hardDrop"; distance: number }
  | { type: "clear"; rows: number; combo: number }
  | { type: "levelUp"; level: number }
  | { type: "gameOver" }
  | { type: "windClear" }
  | { type: "start" };

type Listener = (event: GameEvent) => void;

const listeners = new Set<Listener>();

export const onGameEvent = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const emitGameEvent = (event: GameEvent) => {
  listeners.forEach((listener) => listener(event));
};
