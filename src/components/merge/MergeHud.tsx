"use client";

import { motion } from "framer-motion";
import { clsx } from "clsx";
import { AnimatedNumber, Keycap } from "@/components/ui/Hud";
import { tileLabel } from "@/lib/merge/engine";
import type { Booster } from "@/lib/merge/types";
import { canUse, priceOf, useMergeStore } from "@/store/mergeStore";
import { tileColor } from "./board";

export const MERGE_CONTROLS: [string[], string][] = [
  [["←", "→"], "kolumna"],
  [["↓", "Spacja"], "zrzut"],
  [["1", "–", "5"], "do kolumny"],
  [["Esc"], "pauza"],
];

export const BOOSTER_NAMES: Record<Booster, string> = { hammer: "Młotek", swap: "Zamiana" };
const BOOSTER_KEYS: Record<Booster, string> = { hammer: "M", swap: "Z" };
const BOOSTER_NOTES: Record<Booster, string> = { hammer: "Rozbija wybrany klocek", swap: "Zamienia miejscami dwa klocki" };

/** A numbered block drawn in CSS, matching the 3D one. */
export const MiniTile = ({ exp, size }: { exp: number; size: number }) => {
  const color = tileColor(exp);
  const label = tileLabel(exp);
  return (
    <motion.div
      key={exp}
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
      className="flex shrink-0 items-center justify-center font-mono font-bold text-white"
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
    {booster === "hammer" ? (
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
  const aim = useMergeStore((s) => s.aim);
  return (
    <button
      type="button"
      // The keyboard goes on playing after a click, instead of pressing the button again.
      onClick={(event) => {
        event.currentTarget.blur();
        aim(booster);
      }}
      disabled={!playing || !usable}
      aria-pressed={active}
      title={BOOSTER_NOTES[booster]}
      className={clsx(
        "pointer-events-auto flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70",
        active ? "border-amber-200/80 bg-amber-300/20 text-white" : "border-white/10 bg-white/[0.05] text-white/85 enabled:hover:bg-white/10",
        "disabled:text-white/35",
      )}
    >
      <BoosterIcon booster={booster} />
      <span className="flex-1">
        <span className="block text-[13px] font-medium leading-tight">{BOOSTER_NAMES[booster]}</span>
        <span className={clsx("mt-1 flex items-center gap-1 font-mono text-xs font-semibold", usable ? "text-amber-200" : "opacity-80")}>
          <CoinIcon size={12} />
          {price}
        </span>
      </span>
      {!compact && <Keycap>{BOOSTER_KEYS[booster]}</Keycap>}
    </button>
  );
};
