"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { RollingNumber } from "@/components/ui/RollingNumber";
import type { Tone } from "@/lib/tasks/tone";

import { HomeIcon, type HomeIconName } from "./icons";
import styles from "./kit.module.css";

/**
 * A number that rolls its digits when it changes, up and down (the scoreboard of D-165 through
 * `RollingNumber`, the one file that knows the package). Digits of one width. It rolls only while
 * it stays mounted: never put it under a `key` that changes with the number.
 */
export function RollNumber({ value, className = "" }: { value: number; className?: string }) {
  return <RollingNumber value={value} rollDown className={`nums ${className}`} />;
}

export type BadgeLook = "solid" | "hollow" | "still" | "bare";

/**
 * The large sign of a state: a rounded square in the state's colour with the sign cut out of it
 * (`solid`), an outline for what does not call (`hollow`), grey for nothing (`still`), the sign
 * alone (`bare`). A new sign pops in; `ping` sends a ring from a badge that calls for a tap; a
 * change of `tone` crosses over as a colour.
 */
export function Badge({
  icon,
  tone,
  size = 44,
  look = "solid",
  ping = false,
}: {
  icon: HomeIconName;
  tone: Tone;
  size?: number;
  look?: BadgeLook;
  ping?: boolean;
}) {
  return (
    <span className={`${styles.tone} ${styles.badge}`} data-tone={tone} data-look={look} style={{ width: size, height: size }} aria-hidden>
      {ping ? <span className={styles.ping} /> : null}
      {/* keyed by the sign: a change of stage swaps it with a pop */}
      <span key={icon} className={styles.badgeGlyph}>
        <HomeIcon name={icon} size={Math.round(size * (look === "bare" ? 0.75 : 0.56))} weight={look === "solid" ? 2.3 : 2} />
      </span>
    </span>
  );
}

export type CardWeight = "loud" | "normal" | "quiet";

/**
 * The card of a state (D-264): the surface every block of the dashboard stands on, washed in the
 * colour of its state. `loud` — it asks for a tap now (a brighter wash, a heavier edge, a light
 * crossing it when `sweep`); `quiet` — an outline only. A change of `tone` fades the new colour in
 * over the old one; `flashKey` — something changed on the card (news, a moved deadline): one flash.
 */
export function ToneCard({
  tone,
  weight = "normal",
  sweep = false,
  flashKey = 0,
  className = "",
  children,
  testId,
  stage,
}: {
  tone: Tone;
  weight?: CardWeight;
  sweep?: boolean;
  flashKey?: number;
  className?: string;
  children: ReactNode;
  testId?: string;
  /** written to `data-stage` for checks and for whoever styles by it */
  stage?: string;
}) {
  // the colour before this one stays under the new one while it fades in (adjusted during render)
  const [shown, setShown] = useState({ tone, weight });
  const [under, setUnder] = useState<{ tone: Tone; weight: CardWeight } | null>(null);
  if (shown.tone !== tone || shown.weight !== weight) {
    setUnder(shown);
    setShown({ tone, weight });
  }
  return (
    <div className={`${styles.tone} ${styles.card} ${className}`} data-tone={tone} data-weight={weight} data-stage={stage} data-testid={testId}>
      {under ? <span className={`${styles.tone} ${styles.tint}`} data-tone={under.tone} aria-hidden /> : null}
      <span
        key={`${tone}:${weight}`}
        className={`${styles.tint} ${under ? styles.tintIn : ""}`}
        aria-hidden
        onAnimationEnd={() => setUnder(null)}
      />
      {sweep ? <span className={styles.sweep} aria-hidden /> : null}
      {flashKey > 0 ? <span key={flashKey} className={styles.flash} aria-hidden /> : null}
      {children}
    </div>
  );
}

/**
 * The kicker of a block: what it is, in small capitals — «Главное сейчас», «Эфир · всем», «Отчёты
 * за сегодня». Grey by default; with a `tone` it wears the state. `live` — a small dot breathes
 * beside it: this is happening now.
 */
export function Kicker({ children, tone, live = false, className = "" }: { children: ReactNode; tone?: Tone; live?: boolean; className?: string }) {
  return (
    <p className={`${styles.tone} ${styles.kicker} flex items-center gap-1.5 ${className}`} data-tone={tone}>
      {live ? <span aria-hidden className={styles.nowDot} /> : null}
      {children}
    </p>
  );
}

