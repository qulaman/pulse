"use client";

import { SceneThumb } from "@/components/screen/SceneThumb";
import type { CalendarView, ClockStyle, TvScene } from "@/lib/tv/state";

/** «По кругу» stands in the row of scenes as one more way the wall can look. */
export type SceneKey = TvScene | "round";

/**
 * The scenes of the wall as cards (D-174): a small screen with the picture of what the scene puts
 * up (`SceneThumb`, the wall's own drawing — «Часы» in the clock's style, «Календарь» in its view),
 * its name and its key. The one the remote is set to is chosen (`value`, the ring); the one the
 * office sees this minute (`live`) carries «на стене» — in the round they are two different cards.
 * Tabs by role, as the segments they replace: a click puts the scene up (the caller sends the
 * command; a second click on the lit «По кругу» stops the round), the arrows only move the focus — a
 * key never changes the wall by accident; the digits stay the remote's own keys (DeskScreen).
 */
export function SceneCards({
  items,
  value,
  live,
  clock,
  calendar,
  onPick,
}: {
  items: { value: SceneKey; label: string; hint: string }[];
  value: SceneKey;
  live: SceneKey | null;
  clock: ClockStyle;
  calendar: CalendarView;
  onPick: (value: SceneKey) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Заставка на стене"
      className="screen-scenes"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")];
        const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
        if (at < 0) return;
        event.preventDefault();
        event.stopPropagation();
        tabs[(at + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]?.focus();
      }}
    >
      {items.map((item, index) => {
        const chosen = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={chosen}
            tabIndex={chosen ? 0 : -1}
            data-testid={`seg-${item.value}`}
            data-live={item.value === live ? "" : undefined}
            onClick={() => onPick(item.value)}
            className="screen-scene"
            style={{ animationDelay: `${index * 35}ms` }}
          >
            <span aria-hidden className="screen-scene-shot">
              <SceneThumb kind={item.value} clock={clock} calendar={calendar} />
            </span>
            <span className="screen-scene-name">
              <span className="truncate">{item.label}</span> <kbd className="screen-scene-key">{item.hint}</kbd>
            </span>
          </button>
        );
      })}
    </div>
  );
}
