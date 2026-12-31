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

const BoosterIcon = ({ booster }: { booster: Booster | "bot" }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
    {booster === "bot" ? (
      <>
        <rect x="4" y="8" width="16" height="11" rx="3" />
        <path d="M12 8V4M9 13v1.5M15 13v1.5M2 12.5v2M22 12.5v2" />
      </>
    ) : booster === "undo" ? (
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

const ToolButton = ({
  icon,
  name,
  note,
  keycap,
  price = 0,
  disabled,
  pressed,
  calling = false,
  uses,
  compact,
  onClick,
}: {
  icon: Booster | "bot";
  name: string;
  note: string;
  keycap: string;
  price?: number;
  disabled: boolean;
  /** Only for a tool that stays on until a block is picked. */
  pressed?: boolean;
  calling?: boolean;
  /** How many times it has been used; shown in a demo. */
  uses?: number;
  compact: boolean;
  /** Without it the button only shows what the bot does. */
  onClick?: () => void;
}) => (
  <button
    type="button"
    // The keyboard goes on playing after a click, instead of pressing the button again.
    onClick={(event) => {
      event.currentTarget.blur();
      onClick?.();
    }}
    disabled={disabled || !onClick}
    aria-pressed={pressed}
    title={note}
    className={clsx(
      onClick && "pointer-events-auto",
      "flex rounded-2xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70",
      // Four tools share the width of a phone.
      compact ? "min-w-0 flex-1 flex-col items-center gap-1 px-1 py-2 text-center" : "w-full items-center gap-3 px-4 py-2 text-left",
      pressed ? "border-amber-200/80 bg-amber-300/20 text-white" : "border-white/10 bg-white/[0.05] text-white/85 enabled:hover:bg-white/10",
      calling && "booster-calling",
      disabled && !pressed && "text-white/35",
    )}
  >
    <BoosterIcon booster={icon} />
    <span className={clsx(!compact && "flex-1")}>
      <span className={clsx("block font-medium leading-tight", compact ? "text-xs" : "text-[13px]")}>
        {name}
        {!!uses && <span className="ml-1 font-mono text-white/60">×{uses}</span>}
      </span>
      <span className={clsx("mt-1 flex items-center gap-1 font-mono text-xs font-semibold leading-none", compact && "justify-center", disabled && !pressed ? "opacity-80" : "text-amber-200")}>
        {price > 0 ? (
          <>
            <CoinIcon size={12} />
            {/* Jumps when a use makes it dearer. */}
            <motion.span key={price} className="inline-block" initial={{ scale: 1.9 }} animate={{ scale: 1 }} transition={{ duration: 0.7 }}>
              {price}
            </motion.span>
          </>
        ) : (
          "gratis"
        )}
      </span>
    </span>
    {!compact && onClick && <Keycap>{keycap}</Keycap>}
  </button>
);

export const BoosterButton = ({ booster, compact = false }: { booster: Booster; compact?: boolean }) => {
  const price = useMergeStore((s) => priceOf(s, booster));
  const usable = useMergeStore((s) => canUse(s, booster));
  const active = useMergeStore((s) => s.aiming === booster);
  const playing = useMergeStore((s) => s.phase === "playing");
  // The waiting block fits nowhere: point at whatever can still help.
  const calling = useMergeStore((s) => s.phase === "playing" && s.stage === "idle" && s.stuck && !s.aiming && canUse(s, booster));
  const demo = useMergeStore((s) => s.demo);
  const uses = useMergeStore((s) => s.used[booster]);
  const aim = useMergeStore((s) => s.aim);
  const undo = useMergeStore((s) => s.undo);
  return (
    <ToolButton
      icon={booster}
      name={BOOSTER_NAMES[booster]}
      note={BOOSTER_NOTES[booster]}
      keycap={BOOSTER_KEYS[booster]}
      price={price}
      disabled={!playing || !usable}
      pressed={booster === "undo" ? undefined : active}
      calling={calling}
      compact={compact}
      uses={demo ? uses : undefined}
      onClick={demo ? undefined : () => (booster === "undo" ? undo() : aim(booster))}
    />
  );
};

/** Lets the neural network make one move. */
export const BotButton = ({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) => {
  const playing = useMergeStore((s) => s.phase === "playing");
  return <ToolButton icon="bot" name="Autoruch" note="Sieć neuronowa wykonuje jeden ruch" keycap="B" disabled={!playing} compact={compact} onClick={onClick} />;
};