/**
 * The head of a card of work — an order on the employee's home, a decision on the head's: the sign
 * of the state, the state in words in its colour with who it is about beside it, and under them
 * the title. One anatomy, so a card reads the same on both homes. `aside` stands at the right edge
 * (a deadline, a chevron). `kicker` — a line over the state («Главное сейчас»).
 */
export function CardHead({
  icon,
  tone,
  label,
  meta,
  title,
  aside,
  kicker,
  size = "md",
  look = "solid",
  ping = false,
  burst,
  labelTestId,
}: {
  icon: HomeIconName;
  tone: Tone;
  /** the state in words: «Ожидает принятия», «На приёмку» */
  label: string;
  /** who it is about, quietly beside the state: «Тимур», «Айгуль · делает Стас» */
  meta?: string | null;
  /** the title under the state; a row of a list keeps it on one line */
  title?: ReactNode;
  aside?: ReactNode;
  kicker?: ReactNode;
  /** `lg` — the leading card of the screen: a larger sign and state */
  size?: "md" | "lg";
  look?: BadgeLook;
  ping?: boolean;
  /** what plays from the sign (a `Burst`) */
  burst?: ReactNode;
  labelTestId?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="relative shrink-0">
        <Badge icon={icon} tone={tone} size={size === "lg" ? 44 : 40} look={look} ping={ping} />
        {burst}
      </span>
      <div className="min-w-0 flex-1">
        {kicker}
        <p className="flex items-baseline gap-2">
          <span className={`${styles.tone} ${styles.toneText} shrink-0 font-display font-bold ${size === "lg" ? "text-[17px] leading-[22px]" : "text-[15px] leading-5"}`} data-tone={tone} data-testid={labelTestId}>
            {label}
          </span>
          {meta ? <span className="min-w-0 truncate text-[13px] leading-[18px] text-muted">{meta}</span> : null}
        </p>
        {title}
      </div>
      {aside}
    </div>
  );
}

/** Somebody's own words inside a card, on a tinted block with the state's rule on its left. */
export function Quote({ tone, children, className = "" }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <p className={`${styles.tone} ${styles.quote} text-[15px] leading-[21px] text-text ${className}`} data-tone={tone}>
      {children}
    </p>
  );
}

/**
 * The answer to a tap, standing where the key was: «Принято · в работе», «Напомнил». It pops in on
 * the living curve and keeps the key's room, so nothing moves under a thumb that taps twice.
 * `plate` — a full row in the state's colour (the place of a large key); otherwise quiet words.
 */
export function Receipt({ children, icon = "check", tone = "ok", plate = false, className = "", testId }: { children: ReactNode; icon?: HomeIconName; tone?: Tone; plate?: boolean; className?: string; testId?: string }) {
  return (
    <p
      className={`${styles.tone} ${styles.receipt} flex items-center justify-center gap-1.5 font-display font-bold ${plate ? "min-h-[60px] w-full text-[18px] leading-[22px]" : "min-h-[44px] text-[13px] leading-4 text-muted"} ${className}`}
      data-tone={tone}
      data-look={plate ? "plate" : undefined}
      data-testid={testId}
    >
      <HomeIcon name={icon} size={plate ? 22 : 16} weight={plate ? 2.6 : 2.2} />
      {children}
    </p>
  );
}

type ActionSize = "xl" | "lg" | "md";

/**
 * How strong a main key is drawn. A screen has one key in the brand's accent — the main deed's;
 * every other main key wears its card's own colour: `tonal` — a tinted plate, the words in the
 * tone; `strong` — filled with the tone, for the card whose deadline burns.
 */
export type KeyStrength = "tonal" | "strong";

/**
 * The strength of the main key of whatever stands inside — for the product's shared keys, which the
 * kit does not draw itself (`EmployeeKeys`, the report's row): the wrapper carries the card's
 * `tone` and the look reaches their main key. `look` null — the key stays as the product draws it.
 */
