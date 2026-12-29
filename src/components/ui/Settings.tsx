"use client";

import { useEffect, useRef } from "react";
import { clsx } from "clsx";
import { FULL_GRAPHICS, type Graphics, isSaving, SAVING_GRAPHICS, setGraphics, useGraphicsStore } from "@/store/graphicsStore";
import { GhostButton, Overlay } from "./Hud";

const OPTIONS: { key: keyof Graphics; label: string; note: string }[] = [
  { key: "glow", label: "Poświata", note: "Blask i efekty na całym ekranie. Zużywa najwięcej." },
  { key: "gloss", label: "Połysk klocków", note: "Szklane odbicia światła" },
  { key: "sharp", label: "Ostry obraz", note: "Pełna rozdzielczość" },
  { key: "smooth", label: "Płynny ruch", note: "60 klatek na sekundę zamiast 30" },
  { key: "black", label: "Czarne tło", note: "Oszczędza baterię na ekranach OLED i AMOLED" },
];

const Switch = ({ label, note, on, onChange, strong }: { label: string; note: string; on: boolean; onChange: (on: boolean) => void; strong?: boolean }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={() => onChange(!on)}
    className={clsx(
      "flex w-full items-center justify-between gap-4 rounded-2xl px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70",
      strong ? "bg-white/10 hover:bg-white/15" : "hover:bg-white/5",
    )}
  >
    <span>
      <span className="block text-sm font-medium text-white">{label}</span>
      <span className="mt-0.5 block text-xs leading-snug text-white/60">{note}</span>
    </span>
    <span className={clsx("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-emerald-500" : "bg-white/20")}>
      <span className={clsx("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", on && "translate-x-5")} />
    </span>
  </button>
);

/** Shown in place of the menu it was opened from, with the game in full view behind it as a preview. */
export const SettingsOverlay = ({ onClose }: { onClose: () => void }) => {
  const graphics = useGraphicsStore();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.focus();
  }, []);

  useEffect(() => {
    // Caught before the games' own shortcuts, which would start or resume one behind the window.
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.code !== "Escape") return;
      event.preventDefault();
      if (!event.repeat) onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return (
    <Overlay preview>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        className="settings-window max-h-[calc(100dvh-24px)] w-[min(360px,calc(100vw-32px))] touch-pan-y overflow-y-auto rounded-[24px] border border-white/15 p-3 outline-none"
      >
        <h2 id="settings-title" className="px-4 pb-3 pt-2 text-left text-xl font-semibold text-white">
          Obraz i bateria
        </h2>
        <Switch
          strong
          label="Oszczędzanie energii"
          note="Ustawia wszystko poniżej naraz"
          on={isSaving(graphics)}
          onChange={(on) => setGraphics(on ? SAVING_GRAPHICS : FULL_GRAPHICS)}
        />
        <div className="mt-2">
          {OPTIONS.map(({ key, label, note }) => (
            <Switch key={key} label={label} note={note} on={graphics[key]} onChange={(on) => setGraphics({ [key]: on })} />
          ))}
        </div>
        <div className="flex justify-center pb-1 pt-3">
          <GhostButton onClick={onClose}>Gotowe</GhostButton>
        </div>
      </div>
    </Overlay>
  );
};
