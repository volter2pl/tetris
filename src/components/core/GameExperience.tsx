"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useGameLoop } from "@/hooks/useGameLoop";
import { useKeyboardControls } from "@/hooks/useKeyboardControls";
import { useTouchControls } from "@/hooks/useTouchControls";
import { useImmersiveAudio } from "@/hooks/useImmersiveAudio";
import { useTetrisStore } from "@/store/tetrisStore";
import { CLEAR_LABELS, HIDDEN_ROWS } from "@/lib/tetris/constants";
import { computeLayout, SIDE_PANEL_GAP, SIDE_PANEL_WIDTH, type WellLayout } from "@/lib/layout";
import { registerServiceWorker } from "@/lib/pwa/register-sw";
import type { LineClearEffect } from "@/lib/tetris/types";
import {
  AnimatedNumber,
  ControlsList,
  GhostButton,
  IconButton,
  Keycap,
  Label,
  LevelMeter,
  Logo,
  MiniPiece,
  Panel,
  PauseIcon,
  PrimaryButton,
  SoundIcon,
  useBestScore,
} from "./Hud";

const NeonStage = dynamic(() => import("@/components/canvas/NeonStage").then((mod) => mod.NeonStage), { ssr: false });

const useLayout = () => {
  const [layout, setLayout] = useState<WellLayout | null>(null);
  useEffect(() => {
    const update = () => setLayout(computeLayout(window.innerWidth, window.innerHeight));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return layout;
};

/* ------------------------------------------------------------------------------------------------
 * Side panels (desktop) and top bar (compact)
 * ---------------------------------------------------------------------------------------------- */

const LeftPanel = ({ layout, best }: { layout: WellLayout; best: number }) => {
  const hold = useTetrisStore((s) => s.hold);
  const canHold = useTetrisStore((s) => s.canHold);
  const stats = useTetrisStore((s) => s.stats);
  return (
    <div
      className="pointer-events-none absolute flex flex-col gap-4"
      style={{
        left: layout.centerX - layout.width / 2 - SIDE_PANEL_GAP - SIDE_PANEL_WIDTH,
        top: layout.centerY - layout.height / 2,
        width: SIDE_PANEL_WIDTH,
        height: layout.height,
      }}
    >
      <Panel className="p-5">
        <div className="flex items-center justify-between">
          <Label>Schowek</Label>
          <span className="flex gap-1">
            <Keycap>C</Keycap>
            <Keycap wide>Shift</Keycap>
          </span>
        </div>
        <div className="mt-4 flex h-16 items-center justify-center">
          <MiniPiece type={hold} size={22} dimmed={!canHold} />
        </div>
        <p className="mt-3 text-center text-[11px] leading-snug text-white/45">
          {!hold
            ? "Odłóż bieżący klocek na później"
            : canHold
              ? "Naciśnij, by zamienić z bieżącym"
              : "Wymiana po położeniu klocka"}
        </p>
      </Panel>
      <div className="flex-1" />
      <Panel className="space-y-5 p-5">
        <div>
          <Label>Wynik</Label>
          <AnimatedNumber value={stats.score} className="mt-1 block font-mono text-[34px] font-semibold leading-none text-white" />
          <p className="mt-2 font-mono text-[10px] tracking-[0.2em] text-white/35">REKORD {Math.max(best, stats.score).toLocaleString("pl-PL")}</p>
        </div>
        <LevelMeter level={stats.level} lines={stats.lines} />
        <div className="flex items-end justify-between">
          <div>
            <Label>Linie</Label>
            <p className="mt-1 font-mono text-2xl font-semibold text-white">{stats.lines}</p>
          </div>
          <AnimatePresence>
            {stats.combo > 1 && (
              <motion.div
                key={stats.combo}
                initial={{ scale: 1.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
                className="rounded-full bg-gradient-to-r from-cyan-400/25 to-fuchsia-500/25 px-3 py-1 font-mono text-xs font-semibold text-cyan-100"
              >
                COMBO ×{stats.combo}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Panel>
    </div>
  );
};

const RightPanel = ({ layout, muted, onToggleMute, onPause }: { layout: WellLayout; muted: boolean; onToggleMute: () => void; onPause: () => void }) => {
  const queue = useTetrisStore((s) => s.queue);
  const phase = useTetrisStore((s) => s.phase);
  return (
    <div
      className="pointer-events-none absolute flex flex-col gap-4"
      style={{
        left: layout.centerX + layout.width / 2 + SIDE_PANEL_GAP,
        top: layout.centerY - layout.height / 2,
        width: SIDE_PANEL_WIDTH,
        height: layout.height,
      }}
    >
      <Panel className="p-5">
        <Label>Następne</Label>
        <div className="mt-4 flex flex-col items-center gap-5">
          {queue.slice(0, 5).map((type, i) => (
            <motion.div key={`${i}-${type}`} layout style={{ opacity: 1 - i * 0.14 }}>
              <MiniPiece type={type} size={i === 0 ? 22 : 15} />
            </motion.div>
          ))}
        </div>
      </Panel>
      <div className="flex-1" />
      <Panel className="p-5">
        <ControlsList />
      </Panel>
      <div className="pointer-events-auto flex justify-end gap-2">
        {phase === "playing" && (
          <IconButton onClick={onPause} label="Pauza">
            <PauseIcon />
          </IconButton>
        )}
        <IconButton onClick={onToggleMute} label={muted ? "Włącz dźwięk" : "Wycisz"}>
          <SoundIcon muted={muted} />
        </IconButton>
      </div>
    </div>
  );
};

const TopBar = ({ layout, muted, onToggleMute, onPause }: { layout: WellLayout; muted: boolean; onToggleMute: () => void; onPause: () => void }) => {
  const hold = useTetrisStore((s) => s.hold);
  const canHold = useTetrisStore((s) => s.canHold);
  const queue = useTetrisStore((s) => s.queue);
  const stats = useTetrisStore((s) => s.stats);
  const phase = useTetrisStore((s) => s.phase);
  const width = Math.min(layout.viewportWidth - 16, Math.max(layout.width + 40, 340));
  return (
    <div className="absolute left-1/2 top-2 -translate-x-1/2" style={{ width }}>
      <Panel className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex flex-col items-center gap-1">
          <Label className="text-[8px]">Schowek</Label>
          <MiniPiece type={hold} size={10} dimmed={!canHold} />
        </div>
        <div className="text-center">
          <AnimatedNumber value={stats.score} className="block font-mono text-2xl font-semibold leading-none text-white" />
          <p className="mt-1.5 font-mono text-[9px] tracking-[0.25em] text-white/45">
            POZ {stats.level} · LINIE {stats.lines}
            {stats.combo > 1 ? ` · ×${stats.combo}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <Label className="text-[8px]">Następne</Label>
          <MiniPiece type={queue[0] ?? null} size={10} />
          <div className="opacity-50">
            <MiniPiece type={queue[1] ?? null} size={7} />
          </div>
        </div>
      </Panel>
      <div className="mt-2 flex justify-end gap-2">
        {phase === "playing" && (
          <IconButton onClick={onPause} label="Pauza">
            <PauseIcon />
          </IconButton>
        )}
        <IconButton onClick={onToggleMute} label={muted ? "Włącz dźwięk" : "Wycisz"}>
          <SoundIcon muted={muted} />
        </IconButton>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Moments: clear call-outs, level-ups, countdown
 * ---------------------------------------------------------------------------------------------- */

const ClearCallout = ({ effect, layout }: { effect: LineClearEffect | null; layout: WellLayout }) => {
  if (!effect) return null;
  const rows = effect.rows.length;
  const tetris = rows === 4;
  const lowest = Math.max(...effect.rows);
  const y = layout.centerY - layout.height / 2 + (lowest - HIDDEN_ROWS + 0.5) * layout.unit - (rows * layout.unit) / 2;
  return (
    <AnimatePresence>
      <motion.div
        key={effect.id}
        className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        style={{ left: layout.centerX, top: Math.max(layout.centerY - layout.height / 2 + 60, y) }}
        initial={{ opacity: 0, scale: 0.5, y: 0 }}
        animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1.12, 1, 0.96], y: [0, 0, -10, -40] }}
        transition={{ duration: tetris ? 1.6 : 1.2, times: [0, 0.15, 0.6, 1], ease: "easeOut" }}
      >
        <span
          className={tetris ? "callout-tetris font-semibold uppercase" : "font-semibold uppercase text-white"}
          style={{
            fontSize: tetris ? layout.unit * 1.5 : layout.unit * 0.85,
            letterSpacing: "0.12em",
            textShadow: tetris ? undefined : "0 0 18px rgba(160,230,255,0.9), 0 0 42px rgba(120,160,255,0.6)",
          }}
        >
          {CLEAR_LABELS[rows]}
        </span>
        <span className="font-mono font-semibold text-white/90" style={{ fontSize: layout.unit * 0.5, textShadow: "0 0 12px rgba(0,0,0,0.8)" }}>
          +{effect.points.toLocaleString("pl-PL")}
        </span>
        {effect.combo > 1 && (
          <span className="mt-1 font-mono text-cyan-200" style={{ fontSize: layout.unit * 0.38, letterSpacing: "0.3em" }}>
            COMBO ×{effect.combo}
          </span>
        )}
      </motion.div>
    </AnimatePresence>
  );
};

const LevelUpBanner = ({ level, layout }: { level: number; layout: WellLayout }) => {
  const [shown, setShown] = useState<number | null>(null);
  const [previous, setPrevious] = useState(level);
  if (level !== previous) {
    setPrevious(level);
    if (level > previous) setShown(level);
  }
  useEffect(() => {
    if (shown === null) return;
    const id = window.setTimeout(() => setShown(null), 1800);
    return () => window.clearTimeout(id);
  }, [shown]);
  return (
    <AnimatePresence>
      {shown !== null && (
        <motion.div
          key={shown}
          className="pointer-events-none absolute -translate-x-1/2 text-center"
          style={{ left: layout.centerX, top: layout.centerY - layout.height / 2 + layout.unit * 3 }}
          initial={{ opacity: 0, y: -20, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 10, filter: "blur(8px)" }}
        >
          <p className="text-[11px] uppercase tracking-[0.6em] text-cyan-200/80">Poziom</p>
          <p className="font-mono font-semibold text-white" style={{ fontSize: layout.unit * 1.8, textShadow: "0 0 30px rgba(120,200,255,0.9)" }}>
            {shown}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const Countdown = ({ layout }: { layout: WellLayout }) => {
  const until = useTetrisStore((s) => s.countdownUntil);
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!until) return;
    let raf = 0;
    const step = () => {
      const left = until - performance.now();
      setValue(left > 0 ? Math.ceil(left / 1000) : null);
      if (left > 0) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [until]);
  // The store clears `until` the instant play starts, which also cancels the loop above.
  const shown = until ? value : null;
  return (
    <AnimatePresence>
      {shown !== null && (
        <motion.div
          key={shown}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 font-mono font-bold text-white"
          style={{ left: layout.centerX, top: layout.centerY, fontSize: layout.unit * 4, textShadow: "0 0 40px rgba(110,220,255,0.95), 0 0 90px rgba(190,110,255,0.6)" }}
          initial={{ opacity: 0, scale: 1.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
        >
          {shown}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Full-screen overlays
 * ---------------------------------------------------------------------------------------------- */

const Overlay = ({ children }: { children: ReactNode }) => (
  <motion.div
    className="absolute inset-0 z-30 flex items-center justify-center bg-[#02030c]/55 px-6 backdrop-blur-md"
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

const IntroOverlay = ({ onStart, compact }: { onStart: () => void; compact: boolean }) => (
  <Overlay>
    <Logo />
    <p className="mt-8 max-w-sm text-sm leading-relaxed text-white/60">Światło, szkło i grawitacja. Ułóż linie, a studnia odpowie.</p>
    <div className="mt-9">
      <PrimaryButton onClick={onStart}>Graj</PrimaryButton>
    </div>
    {compact ? (
      <p className="mt-6 max-w-xs text-[11px] leading-relaxed text-white/45">Przesuń w bok – ruch · stuknij – obrót · szybko w dół – zrzut · w górę – schowek</p>
    ) : (
      <p className="mt-6 font-mono text-[10px] tracking-[0.3em] text-white/35">LUB NACIŚNIJ ENTER</p>
    )}
  </Overlay>
);

const PauseOverlay = ({ onResume, onRestart }: { onResume: () => void; onRestart: () => void }) => (
  <Overlay>
    <Logo size="sm" />
    <h2 className="mt-8 text-4xl font-semibold text-white">Pauza</h2>
    <p className="mt-2 text-sm text-white/55">Złap oddech. Światło poczeka.</p>
    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
      <PrimaryButton onClick={onResume}>Wznów</PrimaryButton>
      <GhostButton onClick={onRestart}>Od nowa</GhostButton>
    </div>
  </Overlay>
);

const GameOverOverlay = ({ onRestart, best, isRecord }: { onRestart: () => void; best: number; isRecord: boolean }) => {
  const stats = useTetrisStore((s) => s.stats);
  return (
    <Overlay>
      <p className="text-[11px] uppercase tracking-[0.6em] text-rose-200/80">Koniec gry</p>
      {isRecord && (
        <motion.p initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5, type: "spring" }} className="callout-tetris mt-4 text-lg font-semibold uppercase tracking-[0.3em]">
          Nowy rekord
        </motion.p>
      )}
      <AnimatedNumber value={stats.score} className="mt-3 font-mono text-6xl font-semibold text-white" />
      <div className="mt-8 grid grid-cols-3 gap-3">
        {[
          ["Poziom", stats.level],
          ["Linie", stats.lines],
          ["Rekord", best.toLocaleString("pl-PL")],
        ].map(([label, value]) => (
          <Panel key={label as string} className="min-w-[96px] px-4 py-3">
            <Label>{label}</Label>
            <p className="mt-1 font-mono text-xl font-semibold text-white">{value}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-9">
        <PrimaryButton onClick={onRestart}>Zagraj ponownie</PrimaryButton>
      </div>
    </Overlay>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Root
 * ---------------------------------------------------------------------------------------------- */

export const GameExperience = () => {
  const layout = useLayout();
  const { muted, arm, toggleMute } = useImmersiveAudio();
  const board = useTetrisStore((s) => s.board);
  const active = useTetrisStore((s) => s.active);
  const ghostY = useTetrisStore((s) => s.ghostY);
  const phase = useTetrisStore((s) => s.phase);
  const level = useTetrisStore((s) => s.stats.level);
  const score = useTetrisStore((s) => s.stats.score);
  const recentEffect = useTetrisStore((s) => s.recentEffect);
  const lastDrop = useTetrisStore((s) => s.lastDrop);
  const startGame = useTetrisStore((s) => s.startGame);
  const pauseGame = useTetrisStore((s) => s.pauseGame);
  const resumeGame = useTetrisStore((s) => s.resumeGame);
  const { best, isRecord } = useBestScore(score, phase === "over");

  const start = useCallback(() => {
    void arm();
    startGame();
  }, [arm, startGame]);

  useGameLoop();
  useKeyboardControls(start);
  useTouchControls();

  useEffect(() => {
    registerServiceWorker();
  }, []);

  // Pause when the tab is hidden, so nobody loses a game to a notification.
  useEffect(() => {
    const onVisibility = () => document.hidden && pauseGame();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [pauseGame]);

  return (
    <div className="relative h-[100dvh] w-full touch-none select-none overflow-hidden">
      {layout && (
        <NeonStage
          board={board}
          active={active}
          ghostY={ghostY}
          effect={recentEffect}
          lastDrop={lastDrop}
          phase={phase}
          level={level}
          layout={layout}
        />
      )}
      {layout && phase !== "intro" && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {layout.compact ? (
            <div className="pointer-events-auto">
              <TopBar layout={layout} muted={muted} onToggleMute={toggleMute} onPause={pauseGame} />
            </div>
          ) : (
            <>
              <LeftPanel layout={layout} best={best} />
              <RightPanel layout={layout} muted={muted} onToggleMute={toggleMute} onPause={pauseGame} />
            </>
          )}
          <ClearCallout effect={recentEffect} layout={layout} />
          <LevelUpBanner level={level} layout={layout} />
          <Countdown layout={layout} />
        </div>
      )}
      <AnimatePresence>
        {phase === "intro" && layout && <IntroOverlay key="intro" onStart={start} compact={layout.compact} />}
        {phase === "paused" && <PauseOverlay key="pause" onResume={resumeGame} onRestart={start} />}
        {phase === "over" && <GameOverOverlay key="over" onRestart={start} best={best} isRecord={isRecord} />}
      </AnimatePresence>
      {!layout && <div className="absolute inset-0 bg-[#010208]" />}
      <span className="sr-only" aria-live="polite">
        {recentEffect ? `${CLEAR_LABELS[recentEffect.rows.length]}, ${recentEffect.points} punktów` : ""}
      </span>
    </div>
  );
};