export function KeyLook({ look, tone, className = "", children }: { look: KeyStrength | null; tone: Tone; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.tone} ${styles.keys} ${className}`} data-tone={tone} data-key={look ?? undefined}>
      {children}
    </div>
  );
}

/**
 * The large button of the dashboard: `xl` 60 px — the one main action of a card, `lg` 52, `md` 48
 * for the two beside it. It is the phone's `Button` (press by scale, the iPhone's tick, the small
 * mark while loading) with a larger body and a sign from the kit. `look` with a `tone` — a main key
 * that is not the screen's one: drawn in its card's colour instead of the accent (`KeyStrength`).
 */
export function ActionButton({
  children,
  icon,
  size = "xl",
  variant = "primary",
  block = true,
  onClick,
  testId,
  className = "",
  disabled,
  look,
  tone,
}: {
  children: ReactNode;
  icon?: HomeIconName;
  size?: ActionSize;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "gold";
  block?: boolean;
  onClick?: () => void;
  testId?: string;
  className?: string;
  disabled?: boolean;
  look?: KeyStrength;
  /** the colour `look` is drawn in */
  tone?: Tone;
}) {
  return (
    <Button
      variant={variant}
      size={size === "md" ? "md" : "lg"}
      block={block}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      data-home-size={size}
      data-key={look}
      data-tone={look ? tone : undefined}
      className={`${styles.action} ${look ? styles.tone : ""} whitespace-nowrap ${className}`}
      icon={icon ? <HomeIcon name={icon} size={size === "xl" ? 24 : 20} weight={2.3} /> : undefined}
    >
      {children}
    </Button>
  );
}

/** The same body as a link — «Написать отчёт ›», «Все дела ›» where they are the main action. */
export function ActionLink({ href, children, icon, size = "lg", testId }: { href: string; children: ReactNode; icon?: HomeIconName; size?: ActionSize; testId?: string }) {
  return (
    <Link
      href={href}
      data-testid={testId}
      data-home-size={size}
      className={`${styles.action} btn-primary relative inline-flex w-full select-none items-center justify-center gap-2 px-6 font-display font-semibold tracking-[-0.01em] text-bg transition-transform duration-[120ms] ease-out active:scale-[0.97]`}
    >
      {icon ? <HomeIcon name={icon} size={size === "xl" ? 24 : 20} weight={2.3} /> : null}
      {children}
      <HapticSwitch />
    </Link>
  );
}

/**
 * The head of a group of blocks: its name in small capitals, how many, and a quiet way further
 * («Все дела ›»). The number rolls when it changes.
 */
export function SectionHead({
  title,
  count,
  tone = "muted",
  href,
  link,
  linkTestId,
}: {
  title: string;
  count?: number;
  tone?: Tone;
  href?: string;
  link?: string;
  linkTestId?: string;
}) {
  return (
    <div className="flex min-h-[28px] items-center gap-2 px-1">
      <h2 className="font-display text-[13px] font-semibold uppercase leading-4 tracking-[0.08em] text-muted">{title}</h2>
      {count !== undefined && count > 0 ? (
        <span
          className={`${styles.tone} nums rounded-full px-2 py-0.5 text-[12px] font-bold leading-4`}
          data-tone={tone}
          style={{ color: tone === "muted" ? "var(--text)" : "var(--bg)", background: tone === "muted" ? "var(--surface-2)" : "var(--tone)" }}
        >
          <RollNumber value={count} />
        </span>
      ) : null}
      {href ? (
        <Link href={href} prefetch={false} className="relative -my-2 ml-auto flex min-h-[44px] min-w-[44px] items-center justify-end text-[14px] leading-5 text-muted" data-testid={linkTestId}>
          {link ?? "Все"} ›
          <HapticSwitch />
        </Link>
      ) : null}
    </div>
  );
}

/**
 * A row that leads somewhere or carries one small move: a sign, a line of what it is, a quieter
 * line under it, and at the right edge an arrow or the caller's own `aside` (a button, a number,
 * a receipt). The one «button-row» of both homes — ways further, signals, lists inside sheets.
 * With `href` or `onPress` the words are the tap target; `aside` stays its own.
 */
export function LineRow({
  icon,
  tone = "muted",
  look = "hollow",
  lead,
  title,
  sub,
  subTone,
  tail,
  aside,
  href,
  onPress,
  arrow,
  plate = false,
  wrap = false,
  testId,
  linkTestId,
  attrs,
}: {
  icon?: HomeIconName;
  tone?: Tone;
  look?: BadgeLook;
  /** in the sign's place: a small ring, a person's circle */
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** the second line wears a state («1 просрочена») */
  subTone?: Tone;
  /** at the right edge inside the tap target: a number the row is about */
  tail?: ReactNode;
  /** at the right edge beside the tap target: the row's own small move (a button, its receipt) */
  aside?: ReactNode;
  href?: string;
  onPress?: () => void;
  /** an arrow at the right edge; by default — when the row leads somewhere and has no `aside` */
  arrow?: boolean;
  /** a raised plate of its own (a row inside a sheet); otherwise it lies flat on its card */
  plate?: boolean;
  /** the words may take two lines each instead of being cut: a row whose words are the point */
  wrap?: boolean;
  testId?: string;
  linkTestId?: string;
  attrs?: Record<`data-${string}`, string | number | undefined>;
}) {
  const leads = Boolean(href || onPress);
  const words = (
    <>
      {lead ?? (icon ? <Badge icon={icon} tone={tone} size={36} look={look} /> : null)}
      <span className="min-w-0 flex-1">
        <span className={`${wrap ? "line-clamp-2" : "block truncate"} text-[15px] font-semibold leading-5 text-text`}>{title}</span>
        {sub ? (
          <span className={`${styles.tone} nums ${wrap ? "line-clamp-2" : "block truncate"} text-[13px] leading-[18px] ${subTone ? styles.toneText : "text-muted"}`} data-tone={subTone}>
            {sub}
          </span>
        ) : null}
      </span>
      {tail}
      {(arrow ?? (leads && !aside)) ? (
        <span aria-hidden className="shrink-0 text-muted">
          <HomeIcon name="arrow" size={18} />
        </span>
      ) : null}
      {leads ? <HapticSwitch /> : null}
    </>
  );
  // the tap target is the whole height of the row (56 px), not the height of its words
  const body = `${styles.press} relative -my-2 flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2 text-left`;
  return (
    <div className={`flex min-h-[56px] items-center gap-3 px-2.5 py-2 ${plate ? "rounded-[16px] bg-surface-2" : ""}`} data-testid={testId} {...attrs}>
      {href ? (
        <Link href={href} prefetch={false} className={body} data-testid={linkTestId}>
          {words}
        </Link>
      ) : onPress ? (
        <button type="button" onClick={onPress} className={body} data-testid={linkTestId}>
          {words}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-3">{words}</span>
      )}
      {aside}
    </div>
  );
}

/**
 * A tile with a large number and a sign (D-264) — the dashboard's count of one thing. Above zero it
 * wears the colour of its state. At zero it steps back — no surface, a hairline — and says what a
 * zero means here: `zero="good"` (nothing waits, nothing is late) puts a green tick in the number's
 * place, so an empty row reads as «всё спокойно», not as a switched-off screen; `zero="plain"` — a
 * quiet nought. `calls` — the number asks for the person's move: the badge pings. The number rolls
 * and the tile gives one beat when it changes. `wide` — the leading tile of a row: the number beside
 * the sign, larger, with a `hint` under the label.
 */
export function StatTile({
  icon,
  value,
  label,
  tone,
  href,
  onPress,
  calls = false,
  wide = false,
  hint,
  zero = "plain",
  testId,
}: {
  icon: HomeIconName;
  value: number;
  label: string;
  tone: Tone;
  href?: string;
  onPress?: () => void;
  calls?: boolean;
  wide?: boolean;
  /** a short second line under the label of a wide tile: «1 просрочена» */
  hint?: string | null;
  zero?: "good" | "plain";
  testId?: string;
}) {
  const live = value > 0;
  const shownTone: Tone = live ? tone : "muted";
  // one beat per change of the number; the first number is not a change. The beat restarts by its
  // name, not by a remount: the number inside must stay mounted to roll
  const [seen, setSeen] = useState(value);
  const [beat, setBeat] = useState(0);
  if (seen !== value) {
    setSeen(value);
    setBeat((key) => key + 1);
  }
  const number = (size: string) =>
    !live && zero === "good" ? (
      <span className="flex items-center text-ok" style={{ height: wide ? 46 : 34 }} data-testid="tile-calm">
        <HomeIcon name="check" size={wide ? 30 : 26} weight={2.4} />
      </span>
    ) : (
      <span className={`${size} font-bold tracking-[-0.03em]`} style={{ color: live ? "var(--text)" : "var(--text-muted)", fontWeight: live ? undefined : 500 }}>
        <RollNumber value={value} />
      </span>
    );
  const body = (
    <>
      {wide ? (
        <span className="flex items-center gap-3">
          <Badge icon={icon} tone={shownTone} size={44} look={live ? "solid" : "bare"} ping={calls && live} />
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[15px] font-semibold leading-5 ${live ? "text-text" : "text-muted"}`}>{label}</span>
            {/* the line keeps its room: a hint coming or going moves nothing; a long one takes a second line */}
            <span className="nums line-clamp-2 min-h-4 text-[12px] leading-4" style={{ color: live && hint ? "var(--tone)" : "var(--text-muted)" }}>
              {hint ?? " "}
            </span>
          </span>
          {number("text-[44px] leading-[46px]")}
        </span>
      ) : (
        <>
          <span className="flex items-start justify-between gap-1">
            <Badge icon={icon} tone={shownTone} size={32} look={live ? "hollow" : "bare"} />
            {number("text-[34px] leading-[34px]")}
          </span>
          <span className={`mt-2 block truncate text-[13px] font-medium leading-4 ${live ? "text-text/80" : "text-muted"}`}>{label}</span>
        </>
      )}
      {href || onPress ? <HapticSwitch /> : null}
    </>
  );
  const className = `${styles.tone} ${styles.tile} ${wide ? "min-h-[68px] justify-center" : "min-h-[80px]"}`;
  const shared = { className, "data-tone": shownTone, "data-testid": testId, "data-value": value, "data-zero": live ? undefined : "", "aria-label": `${label}: ${value}` };
  const inner = (
    <>
      {/* the wash is the tile's own child: the beat's wrapper keeps a transform and would become its box */}
      {live ? <span className={styles.tint} aria-hidden /> : null}
      <span className={`flex h-full flex-col justify-between ${styles.bump}`} data-beat={beat === 0 ? undefined : beat % 2 === 1 ? "a" : "b"}>
        {body}
      </span>
    </>
  );
  if (href) {
    return (
      <Link href={href} prefetch={false} {...shared}>
        {inner}
      </Link>
    );
  }
  if (onPress) {
    return (
      <button type="button" onClick={onPress} {...shared}>
        {inner}
      </button>
    );
  }
  return <div {...shared}>{inner}</div>;
}

