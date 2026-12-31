"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { animate, motion } from "framer-motion";
import { clsx } from "clsx";

export const Panel = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) => (
  <div className={clsx("hud-panel rounded-[20px]", className)} style={style}>
    {children}
  </div>
);

export const Label = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={clsx("text-[10px] font-medium uppercase tracking-[0.34em] text-white/45", className)}>{children}</p>
);

const LARGE_UNITS = ["mld", "bln", "bld", "trn"];
const toSuperscript = (n: number) => [...String(n)].map((digit) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]).join("");

/** In full up to ten billion; bigger ones, which mostly the Merge bot gets to, would not fit. */
export const formatScore = (value: number) => {
  if (value < 1e10) return Math.round(value).toLocaleString("pl-PL");
  const power = Math.floor(Math.log10(value) / 3);
  const unit = LARGE_UNITS[power - 3];
  if (unit) return `${(value / 1000 ** power).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} ${unit}`;
  const digits = Math.floor(Math.log10(value));
  return `${(value / 10 ** digits).toLocaleString("pl-PL", { maximumFractionDigits: 2 })}·10${toSuperscript(digits)}`;
};

export const AnimatedNumber = ({ value, className }: { value: number; className?: string }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useEffect(() => {
    const controls = animate(shown.current, value, {
      duration: Math.min(0.9, 0.25 + Math.abs(value - shown.current) / 4000),
      ease: "easeOut",
      onUpdate: (v) => {
        shown.current = v;
        if (ref.current) ref.current.textContent = formatScore(v);
      },
    });
    return () => controls.stop();
  }, [value]);
  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      {formatScore(value)}
    </span>
  );
};

export const Keycap = ({ children, wide }: { children: ReactNode; wide?: boolean }) => (
  <kbd
    className={clsx(
      "inline-flex h-6 items-center justify-center rounded-md border border-white/15 bg-white/[0.06] px-1.5 font-mono text-[10px] text-white/75 shadow-[inset_0_-2px_0_rgba(255,255,255,0.06)]",
      wide ? "min-w-[52px]" : "min-w-6",
    )}
  >
    {children}
  </kbd>
);

/** Pairs of keys and what they do. */
export const ControlsList = ({ controls }: { controls: [keys: string[], label: string][] }) => (
  <ul className="space-y-2 text-[11px] text-white/55">
    {controls.map(([keys, label]) => (
      <li key={label} className="flex items-center justify-between gap-3">
        <span className="flex gap-1">
          {keys.map((k) => (
            <Keycap key={k} wide={k.length > 2}>
              {k}
            </Keycap>
          ))}
        </span>
        <span>{label}</span>
      </li>
    ))}
  </ul>
);

export const IconButton = ({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className="hud-panel flex h-10 w-10 items-center justify-center rounded-full text-white/70 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
  >
    {children}
  </button>
);

export const SoundIcon = ({ muted }: { muted: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 5 6 9H3v6h3l5 4z" />
    {muted ? (
      <>
        <path d="m16 9 5 6" />
        <path d="m21 9-5 6" />
      </>
    ) : (
      <>
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </>
    )}
  </svg>
);

export const SettingsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="2.6" />
    <circle cx="8" cy="17" r="2.6" />
  </svg>
);

export const PauseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="5" width="4" height="14" rx="1.2" />
    <rect x="14" y="5" width="4" height="14" rx="1.2" />
  </svg>
);

export const PrimaryButton = ({
  onClick,
  children,
  variant = "classic",
  className,
}: {
  onClick: () => void;
  children: ReactNode;
  variant?: "classic" | "relax" | "merge";
  className?: string;
}) => (
  <motion.button
    type="button"
    onClick={onClick}
    whileHover={{ scale: 1.03 }}
    whileTap={{ scale: 0.97 }}
    className={clsx(
      `${variant === "classic" ? "primary" : variant}-button`,
      "relative rounded-full px-9 py-3.5 text-sm font-semibold uppercase tracking-[0.3em] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200",
      className,
    )}
  >
    {children}
  </motion.button>
);

export const GhostButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className="rounded-full border border-white/15 px-6 py-3 text-xs uppercase tracking-[0.3em] text-white/70 transition hover:border-white/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
  >
    {children}
  </button>
);

const LOGO_LETTERS = [
  { letter: "L", color: "#3ee8ff", glow: "#9ff6ff" },
  { letter: "U", color: "#b86bff", glow: "#dcb8ff" },
  { letter: "M", color: "#ff4d7d", glow: "#ffa3bd" },
  { letter: "E", color: "#ff9636", glow: "#ffc98f" },
  { letter: "N", color: "#3dffa2", glow: "#a5ffd5" },
];

/** LUMEN, with the name of the game underneath. */
export const Logo = ({ game, size = "lg" }: { game: string; size?: "lg" | "sm" }) => {
  return (
    <div className="flex flex-col items-center">
      <div className={clsx("flex font-semibold", size === "lg" ? "gap-2 text-6xl sm:text-7xl" : "gap-1 text-2xl")}>
        {LOGO_LETTERS.map(({ letter, color, glow }, i) => (
          <motion.span
            key={letter}
            initial={{ opacity: 0, y: -40, rotate: -12 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ delay: 0.1 + i * 0.08, type: "spring", stiffness: 260, damping: 16 }}
            style={{
              color: glow,
              textShadow: `0 0 18px ${color}, 0 0 48px ${color}88`,
            }}
          >
            {letter}
          </motion.span>
        ))}
      </div>
      <motion.p
        initial={{ opacity: 0, letterSpacing: "0.2em" }}
        animate={{ opacity: 1, letterSpacing: "1.1em" }}
        transition={{ delay: 0.6, duration: 1.2, ease: "easeOut" }}
        className={clsx("mr-[-1.1em] font-mono uppercase text-white/60", size === "lg" ? "mt-3 text-xs" : "mt-1 text-[8px]")}
      >
        {game}
      </motion.p>
    </div>
  );
};

/** `preview` leaves the scene behind it clear instead of blurred. */
export const Overlay = ({ children, preview = false }: { children: ReactNode; preview?: boolean }) => (
  <motion.div
    className={clsx("absolute inset-0 z-30 flex items-center justify-center px-6", !preview && "overlay-veil")}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.35 }}
    data-no-gesture
  >
    <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ type: "spring", stiffness: 200, damping: 24 }} className="flex flex-col items-center text-center">
      {children}
    </motion.div>
  </motion.div>
);

/**
 * The best score, kept in this browser under `key`; every game has its own. When the game goes on
 * after its end because the last move was taken back (`undone`), the record it set is taken back too.
 */
export const useBestScore = (key: string, score: number, over: boolean, undone = false) => {
  const [best, setBest] = useState(() => (typeof window === "undefined" ? 0 : Number(window.localStorage.getItem(key) ?? 0)));
  const [result, setResult] = useState({ over, isRecord: false, previousBest: best });
  // Settle the record the moment the game ends (state adjusted during render, not in an effect).
  if (result.over !== over) {
    const isRecord = over && score > best && score > 0;
    if (isRecord) setBest(score);
    else if (!over && undone && result.isRecord) setBest(result.previousBest);
    setResult({ over, isRecord, previousBest: best });
  }
  useEffect(() => {
    window.localStorage.setItem(key, String(best));
  }, [key, best]);
  return { best, isRecord: result.isRecord };
};
