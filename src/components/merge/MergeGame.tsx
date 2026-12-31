"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { GameSwitch } from "@/components/ui/GameSwitch";
import { BreakOverlay } from "@/components/ui/Break";
import { SettingsOverlay } from "@/components/ui/Settings";
import {
  AnimatedNumber,
  ControlsList,
  formatScore,
  GhostButton,
  IconButton,
  Label,
  Logo,
  Overlay,
  Panel,
  PauseIcon,
  PrimaryButton,
  SoundIcon,
  useBestScore,
} from "@/components/ui/Hud";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useBreakReminder } from "@/hooks/useBreakReminder";
import { useGameLoop } from "@/hooks/useGameLoop";
import { useImmersiveAudio } from "@/hooks/useImmersiveAudio";
import { usePauseWhenHidden } from "@/hooks/usePauseWhenHidden";
import { useWellLayout } from "@/hooks/useWellLayout";
import { SIDE_PANEL_GAP, SIDE_PANEL_WIDTH, type WellLayout } from "@/lib/layout";
import { LAUNCH_ROW, MERGE_COLS, TOTAL_ROWS } from "@/lib/merge/constants";
import { tileLabel } from "@/lib/merge/engine";
import type { CoinReward, MergeStepEffect } from "@/lib/merge/types";
import { type BreakMinutes, playOn, useBreakStore } from "@/store/breakStore";
import { registerServiceWorker } from "@/lib/pwa/register-sw";
import { type SavedGame, useSavedGame } from "@/hooks/useSavedGame";
import { canUse, countedScore, type MergeStore, priceOf, savedMerge, useMergeStore } from "@/store/mergeStore";
import { BoosterButton, BotButton, CoinIcon, Coins, DealtTiles, MERGE_CONTROLS, MiniTile } from "./MergeHud";
import { PointerLayer } from "./PointerLayer";
import { useDialog } from "@/hooks/useDialog";
import { useMergeBot } from "./useMergeBot";
import { useMergeKeyboard } from "./useMergeKeyboard";

const BEST_KEY = "lumen-merge-best";
const SAVED_GAME: SavedGame<MergeStore> = {
  id: "merge",
  store: useMergeStore,
  save: savedMerge,
  restore: (data) => useMergeStore.getState().restoreGame(data),
  // Not every move of the aim: the chosen column is saved when the game pauses.
  changed: (a, b) => a.phase !== b.phase || a.board !== b.board || a.stage !== b.stage || a.current !== b.current,
};
/** The launch row counts as part of the grid; the boosters sit under it on phones. */
const WELL = { cols: MERGE_COLS, rows: TOTAL_ROWS, maxUnit: 96, compactBottom: 92 };

/** The chain has ended and no other drop is waiting. */
const goodMoment = (a: MergeStore, b: MergeStore) => a.stage === "idle" && b.stage !== "idle";

const MergeStage = dynamic(() => import("./MergeStage").then((mod) => mod.MergeStage), { ssr: false });

interface HudProps {
  layout: WellLayout;
  best: number;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onBotMove: () => void;
  onMenu: () => void;
}

/** The player's record; in a demo, what is going on instead. */
const BestLine = ({ best, className }: { best: number; className: string }) => {
  const demo = useMergeStore((s) => s.demo);
  const counted = useMergeStore(countedScore);
  const assisted = useMergeStore((s) => s.assistedFrom !== null);
  return (
    <p className={`font-mono tracking-[0.2em] ${className}`}>
      {demo ? "DEMO" : `REKORD ${formatScore(Math.max(best, counted))}`}
      {assisted && <span className="block pt-1 text-amber-200/80">Z POMOCĄ BOTA</span>}
    </p>
  );
};

const Tools = ({ onBotMove, onMenu, compact = false }: Pick<HudProps, "onBotMove" | "onMenu"> & { compact?: boolean }) => {
  const demo = useMergeStore((s) => s.demo);
  if (demo) {
    return (
      <>
        <BoosterButton booster="hammer" compact={compact} />
        <BoosterButton booster="swap" compact={compact} />
        <button
          type="button"
          onClick={onMenu}
          className={`pointer-events-auto rounded-2xl border border-white/20 bg-white/10 px-3 text-sm font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70 ${compact ? "flex-[1.4]" : "w-full py-3"}`}
        >
          Zakończ demo
        </button>
      </>
    );
  }
  return (
    <>
      <BoosterButton booster="hammer" compact={compact} />
      <BoosterButton booster="swap" compact={compact} />
      <BoosterButton booster="undo" compact={compact} />
      <BotButton onClick={onBotMove} compact={compact} />
    </>
  );
};