/** How long the arc of a ring takes to its new share. */
const RING_MS = 700;
/** The curve of the arc sampled into this many steps: each half is handed to the compositor as one linear run through them. */
const RING_STEPS = 14;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A ring that closes as a share fills (0..1), in the colour of a state; what stands inside is the
 * caller's. The arc is two half-arcs, each turning inside its own clip, so it closes by `transform`
 * alone: a change of share is one compositor animation a half (WAAPI, sampled off one curve — the
 * halves hand over at six o'clock without a seam), no repaint a frame. A full ring gives one beat.
 * `i` — its place in the screen's entrance cascade: it draws from nothing as its block comes in.
 */
export function Ring({
  share,
  tone,
  size = 84,
  stroke = 9,
  children,
  label,
  i = 0,
}: {
  share: number;
  tone: Tone;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  /** what a screen reader says for the ring */
  label?: string;
  i?: number;
}) {
  const clamped = Math.min(1, Math.max(0, share));
  const radius = (size - stroke) / 2;
  const centre = size / 2;
  // how far the round end of the arc reaches past its own angle: a half is turned this much further back to hide
  const cap = Math.ceil((Math.asin(stroke / 2 / radius) * 180) / Math.PI) + 3;
  const right = useRef<SVGSVGElement>(null);
  const left = useRef<SVGSVGElement>(null);
  const drawn = useRef<number | null>(null);
  useLayoutEffect(() => {
    // the angle of each half at a share: the right one fills noon → six, the left one six → noon
    const angles = (at: number) => ({ right: at <= 0 ? -cap : Math.min(at * 360, 180), left: Math.min(Math.max(at * 360 - 180, -cap), 180) });
    const first = drawn.current === null;
    const from = drawn.current ?? 0;
    drawn.current = clamped;
    const turn = (deg: number) => `rotate(${deg}deg)`;
    const end = angles(clamped);
    const steps = Array.from({ length: RING_STEPS + 1 }, (_, step) => angles(from + (clamped - from) * easeOut(step / RING_STEPS)));
    const timing: KeyframeAnimationOptions = { duration: RING_MS, easing: "linear", fill: "backwards", delay: first ? Math.min(i, 4) * 40 + 140 : 0 };
    const runs: Animation[] = [];
    for (const [node, side] of [
      [right.current, "right"],
      [left.current, "left"],
    ] as const) {
      if (!node) continue;
      // where it stands once the run is over; the run itself is the compositor's
      node.style.transform = turn(end[side]);
      if (from !== clamped) runs.push(node.animate(steps.map((step) => ({ transform: turn(step[side]) })), timing));
    }
    return () => {
      runs.forEach((run) => run.cancel());
      // an entrance cut short (strict mode mounts twice) starts over as an entrance
      if (first) drawn.current = null;
    };
  }, [clamped, cap, i]);
  const full = clamped >= 1;
  // a half-arc on the far side of its own clip: turned, its leading end comes into view. The trailing
  // end of a half turned back is the round start of the arc at noon — with nothing to start, at a
  // share of nought, the halves are not drawn: two stubs on an empty ring would read as a mark
  const half = (side: "right" | "left") => (
    <span className={styles.ringHalf} data-side={side} style={clamped <= 0 ? { visibility: "hidden" } : undefined}>
      <svg ref={side === "right" ? right : left} viewBox={`0 0 ${size} ${size}`} className={styles.ringArc} aria-hidden>
        <path
          d={side === "right" ? `M ${centre} ${size - stroke / 2} A ${radius} ${radius} 0 0 1 ${centre} ${stroke / 2}` : `M ${centre} ${stroke / 2} A ${radius} ${radius} 0 0 1 ${centre} ${size - stroke / 2}`}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
  return (
    <span
      className={`${styles.tone} relative inline-flex shrink-0 items-center justify-center`}
      data-tone={tone}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
      data-share={clamped.toFixed(2)}
    >
      <span className={`absolute inset-0 ${full ? styles.ringClosed : ""}`} aria-hidden>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0">
          <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={stroke} className={styles.ringTrack} />
        </svg>
        {half("right")}
        {half("left")}
      </span>
      <span className="relative flex flex-col items-center">{children}</span>
    </span>
  );
}

/** A flat meter of a share (0..1) in a state's colour — «сдали 3 из 8», a load. The fill is a transform. */
export function Meter({ share, tone, height = 8 }: { share: number; tone: Tone; height?: number }) {
  const clamped = Math.min(1, Math.max(0, share));
  return (
    <span className={`${styles.tone} ${styles.bar} block w-full`} data-tone={tone} style={{ height }} role="img" aria-label={`${Math.round(clamped * 100)} %`}>
      <span className={styles.barEnter}>
        <span className={styles.barFill} data-fixed="" style={{ "--bar-share": clamped } as CSSProperties} />
      </span>
    </span>
  );
}

/**
 * A small celebration from the middle of whatever it is put into (the parent is `relative`): a ring
 * and eight sparks in the state's colour, once per `playKey` above zero. It plays over data already
 * written and holds nothing back (principle 1a); gone from the page when it has played.
 */
export function Burst({ playKey, tone }: { playKey: number; tone: Tone }) {
  const [done, setDone] = useState(0);
  if (playKey === 0 || done === playKey) return null;
  return (
    <span key={playKey} className={`${styles.tone} ${styles.burst}`} data-tone={tone} aria-hidden data-testid="home-burst">
      <span className={styles.burstRing} />
      {SPARKS.map((spark, index) => (
        <span
          key={index}
          className={styles.spark}
          style={{ "--a": `${spark.angle}deg`, "--d": `${spark.reach}px`, animationDelay: `${spark.delay}ms` } as CSSProperties}
          // the last spark out takes the burst off the page
          onAnimationEnd={index === SPARKS.length - 1 ? () => setDone(playKey) : undefined}
        />
      ))}
    </span>
  );
}

/** Eight sparks round the circle, their reach uneven so the burst does not read as a gear. */
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315].map((angle, index) => ({ angle: angle + 12, reach: index % 2 === 0 ? 46 : 34, delay: index % 3 === 0 ? 0 : 40 + (index === 7 ? 20 : 0) }));
