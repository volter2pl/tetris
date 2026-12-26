"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { clsx } from "clsx";
import { Label } from "@/components/ui/Hud";
import { TETROMINOES } from "@/lib/tetris/constants";
import type { TetrominoKey } from "@/lib/tetris/types";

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

export const TETRIS_CONTROLS: [string[], string][] = [
  [["←", "→"], "ruch"],
  [["↑", "X"], "obrót"],
  [["Z"], "obrót wstecz"],
  [["↓"], "szybciej"],
  [["Spacja"], "zrzut"],
  [["C", "Shift"], "schowek"],
  [["Esc"], "pauza"],
];
