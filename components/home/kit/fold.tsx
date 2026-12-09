"use client";

import type { ReactNode } from "react";

import { HapticSwitch } from "@/components/ui/HapticSwitch";
import type { Tone } from "@/lib/tasks/tone";

import { HomeIcon, type HomeIconName } from "./icons";
import styles from "./kit.module.css";
import { useOpen } from "./memory";
import { Glide, GlideList } from "./motion";
import { Badge, RollNumber, type BadgeLook } from "./parts";

type FoldRowProps = {
  icon?: HomeIconName;
  tone?: Tone;
  look?: BadgeLook;
  /** in the sign's place: a small ring, a person's circle */
  lead?: ReactNode;
  /** what is folded: «В работе», «Люди отдела» */
  title: string;
  /** how much of it: a number rolls when it changes, words («5 из 8») stand as they are */
  count?: number | string;
  /** one hint of what is inside, on the second line: the nearest deadline, the first title */
  hint?: ReactNode;
  /** the hint wears a state («срок сегодня» in amber) */
  hintTone?: Tone;
  open: boolean;
  onToggle: () => void;
  testId?: string;
};

/**
 * A folded part of a home, as one large row (60 px): a sign, what it is, one hint of what is inside,
 * how many — and «⌄», which turns over when the part is open (the sign of what opens in place; «›»
 * is for what leads away or brings up a sheet — a `LineRow`). The hint has the row's whole width to
 * the chevron: it runs under the number, which stands on the title's line. The quiet of a home is folded into such
 * rows («В работе · 3», «На проверке · 2», «Люди отдела · 5 из 8») so the first screen holds what
 * waits for the person's own tap; a tap opens the part in place, and the row stays where it was as
 * the part's head — the same tap folds it back; open, it drops the hint (what was hinted at stands
 * right under it). The row never changes its height, so nothing moves under the thumb that opened it. The row is the head alone: what opens under it is the caller's
 * (rows of its own `GlideList`), or use `Fold`, which keeps both.
 */
export function FoldRow({ icon, tone = "muted", look = "hollow", lead, title, count, hint, hintTone, open, onToggle, testId }: FoldRowProps) {
  const sign = lead ?? (icon ? <Badge icon={icon} tone={tone} size={36} look={look} /> : null);
  const shownHint = Boolean(hint) && !open;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`${styles.tone} ${styles.fold}`}
      data-tone={tone}
      data-open={open ? "" : undefined}
      data-count={count}
      data-testid={testId}
    >
      {sign ? <span className="col-start-1 row-span-2 row-start-1 flex self-center">{sign}</span> : null}
      <span className={`${sign ? "col-start-2" : "col-span-2 col-start-1"} row-start-1 block min-w-0 truncate font-display text-[16px] font-semibold leading-[21px] text-text`}>{title}</span>
      {count !== undefined ? (
        // the number stands on the title's line and takes no more than its height (the figure's own box is
        // taller): the row is 60 px with a number and without, folded and open, and the hint runs under it
        <span className="nums col-start-3 row-start-1 flex h-[21px] items-center font-display text-[26px] font-bold leading-[21px] tracking-[-0.02em] text-text" data-testid={testId ? `${testId}-count` : undefined}>
          {typeof count === "number" ? <RollNumber value={count} /> : count}
        </span>
      ) : null}
      {/* open, the part speaks for itself right under the row: the hint steps aside (the row keeps its height) */}
      {shownHint ? (
        <span
          className={`${styles.tone} nums ${sign ? "col-start-2 col-span-2" : "col-span-3 col-start-1"} row-start-2 block min-w-0 truncate text-[13px] leading-[18px] ${hintTone ? styles.toneText : "text-muted"}`}
          data-tone={hintTone}
          data-testid={testId ? `${testId}-hint` : undefined}
        >
          {hint}
        </span>
      ) : null}
      {/* «⌄»: the part opens in place — the sign turns over when it is open */}
      <span aria-hidden className={`${styles.chevDown} col-start-4 row-start-1 flex self-center text-muted ${shownHint ? "row-span-2" : ""}`} data-open={open ? "" : undefined}>
        <HomeIcon name="arrow" size={18} />
      </span>
      <HapticSwitch />
    </button>
  );
}

/**
 * A foldable part of a home, whole: the row (`FoldRow`) and, under it, what it holds. Whether it is
 * open is remembered by `id` in the homes' one memory (`useOpen`): `defaultOpen` is the screen's
 * live rule, the person's own tap stands over it for the day and is there in the first frame after
 * «Назад». Folded, the content is not mounted — its rings stand, its loops do not run. Opening is
 * one move: the content arrives as a row of a gliding list and everything under the part — any
 * `Rise`, `Follow` or `Glide` of the same `GlideGroup` — slides down to make room; folding plays
 * it back. `i` — the content's place in the entrance cascade when the part is open on the first
 * paint. `bodyTestId` — the box of the content.
 */
export function Fold({
  id,
  defaultOpen = false,
  i = 0,
  children,
  bodyTestId,
  ...row
}: Omit<FoldRowProps, "open" | "onToggle"> & { id: string; defaultOpen?: boolean; i?: number; children: ReactNode; bodyTestId?: string }) {
  const [open, setOpen] = useOpen(id, defaultOpen);
  return (
    <div className="flex flex-col">
      <FoldRow {...row} open={open} onToggle={() => setOpen(!open)} />
      <GlideList>
        {open ? (
          <Glide key="body" i={i} className="pt-3" testId={bodyTestId}>
            {children}
          </Glide>
        ) : null}
      </GlideList>
    </div>
  );
}
