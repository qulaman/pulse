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
  lead = false,
}: {
  tone: Tone;
  weight?: CardWeight;
  /** the one card that leads its screen: in the calm look it alone keeps the colour and the light (`kit/look`) */
  lead?: boolean;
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
    <div className={`${styles.tone} ${styles.card} ${className}`} data-tone={tone} data-weight={weight} data-stage={stage} data-lead={lead ? "" : undefined} data-testid={testId}>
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
 * How a main key is drawn when it is not the screen's one key in the brand's accent: `plain` — one
 * strong neutral plate (light on the card, white words, an outline), the same in every stage of the
 * card and in both looks. The stage is the card's to say — its sign, its word, the figure of its
 * deadline — never the key's. `tonal` and `strong` are the names this look had while a key wore its
 * card's colour: they draw the same plate.
 */
export type KeyStrength = "plain" | "tonal" | "strong";

/**
 * The look of the main key of whatever stands inside — for the product's shared keys, which the kit
 * does not draw itself (`EmployeeKeys`, `DirectorKeys`, the report's row): the look reaches their
 * main key (whatever they draw in the accent, and the first key of a one-row set). `look` null — the
 * key stays as the product draws it, in the accent: the one such key of a screen, on the card that
 * leads it. `tone` and `row` change nothing drawn (a key does not wear a stage).
 */
export function KeyLook({ look, tone = "muted", row = false, className = "", children }: { look: KeyStrength | null; tone?: Tone; row?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.tone} ${styles.keys} ${className}`} data-tone={tone} data-key={look ? "plain" : undefined} data-row={row ? "" : undefined}>
      {children}
    </div>
  );
}

/**
 * The large button of the dashboard: `xl` 60 px — the one main action of a card, `lg` 52, `md` 48
 * for the two beside it. It is the phone's `Button` (press by scale, the iPhone's tick, the small
 * mark while loading) with a larger body and a sign from the kit. `look` — a main key that is not
 * the screen's one: the neutral strong plate instead of the accent (`KeyStrength`).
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
      data-key={look ? "plain" : undefined}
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
        <span className={`${styles.tone} ${styles.count} nums rounded-full px-2 py-0.5 text-[12px] font-bold leading-4`} data-tone={tone}>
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
 * quiet nought (a tile whose word is the unit: «0 очков»); `zero="blank"` — no figure at all, the
 * sign and the word alone (a count of orders: «В работе» with nothing in it). `calls` — the number asks for the person's move: the badge pings. The number rolls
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
  zero?: "good" | "plain" | "blank";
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
  // a count of orders at nought says it without the figure: the sign and the word, stepped back. The
  // number stays mounted and only fades — it rolls up from nought when the first one comes
  const blank = !live && zero === "blank";
  const number = (size: string) =>
    !live && zero === "good" ? (
      <span className="flex items-center text-ok" style={{ height: wide ? 46 : 34 }} data-testid="tile-calm">
        <HomeIcon name="check" size={wide ? 30 : 26} weight={2.4} />
      </span>
    ) : (
      <span
        className={`${size} font-bold tracking-[-0.03em] transition-opacity duration-[400ms] ease-out`}
        style={{ color: live ? "var(--text)" : "var(--text-muted)", fontWeight: live ? undefined : 500, opacity: blank ? 0 : 1 }}
        aria-hidden={blank || undefined}
        data-testid={blank ? "tile-blank" : undefined}
      >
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
 * halves hand over at six o'clock without a seam), no repaint a frame.
 * `i` — its place in the screen's entrance cascade: it draws from nothing as its block comes in; on
 * a home that came back by the history (`data-stand` on its root, `useStand`) it stands drawn at once.
 *
 * `party` — the key of a closing worth a celebration (D-264): each change of it plays one — as the
 * arc comes round, a light flashes along the ring and leaves it wide, sparks fly off its edge in two
 * rounds and the ring beats twice, large and then smaller; about 1,4 s, over data already written
 * (principle 1a), and nothing of it stays on the page. A ring that is full when it is first drawn only stands full: the celebration is
 * of the closing, not of a closed ring.
 */
export function Ring({
  share,
  tone,
  size = 84,
  stroke = 9,
  children,
  label,
  i = 0,
  party = 0,
}: {
  share: number;
  tone: Tone;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  /** what a screen reader says for the ring */
  label?: string;
  i?: number;
  /** each change of it celebrates a closing once; the key it is first drawn with is not one */
  party?: number;
}) {
  const clamped = Math.min(1, Math.max(0, share));
  // the celebration seen last: the one the ring was first drawn with is not played
  const [partied, setPartied] = useState(party);
  const partying = party !== partied;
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
    // a home that came back by the history stands ready: the ring is drawn where it is, not from nothing
    const stands = first && Boolean(right.current?.closest("[data-stand]"));
    const from = stands ? clamped : (drawn.current ?? 0);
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
    return () => runs.forEach((run) => run.cancel());
  }, [clamped, cap, i]);
  // an entrance cut short (strict mode mounts twice) starts over as an entrance — a change of the
  // share right after the first draw does not: the arc goes on from where it stands
  useLayoutEffect(
    () => () => {
      drawn.current = null;
    },
    [],
  );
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
      <span className={`absolute inset-0 ${partying ? styles.ringClosed : ""}`} aria-hidden>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0">
          <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={stroke} className={styles.ringTrack} />
        </svg>
        {half("right")}
        {half("left")}
      </span>
      {partying ? (
        <span key={party} className={styles.ringParty} aria-hidden data-testid="home-ring-party">
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={styles.ringFlash}>
            <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={stroke} />
          </svg>
          {RING_SPARKS.map((spark, index) => (
            <span
              key={index}
              className={styles.ringSpark}
              style={{ "--a": `${spark.angle}deg`, "--r": `${radius}px`, "--d": `${Math.round(size * spark.reach)}px`, "--s": `${Math.max(3, Math.round(size * (index % 2 === 0 ? 0.1 : 0.07)))}px`, animationDelay: `${RING_PARTY_MS + spark.delay}ms` } as CSSProperties}
              // the last spark out takes the celebration off the page
              onAnimationEnd={index === RING_SPARKS.length - 1 ? () => setPartied(party) : undefined}
            />
          ))}
        </span>
      ) : null}
      <span className="relative flex flex-col items-center">{children}</span>
    </span>
  );
}

/** When the celebration of a closing starts after the share changed: the arc is nearly round by then (`RING_MS`). */
const RING_PARTY_MS = 500;
/** Fourteen sparks off the ring's edge in two rounds — the far ones with the large beat, the near ones with the second — their reach (a share of the ring's size) and start uneven; the last one out is the latest. */
const RING_SPARKS = Array.from({ length: 14 }, (_, index) => ({ angle: index * (360 / 14) + 8, reach: index % 2 === 0 ? 0.42 : 0.24, delay: index === 13 ? 300 : index % 2 === 0 ? (index % 3) * 35 : 210 + (index % 3) * 30 }));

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
