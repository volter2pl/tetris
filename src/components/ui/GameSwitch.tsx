"use client";

import Link from "next/link";
import { clsx } from "clsx";
import { IconButton, SettingsIcon } from "./Hud";

const GAMES = [
  { id: "tetris", href: "/", name: "Tetris" },
  { id: "merge", href: "/merge", name: "Merge" },
] as const;

/**
 * Picks the game on the start screen. Each game is a page of its own, so only one is ever loaded.
 * The settings next to it are shared by both.
 */
export const GameSwitch = ({ current, onSettings }: { current: (typeof GAMES)[number]["id"]; onSettings: () => void }) => (
  <div className="mb-10 flex items-center gap-2">
    <nav aria-label="Wybór gry" className="hud-panel flex gap-1 rounded-full p-1">
      {GAMES.map(({ id, href, name }) => (
        <Link
          key={id}
          href={href}
          // Switching games is not a step in history: Back leaves the app instead of flipping between them.
          replace
          aria-current={id === current ? "page" : undefined}
          className={clsx(
            "rounded-full px-6 py-2.5 text-xs font-medium uppercase tracking-[0.24em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70",
            id === current ? "bg-white/15 text-white" : "text-white/50 hover:text-white",
          )}
        >
          {name}
        </Link>
      ))}
    </nav>
    <IconButton onClick={onSettings} label="Obraz i bateria">
      <SettingsIcon />
    </IconButton>
  </div>
);
