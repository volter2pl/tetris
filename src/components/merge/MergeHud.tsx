"use client";

import { motion } from "framer-motion";
import { clsx } from "clsx";
import { AnimatedNumber, Keycap } from "@/components/ui/Hud";
import { spawnRange } from "@/lib/merge/economy";
import { tileLabel } from "@/lib/merge/engine";
import type { Booster } from "@/lib/merge/types";
import { canUse, priceOf, useMergeStore } from "@/store/mergeStore";
import { OUTGROWN_COLOR, tileColor } from "./board";

export const MERGE_CONTROLS: [string[], string][] = [
  [["←", "→"], "kolumna"],
  [["↓", "Spacja"], "zrzut"],
  [["1", "–", "5"], "do kolumny"],
  [["Esc"], "pauza"],
];

export const BOOSTER_NAMES: Record<Booster, string> = { hammer: "Młotek", swap: "Zamiana", undo: "Cofnij" };
const BOOSTER_KEYS: Record<Booster, string> = { hammer: "M", swap: "Z", undo: "C" };
const BOOSTER_NOTES: Record<Booster, string> = { hammer: "Rozbija wybrany klocek", swap: "Zamienia miejscami dwa klocki", undo: "Cofa ostatni ruch" };

/** A numbered block drawn in CSS, matching the 3D one. */
export const MiniTile = ({ exp, size, outgrown = false }: { exp: number; size: number; outgrown?: boolean }) => {
  const color = outgrown ? OUTGROWN_COLOR : tileColor(exp);
  const label = tileLabel(exp);
  return (
    <motion.div
      key={exp}
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
      className="flex shrink-0 items-center justify-center font-mono font-bold text-white transition-[width,height,font-size] duration-200"
      style={{
        width: size,
        height: size,
        fontSize: size * ([0.56, 0.56, 0.5, 0.4, 0.32, 0.27][label.length] ?? 0.27),
        borderRadius: size * 0.2,
        background: `linear-gradient(145deg, color-mix(in srgb, ${color} 70%, #fff) 0%, ${color} 42%, color-mix(in srgb, ${color} 65%, #000) 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.5), 0 0 ${size * 0.5}px color-mix(in srgb, ${color} 45%, transparent)`,
      }}
    >
      {label}
    </motion.div>
  );
};

const DEALT_GAP = 4;

/** All numbers that can be dealt now, small, with the next one big among them. Always `width` wide. */
export const DealtTiles = ({ width, nextSize }: { width: number; nextSize: number }) => {
  const nextExp = useMergeStore((s) => s.nextExp);
  const bestExp = useMergeStore((s) => s.bestExp);
  const { min, max } = spawnRange(bestExp);
  const exps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  // Drawn before the range moved up, so it may have dropped out of it.
  if (nextExp < min) exps.unshift(nextExp);
  const size = Math.floor((width - nextSize - DEALT_GAP * (exps.length - 1)) / (exps.length - 1));
  return (
    <div
      role="img"
      aria-label={`Następny: ${tileLabel(nextExp)}. Losowane: ${exps.map(tileLabel).join(", ")}`}
      className="flex shrink-0 items-center justify-between"
      style={{ width, height: nextSize }}
    >
      {exps.map((exp) => (
        <div key={exp} className={clsx("transition-opacity duration-200", exp !== nextExp && "opacity-60")}>
          <MiniTile exp={exp} size={exp === nextExp ? nextSize : size} outgrown={exp < min} />
        </div>
      ))}
    </div>
  );
};

export const CoinIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" aria-hidden>
    <circle cx="12" cy="12" r="10" fill="#ffc83d" />
    <circle cx="12" cy="12" r="7" fill="none" stroke="#b87500" strokeWidth="1.8" />
  </svg>
);

export const Coins = ({ className }: { className?: string }) => {
  const coins = useMergeStore((s) => s.coins);
  return (
    <span className={clsx("inline-flex items-center gap-1.5 font-mono font-semibold text-amber-200", className)}>
      <CoinIcon />
      <AnimatedNumber value={coins} />
      <span className="sr-only">monet</span>
    </span>
  );
};

const BoosterIcon = ({ booster }: { booster: Booster }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
    {booster === "undo" ? (
      <path d="M8 4 4 8l4 4M4 8h10a6 6 0 0 1 0 12H8" />
    ) : booster === "hammer" ? (
      <>
        <path d="m13 11-8.5 8.5a1.8 1.8 0 0 1-2.5-2.5L10.5 8.5" />
        <path d="m9 7 5-4.5 7.5 7.5L17 15z" />
      </>
    ) : (
      <>
        <path d="M4 8h15m-4-4 4 4-4 4" />
        <path d="M20 16H5m4 4-4-4 4-4" />
      </>
    )}
  </svg>
);

export const BoosterButton = ({ booster, compact = false }: { booster: Booster; compact?: boolean }) => {
  const price = useMergeStore((s) => priceOf(s, booster));
  const usable = useMergeStore((s) => canUse(s, booster));
  const active = useMergeStore((s) => s.aiming === booster);
  const playing = useMergeStore((s) => s.phase === "playing");
  // The waiting block fits nowhere: point at whatever can still help.
  const calling = useMergeStore((s) => s.phase === "playing" && s.stage === "idle" && s.stuck && !s.aiming && canUse(s, booster));
  const aim = useMergeStore((s) => s.aim);
  const undo = useMergeStore((s) => s.undo);
  return (
    <button
      type="button"
      // The keyboard goes on playing after a click, instead of pressing the button again.
      onClick={(event) => {
        event.currentTarget.blur();
        if (booster === "undo") undo();
        else aim(booster);
      }}
      disabled={!playing || !usable}
      aria-pressed={booster === "undo" ? undefined : active}
      title={BOOSTER_NOTES[booster]}
      className={clsx(
        "pointer-events-auto flex w-full items-center rounded-2xl border py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70",
        compact ? "gap-2 px-2.5" : "gap-3 px-4",
        active ? "border-amber-200/80 bg-amber-300/20 text-white" : "border-white/10 bg-white/[0.05] text-white/85 enabled:hover:bg-white/10",
        calling && "booster-calling",
        "disabled:text-white/35",
      )}
    >
      <BoosterIcon booster={booster} />
      <span className="flex-1">
        <span className="block text-[13px] font-medium leading-tight">{BOOSTER_NAMES[booster]}</span>
        <span className={clsx("mt-1 flex items-center gap-1 font-mono text-xs font-semibold", usable ? "text-amber-200" : "opacity-80")}>
          {price > 0 ? (
            <>
              <CoinIcon size={12} />
              {price}
            </>
          ) : (
            "gratis"
          )}
        </span>
      </span>
      {!compact && <Keycap>{BOOSTER_KEYS[booster]}</Keycap>}
    </button>
  );
};
