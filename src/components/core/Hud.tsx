"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { animate, motion } from "framer-motion";
import { clsx } from "clsx";
import { TETROMINOES } from "@/lib/tetris/constants";
import type { TetrominoKey } from "@/lib/tetris/types";

export const Panel = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) => (
  <div className={clsx("hud-panel rounded-[20px]", className)} style={style}>
    {children}
  </div>
);

export const Label = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={clsx("text-[10px] font-medium uppercase tracking-[0.34em] text-white/45", className)}>{children}</p>
);

/** A single gem-like block drawn in CSS, matching the 3D material's look. */
const Gem = ({ type, size }: { type: TetrominoKey; size: number }) => {
  const { color, glow } = TETROMINOES[type];
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: `linear-gradient(145deg, ${glow} 0%, ${color} 42%, color-mix(in srgb, ${color} 55%, #000) 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -${size * 0.14}px ${size * 0.25}px rgba(0,0,0,0.25), 0 0 ${size * 0.8}px color-mix(in srgb, ${color} 45%, transparent)`,
      }}
    />
  );
};

export const MiniPiece = ({ type, size = 18, dimmed = false }: { type: TetrominoKey | null; size?: number; dimmed?: boolean }) => {
  const cells = useMemo(() => {
    if (!type) return null;
    const matrix = TETROMINOES[type].rotations[0];
    const rows = matrix.map((row, r) => ({ row, r })).filter(({ row }) => row.some(Boolean));
    const cols = matrix[0].map((_, c) => c).filter((c) => matrix.some((row) => row[c]));
    return rows.map(({ row }) => cols.map((c) => row[c]));
  }, [type]);
  const gap = Math.max(2, Math.round(size * 0.1));
  return (
    <div className="flex items-center justify-center" style={{ width: size * 4 + gap * 3, height: size * 2 + gap }}>
      {cells && type && (
        <motion.div
          key={type}
          initial={{ opacity: 0, scale: 0.6, y: 6, filter: "grayscale(0)" }}
          animate={{ opacity: dimmed ? 0.3 : 1, scale: 1, y: 0, filter: dimmed ? "grayscale(0.9)" : "grayscale(0)" }}
          transition={{ type: "spring", stiffness: 420, damping: 26 }}
          className="flex flex-col"
          style={{ gap }}
        >
          {cells.map((row, r) => (
            <div key={r} className="flex" style={{ gap }}>
              {row.map((v, c) => (v ? <Gem key={c} type={type} size={size} /> : <div key={c} style={{ width: size, height: size }} />))}
            </div>
          ))}
        </motion.div>
      )}
    </div>
  );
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
        if (ref.current) ref.current.textContent = Math.round(v).toLocaleString("pl-PL");
      },
    });
    return () => controls.stop();
  }, [value]);
  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      {value.toLocaleString("pl-PL")}
    </span>
  );
};

/** Share of the current level already cleared: every 10 lines is a level. */
export const levelProgress = (lines: number) => (lines % 10) / 10;

/** Level with progress to the next one; relax mode never levels up, so it shows the level alone. */
export const LevelMeter = ({ level, lines, showProgress = true }: { level: number; lines: number; showProgress?: boolean }) => {
  const progress = levelProgress(lines);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <Label>Poziom</Label>
        {showProgress && <span className="font-mono text-[10px] tracking-[0.2em] text-white/40">{lines % 10}/10</span>}
      </div>
      <motion.p key={level} initial={{ scale: 1.4, color: "#9ff6ff" }} animate={{ scale: 1, color: "#ffffff" }} className="mt-1 origin-left font-mono text-3xl font-semibold">
        {level}
      </motion.p>
      {showProgress && <div className="mt-2 h-[5px] overflow-hidden rounded-full bg-white/8">
        <motion.div
          className="h-full rounded-full"
          style={{ background: "linear-gradient(90deg, #3ee8ff, #b86bff, #ff4d7d)" }}
          animate={{ width: `${Math.max(3, progress * 100)}%` }}
          transition={{ type: "spring", stiffness: 140, damping: 22 }}
        />
      </div>}
    </div>
  );
};

/** The relax mode label, shown where the score would be. */
export const RelaxBadge = ({ className }: { className?: string }) => (
  <span className={clsx("relax-text font-semibold uppercase", className)}>Relaks</span>
);

/** ‹ POZIOM 3 › — picks the level relax mode plays at. */
export const LevelStepper = ({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (level: number) => void }) => {
  const arrow =
    "flex h-9 w-9 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70";
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Poziom w trybie relaks">
      <button type="button" className={arrow} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Wolniej">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <p className="min-w-[112px] text-center font-mono text-[11px] tracking-[0.3em] text-white/60" aria-live="polite">
        POZIOM <span className="text-base font-semibold tracking-normal text-white">{value}</span>
      </p>
      <button type="button" className={arrow} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Szybciej">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
    </div>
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

export const ControlsList = () => (
  <ul className="space-y-2 text-[11px] text-white/55">
    {[
      [["←", "→"], "ruch"],
      [["↑", "X"], "obrót"],
      [["Z"], "obrót wstecz"],
      [["↓"], "szybciej"],
      [["Spacja"], "zrzut"],
      [["C", "Shift"], "schowek"],
      [["Esc"], "pauza"],
    ].map(([keys, label]) => (
      <li key={label as string} className="flex items-center justify-between gap-3">
        <span className="flex gap-1">
          {(keys as string[]).map((k) => (
            <Keycap key={k} wide={k.length > 2}>
              {k}
            </Keycap>
          ))}
        </span>
        <span>{label as string}</span>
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
  variant?: "classic" | "relax";
  className?: string;
}) => (
  <motion.button
    type="button"
    onClick={onClick}
    whileHover={{ scale: 1.03 }}
    whileTap={{ scale: 0.97 }}
    className={clsx(
      variant === "relax" ? "relax-button" : "primary-button",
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

export const Logo = ({ size = "lg" }: { size?: "lg" | "sm" }) => {
  const letters = ["L", "U", "M", "E", "N"];
  const colors: TetrominoKey[] = ["I", "T", "Z", "L", "S"];
  return (
    <div className="flex flex-col items-center">
      <div className={clsx("flex font-semibold", size === "lg" ? "gap-2 text-6xl sm:text-7xl" : "gap-1 text-2xl")}>
        {letters.map((letter, i) => (
          <motion.span
            key={letter}
            initial={{ opacity: 0, y: -40, rotate: -12 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ delay: 0.1 + i * 0.08, type: "spring", stiffness: 260, damping: 16 }}
            style={{
              color: TETROMINOES[colors[i]].glow,
              textShadow: `0 0 18px ${TETROMINOES[colors[i]].color}, 0 0 48px ${TETROMINOES[colors[i]].color}88`,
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
        Tetris
      </motion.p>
    </div>
  );
};

const BEST_KEY = "lumen-best";

export const useBestScore = (score: number, over: boolean) => {
  const [best, setBest] = useState(() => (typeof window === "undefined" ? 0 : Number(window.localStorage.getItem(BEST_KEY) ?? 0)));
  const [result, setResult] = useState({ over, isRecord: false });
  // Settle the record the moment the game ends (state adjusted during render, not in an effect).
  if (result.over !== over) {
    const isRecord = over && score > best && score > 0;
    if (isRecord) setBest(score);
    setResult({ over, isRecord });
  }
  useEffect(() => {
    if (best > 0) window.localStorage.setItem(BEST_KEY, String(best));
  }, [best]);
  return { best, isRecord: result.isRecord };
};