const SystemButtons = ({ muted, onToggleMute, onPause }: Pick<HudProps, "muted" | "onToggleMute" | "onPause">) => {
  const playing = useMergeStore((s) => s.phase === "playing");
  return (
    <div className="pointer-events-auto flex justify-end gap-2">
      {playing && (
        <IconButton onClick={onPause} label="Pauza">
          <PauseIcon />
        </IconButton>
      )}
      <IconButton onClick={onToggleMute} label={muted ? "Włącz dźwięk" : "Wycisz"}>
        <SoundIcon muted={muted} />
      </IconButton>
    </div>
  );
};

const SidePanel = ({ layout, side, children }: { layout: WellLayout; side: "left" | "right"; children: ReactNode }) => (
  <div
    className="pointer-events-none absolute flex flex-col gap-4"
    style={{
      left: side === "left" ? layout.centerX - layout.width / 2 - SIDE_PANEL_GAP - SIDE_PANEL_WIDTH : layout.centerX + layout.width / 2 + SIDE_PANEL_GAP,
      top: layout.centerY - layout.height / 2,
      width: SIDE_PANEL_WIDTH,
      height: layout.height,
    }}
  >
    {children}
  </div>
);

const DesktopControls = () => {
  const demo = useMergeStore((s) => s.demo);
  return demo ? <p className="text-sm leading-relaxed text-white/70">Gra sieć neuronowa. Nauczyła się Merge sama, metodą prób i błędów, w tysiącach partii.</p> : <ControlsList controls={MERGE_CONTROLS} />;
};

const DesktopHud = ({ layout, best, onBotMove, onMenu, ...system }: HudProps) => {
  const score = useMergeStore((s) => s.score);
  const bestExp = useMergeStore((s) => s.bestExp);
  return (
    <>
      <SidePanel layout={layout} side="left">
        <Panel className="p-5">
          <Label>Wynik</Label>
          <AnimatedNumber value={score} className={`mt-1 block whitespace-nowrap font-mono font-semibold leading-none text-white ${score < 1e8 ? "text-[34px]" : "text-2xl"}`} />
          <BestLine best={best} className="mt-2 text-[10px] text-white/45" />
        </Panel>
        {bestExp > 0 && (
          <Panel className="flex items-center justify-between p-5">
            <Label>Największy</Label>
            <MiniTile key={bestExp} exp={bestExp} size={48} />
          </Panel>
        )}
        <div className="flex-1" />
        <Panel className="space-y-2 p-4">
          <div className="flex items-center justify-between px-1">
            <Label>Monety</Label>
            <Coins className="text-xl" />
          </div>
          <Tools onBotMove={onBotMove} onMenu={onMenu} />
        </Panel>
      </SidePanel>
      <SidePanel layout={layout} side="right">
        <Panel className="p-4">
          <DealtTiles width={176} nextSize={46} />
        </Panel>
        <div className="flex-1" />
        <Panel className="p-5">
          <DesktopControls />
        </Panel>
        <SystemButtons {...system} />
      </SidePanel>
    </>
  );
};

