"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { useDialog } from "@/hooks/useDialog";
import { BREAK_CHOICES, type BreakMinutes, useBreakStore } from "@/store/breakStore";
import { Overlay, PrimaryButton } from "./Hud";

/** Lets the last merge or cleared line play out before the screen covers it. */
const ANIMATION_MS = 1200;

const minutesText = (count: number) => {
  const few = count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14);
  return `${count} ${count === 1 ? "minutę" : few ? "minuty" : "minut"}`;
};

export const BreakSelect = ({
  id,
  value,
  onChange,
  offLabel,
  className,
}: {
  id: string;
  value: BreakMinutes;
  onChange: (minutes: BreakMinutes) => void;
  offLabel: string;
  className?: string;
}) => (
  <select
    id={id}
    value={value}
    onChange={(event) => onChange(Number(event.target.value) as BreakMinutes)}
    className={clsx(
      "shrink-0 cursor-pointer rounded-xl border border-white/20 bg-[#141829] px-3 py-2.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70",
      className,
    )}
  >
    {BREAK_CHOICES.map((minutes) => (
      <option key={minutes} value={minutes}>
        {minutes ? minutesText(minutes) : offLabel}
      </option>
    ))}
  </select>
);

/** Suggests a break in a game already paused or over; the screen for that comes back once this one is closed. */
export const BreakOverlay = ({
  playedMinutes,
  variant,
  over,
  onPlayOn,
  onClose,
}: {
  playedMinutes: number;
  variant?: "merge";
  over: boolean;
  onPlayOn: (minutes: BreakMinutes) => void;
  onClose: () => void;
}) => {
  const [choice, setChoice] = useState(useBreakStore.getState().minutes);
  const [shown, setShown] = useState(false);
  const dialog = useDialog(onClose, shown);

  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), ANIMATION_MS);
    return () => window.clearTimeout(id);
  }, []);

  // Takes the taps meant for the game, so none of them lands on a button that has just appeared.
  if (!shown) return <div className="absolute inset-0 z-30" data-no-gesture />;
  return (
    <Overlay>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="break-title" aria-describedby="break-text" tabIndex={-1} className="flex flex-col items-center outline-none">
        <h2 id="break-title" className="text-3xl font-semibold text-white">
          Grasz już {minutesText(playedMinutes)}
        </h2>
        <p id="break-text" className="mt-4 max-w-xs text-base leading-relaxed text-white/75">
          Może czas na przerwę?{!over && " Nie stracisz postępów w grze."}
        </p>
        <div className="mt-9 flex items-center gap-3">
          <label htmlFor="break-extend" className="text-sm text-white/75">
            Przypomnij znów za
          </label>
          <BreakSelect id="break-extend" value={choice} onChange={setChoice} offLabel="Wyłącz" />
        </div>
        <p className="mt-3 text-xs text-white/60">Ten wybór działa tylko do wyjścia z gry.</p>
        <PrimaryButton variant={variant} onClick={() => onPlayOn(choice)} className="mt-8">
          Gram dalej
        </PrimaryButton>
      </div>
    </Overlay>
  );
};