const CompactHud = ({ layout, best, onBotMove, onMenu, ...system }: HudProps) => {
  const score = useMergeStore((s) => s.score);
  const width = Math.min(layout.viewportWidth - 16, Math.max(layout.width + 40, 340));
  return (
    <>
      <div className="absolute left-1/2 top-2 -translate-x-1/2" style={{ width }}>
        <Panel className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div>
            <AnimatedNumber value={score} className={`block whitespace-nowrap font-mono font-semibold leading-none text-white ${score < 1e9 ? "text-2xl" : "text-xl"}`} />
            <BestLine best={best} className="mt-1.5 text-[9px] text-white/50" />
          </div>
          <DealtTiles width={layout.viewportWidth < 350 ? 144 : 168} nextSize={38} />
        </Panel>
        <div className="mt-2 flex items-center justify-between">
          <Coins className="hud-panel rounded-full px-4 py-2 text-base" />
          <SystemButtons {...system} />
        </div>
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2" style={{ width }}>
        <Tools onBotMove={onBotMove} onMenu={onMenu} compact />
      </div>
    </>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Moments: points where a merge happens, coins, what a booster waits for
 * ---------------------------------------------------------------------------------------------- */

const MergeCallout = ({ effect, layout }: { effect: MergeStepEffect | null; layout: WellLayout }) => {
  if (!effect) return null;
  const { at } = effect.merges.reduce((a, b) => (b.exp > a.exp ? b : a));
  return (
    <motion.div
      key={effect.id}
      className="pointer-events-none absolute flex flex-col items-center whitespace-nowrap font-mono font-semibold text-white"
      style={{
        left: layout.centerX - layout.width / 2 + (at.x + 0.5) * layout.unit,
        top: layout.centerY - layout.height / 2 + (at.y - LAUNCH_ROW) * layout.unit,
        textShadow: "0 0 12px rgba(0,0,0,0.9), 0 2px 4px rgba(0,0,0,0.8)",
      }}
      initial={{ opacity: 0, x: "-50%", y: 0, scale: 0.6 }}
      animate={{ opacity: [0, 1, 1, 0], y: [0, -14, -22, -44], scale: [0.6, 1.1, 1, 1] }}
      transition={{ duration: 0.95, times: [0, 0.2, 0.65, 1], delay: 0.08 }}
    >
      {effect.chain > 1 && <span style={{ fontSize: layout.unit * 0.3 }} className="text-amber-200">KOMBO ×{effect.chain}</span>}
      <span style={{ fontSize: layout.unit * 0.26 }}>+{formatScore(effect.points)}</span>
    </motion.div>
  );
};

const rewardText = ({ reason }: CoinReward) => (reason.type === "milestone" ? `Pierwsze ${tileLabel(reason.exp)}` : `Kombo ×${reason.length}`);

const RewardToast = ({ reward, layout }: { reward: CoinReward | null; layout: WellLayout }) => {
  const [hidden, setHidden] = useState(0);
  useEffect(() => {
    if (!reward) return;
    const id = window.setTimeout(() => setHidden(reward.id), 2200);
    return () => window.clearTimeout(id);
  }, [reward]);
  return (
    <AnimatePresence>
      {reward && reward.id !== hidden && (
        <motion.div
          key={reward.id}
          className="pointer-events-none absolute flex items-center gap-2 whitespace-nowrap rounded-full border border-amber-200/40 bg-[#1c1006]/90 px-5 py-2.5 text-sm font-medium text-white"
          style={{ left: layout.centerX, top: layout.centerY - layout.height / 2 + layout.unit * 1.2 }}
          initial={{ opacity: 0, x: "-50%", y: -16, scale: 0.9 }}
          animate={{ opacity: 1, x: "-50%", y: 0, scale: 1 }}
          exit={{ opacity: 0, x: "-50%", y: -10 }}
        >
          {rewardText(reward)}
          <CoinIcon />
          <span className="font-mono font-semibold text-amber-200">+{reward.coins}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const PROMPT_BUTTON =
  "pointer-events-auto shrink-0 rounded-xl px-3 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70";

/**
 * Tells what to do while a booster is aimed. A stuck player sees the usable boosters pulse instead,
 * and gets a way to end the game here.
 */
const Prompt = ({ layout }: { layout: WellLayout }) => {
  const aiming = useMergeStore((s) => s.aiming);
  const picked = useMergeStore((s) => s.picked);
  const stuck = useMergeStore((s) => s.stuck && s.stage === "idle");
  const cancelAim = useMergeStore((s) => s.cancelAim);
  const endGame = useMergeStore((s) => s.endGame);
  const demo = useMergeStore((s) => s.demo);
  const price = useMergeStore((s) => (s.aiming ? priceOf(s, s.aiming) : 0));
  if (!aiming && (demo || !stuck)) return null;
  if (demo && aiming) {
    return (
      <div
        className="absolute flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border border-amber-200/50 bg-[#1c1006]/95 px-5 py-3 text-[15px] font-medium text-white"
        style={{ left: layout.centerX, top: layout.centerY - layout.height / 2 + layout.unit * 0.08 }}
        role="status"
      >
        {aiming === "hammer" ? "Bot używa młotka" : "Bot zamienia klocki"}
        <CoinIcon />
        <span className="font-mono font-semibold text-amber-200">−{price}</span>
      </div>
    );
  }
  if (!aiming) {
    return (
      <div className="absolute -translate-x-1/2" style={{ left: layout.centerX, top: layout.centerY + layout.height / 2 - layout.unit * 0.75 }}>
        <span className="sr-only" role="status">
          Klocek nigdzie nie pasuje. Użyj narzędzia albo zakończ grę.
        </span>
        <button type="button" onClick={endGame} className={`${PROMPT_BUTTON} border border-white/15 bg-[#120a12]/90 text-white hover:bg-[#2a1a2a]`}>
          Zakończ grę
        </button>
      </div>
    );
  }
  const text =
    aiming === "hammer" ? "Wybierz klocek do rozbicia" : picked ? "Wybierz drugi klocek" : "Wybierz pierwszy klocek do zamiany";
  return (
    <div
      className="absolute flex -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#120a12]/90 py-2 pl-4 pr-2 text-[13px] leading-snug text-white"
      style={{
        left: layout.centerX,
        width: Math.max(layout.width, 300),
        // Aiming hides the waiting block, so its row is free.
        top: layout.centerY - layout.height / 2 + layout.unit * 0.08,
      }}
      role="status"
    >
      {text}
      <button type="button" onClick={cancelAim} className={`${PROMPT_BUTTON} bg-white/10 hover:bg-white/20`}>
        Anuluj
      </button>
    </div>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Full-screen overlays
 * ---------------------------------------------------------------------------------------------- */

const Example = ({ from, to }: { from: number[]; to: number }) => (
  <div className="flex items-center gap-1.5">
    {from.map((exp, i) => (
      <MiniTile key={i} exp={exp} size={34} />
    ))}
    <span className="px-1.5 text-white/60">→</span>
    <MiniTile exp={to} size={34} />
  </div>
);

const IntroOverlay = ({
  onStart,
  onDemo,
  demoFailed,
  onSettings,
  compact,
}: {
  onStart: () => void;
  onDemo: () => void;
  demoFailed: boolean;
  onSettings: () => void;
  compact: boolean;
}) => (
  <Overlay>
    <GameSwitch current="merge" onSettings={onSettings} />
    <Logo game="Merge" />
    <p className="mt-8 max-w-sm text-sm leading-relaxed text-white/70">
      Zrzucaj klocki i łącz równe liczby. Każdy dodatkowy klocek podwaja wynik jeszcze raz. Bez pośpiechu: klocek czeka na Twój ruch.
    </p>
    <div className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-3">
      <Example from={[2, 2]} to={3} />
      <Example from={[2, 2, 2]} to={4} />
    </div>
    {/* The empty first column keeps the main button in the middle. */}
    <div className="mt-9 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <span />
      <PrimaryButton variant="merge" onClick={onStart} className="min-w-[180px]">
        Graj
      </PrimaryButton>
      <button
        type="button"
        onClick={onDemo}
        title="Zobacz, jak gra sieć neuronowa"
        className="rounded-full px-3 py-3 text-sm text-white/70 underline decoration-white/30 underline-offset-4 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70"
      >
        demo
      </button>
    </div>
    {demoFailed && (
      <p role="alert" className="mt-4 text-sm text-amber-200">
        Nie udało się wczytać bota. Sprawdź połączenie i spróbuj ponownie.
      </p>
    )}
    <p className="mt-6 max-w-xs text-xs leading-relaxed text-white/55">
      {compact ? "Przesuń palec nad kolumnę i puść, by zrzucić klocek." : "Kliknij kolumnę albo użyj strzałek i spacji."} Za każdą nową największą liczbę od 128 wzwyż i za długie kombinacje dostajesz monety na młotek i zamianę.
    </p>
  </Overlay>
);

/** Asked once a game: from the bot's first move on, the score stops counting. */
const BotWarning = ({ onAccept, onClose }: { onAccept: () => void; onClose: () => void }) => {
  const score = useMergeStore((s) => s.score);
  const dialog = useDialog(onClose);
  return (
    <Overlay>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="bot-title" tabIndex={-1} className="flex max-w-sm flex-col items-center outline-none">
        <h2 id="bot-title" className="text-2xl font-semibold text-white">
          Użyć autoruchu?
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-white/75">
          Do rekordu będzie się liczyć tylko to, co masz teraz: <strong className="whitespace-nowrap text-white">{formatScore(score)}</strong>. Punkty zdobyte później w tej partii już nie, nawet jeśli cofniesz ruch.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-white/75">Bot może też użyć młotka lub zamiany za Twoje monety.</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <PrimaryButton variant="merge" onClick={onAccept}>
            Użyj
          </PrimaryButton>
          <GhostButton onClick={onClose}>Anuluj</GhostButton>
        </div>
      </div>
    </Overlay>
  );
};

const PauseOverlay = ({
  onResume,
  onRestart,
  onMenu,
  onSettings,
}: {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSettings: () => void;
}) => (
  <Overlay>
    <Logo game="Merge" size="sm" />
    <h2 className="mt-8 text-4xl font-semibold text-white">Pauza</h2>
    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
      <PrimaryButton variant="merge" onClick={onResume}>
        Wznów
      </PrimaryButton>
      <GhostButton onClick={onRestart}>Od nowa</GhostButton>
      <GhostButton onClick={onMenu}>Menu</GhostButton>
      <GhostButton onClick={onSettings}>Ustawienia</GhostButton>
    </div>
  </Overlay>
);

const GameOverOverlay = ({ onRestart, onMenu, best, isRecord }: { onRestart: () => void; onMenu: () => void; best: number; isRecord: boolean }) => {
  const score = useMergeStore((s) => s.score);
  const bestExp = useMergeStore((s) => s.bestExp);
  const demo = useMergeStore((s) => s.demo);
  const assistedFrom = useMergeStore((s) => s.assistedFrom);
  const undoable = useMergeStore((s) => !s.demo && canUse(s, "undo"));
  const undo = useMergeStore((s) => s.undo);
  return (
    <Overlay>
      <h2 className="text-2xl font-semibold text-white">{demo ? "Koniec demo" : "Koniec gry"}</h2>
      {isRecord && <p className="merge-text mt-3 text-lg font-semibold">Nowy rekord</p>}
      <AnimatedNumber value={score} className={`mt-4 whitespace-nowrap font-mono font-semibold text-white ${score < 1e7 ? "text-6xl" : "text-4xl sm:text-6xl"}`} />
      {assistedFrom !== null && (
        <p className="mt-4 text-sm text-white/70">Partia z pomocą bota. Do rekordu liczy się {formatScore(assistedFrom)}.</p>
      )}
      <div className="mt-8 flex items-stretch gap-3">
        <Panel className="flex min-w-[130px] flex-col items-center gap-2 px-4 py-3">
          <Label>Największy</Label>
          {bestExp > 0 ? <MiniTile exp={bestExp} size={44} /> : <span className="text-white/60">brak</span>}
        </Panel>
        <Panel className="flex min-w-[130px] flex-col items-center gap-2 px-4 py-3">
          <Label>Rekord</Label>
          <p className="flex flex-1 items-center font-mono text-xl font-semibold text-white">{formatScore(best)}</p>
        </Panel>
      </div>
      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <PrimaryButton variant="merge" onClick={onRestart}>
          {demo ? "Zagraj" : "Zagraj ponownie"}
        </PrimaryButton>
        {undoable && <GhostButton onClick={undo}>Cofnij ostatni ruch</GhostButton>}
        <GhostButton onClick={onMenu}>Menu</GhostButton>
      </div>
    </Overlay>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Root
 * ---------------------------------------------------------------------------------------------- */

export const MergeGame = () => {
  const layout = useWellLayout(WELL);
  const { muted, arm, toggleMute } = useImmersiveAudio();
  const [settings, setSettings] = useState(false);
  const openSettings = useCallback(() => setSettings(true), []);
  const closeSettings = useCallback(() => setSettings(false), []);
  const phase = useMergeStore((s) => s.phase);
  const demo = useMergeStore((s) => s.demo);
  const effect = useMergeStore((s) => s.effect);
  const reward = useMergeStore((s) => s.reward);
  const tick = useMergeStore((s) => s.tick);
  const startGame = useMergeStore((s) => s.startGame);
  const restartDemo = useMergeStore((s) => s.startDemo);
  const pauseGame = useMergeStore((s) => s.pauseGame);
  const resumeGame = useMergeStore((s) => s.resumeGame);
  const quitToMenu = useMergeStore((s) => s.quitToMenu);
  const undone = useMergeStore((s) => s.undosInRow > 0);
  const counted = useMergeStore(countedScore);
  const { best, isRecord } = useBestScore(BEST_KEY, counted, phase === "over", undone);

  const start = useCallback(() => {
    void arm();
    startGame();
  }, [arm, startGame]);

  /** A restored game is the first thing on the page, so sound has to be started here as well. */
  const resume = useCallback(() => {
    void arm();
    resumeGame();
  }, [arm, resumeGame]);

  const bot = useMergeBot();
  const { makeMove, startDemo } = bot;
  const [warning, setWarning] = useState(false);
  const closeWarning = useCallback(() => setWarning(false), []);
  const warned = warning && phase === "playing";
  const askBot = useCallback(() => {
    if (useMergeStore.getState().assistedFrom === null) setWarning(true);
    else void makeMove();
  }, [makeMove]);
  const acceptBot = useCallback(() => {
    setWarning(false);
    void makeMove();
  }, [makeMove]);
  const watchDemo = useCallback(() => {
    void arm();
    void startDemo();
  }, [arm, startDemo]);

  const suggestedAfter = useBreakStore((s) => s.suggestedAfter);
  const closeBreak = useCallback(() => playOn(), []);
  const continueFor = useCallback(
    (minutes: BreakMinutes) => {
      playOn(minutes);
      resume();
    },
    [resume],
  );

  const restored = useSavedGame(SAVED_GAME);
  useGameLoop(tick, phase === "playing");
  useMergeKeyboard(start, resume, askBot);
  useBackNavigation(phase, pauseGame, quitToMenu, restored, settings ? closeSettings : warned ? closeWarning : suggestedAfter !== null ? closeBreak : null);
  usePauseWhenHidden(pauseGame);
  useBreakReminder(useMergeStore, goodMoment);
  useEffect(() => {
    registerServiceWorker();
  }, []);

  const hud = layout && { layout, best, muted, onToggleMute: toggleMute, onPause: pauseGame, onBotMove: askBot, onMenu: quitToMenu };
  return (
    <div className="relative h-[100dvh] w-full touch-none select-none overflow-hidden" data-still={phase === "paused" || phase === "over"}>
      {layout && <MergeStage layout={layout} />}
      {layout && phase === "playing" && !demo && <PointerLayer layout={layout} />}
      {hud && phase !== "intro" && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10" style={{ height: hud.layout.viewportHeight }}>
          {hud.layout.compact ? <CompactHud {...hud} /> : <DesktopHud {...hud} />}
          <MergeCallout effect={effect} layout={hud.layout} />
          <RewardToast reward={reward} layout={hud.layout} />
          {phase === "playing" && <Prompt layout={hud.layout} />}
          {phase === "playing" && bot.failed && (
            <p role="alert" className="absolute -translate-x-1/2 rounded-2xl bg-[#1c1006]/90 px-4 py-2 text-center text-sm text-amber-200" style={{ left: hud.layout.centerX, top: hud.layout.centerY }}>
              Nie udało się wczytać bota. Spróbuj ponownie.
            </p>
          )}
        </div>
      )}
      <AnimatePresence>
        {phase === "intro" && !settings && restored && layout && <IntroOverlay key="intro" onStart={start} onDemo={watchDemo} demoFailed={bot.failed} onSettings={openSettings} compact={layout.compact} />}
        {phase !== "intro" && suggestedAfter !== null && (
          <BreakOverlay key="break" playedMinutes={suggestedAfter} variant="merge" over={phase === "over"} onPlayOn={continueFor} onClose={closeBreak} />
        )}
        {phase === "paused" && !settings && suggestedAfter === null && <PauseOverlay key="pause" onResume={resume} onRestart={demo ? restartDemo : start} onMenu={quitToMenu} onSettings={openSettings} />}
        {warned && <BotWarning key="bot" onAccept={acceptBot} onClose={closeWarning} />}
        {settings && <SettingsOverlay key="settings" onClose={closeSettings} />}
        {phase === "over" && suggestedAfter === null && <GameOverOverlay key="over" onRestart={start} onMenu={quitToMenu} best={best} isRecord={isRecord} />}
      </AnimatePresence>
      {!layout && <div className="absolute inset-0 bg-background" />}
      <span className="sr-only" aria-live="polite">
        {reward ? `${rewardText(reward)}, plus ${reward.coins} monet` : ""}
      </span>
    </div>
  );
};
