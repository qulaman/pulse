import type { ReactNode } from "react";

import type { CalendarView, ClockStyle, TvScene } from "@/lib/tv/state";

/**
 * A scene of the wall as a small picture, for the remotes (the phone's «Стена сейчас» and scene tiles, the
 * computer's scene cards): drawn in the wall's own language (D-243) — rounded planes on the dark wall, the band of
 * two plates at the bottom, the mark as a dot in a ring, «today» framed in the accent, points in gold. One inline
 * SVG, 16:9, as wide as its box; no script, no state, no motion.
 *
 * The wall is always dark, whatever the theme of the screen the picture stands on, so its tones are the wall's own;
 * the accent and the gold are the company's (`--accent`, `--gold`).
 */

/** What the picture shows: a scene of the wall, or what lies over the scenes. */
export type ThumbKind = TvScene | "round" | "person" | "task" | "night" | "welcome";

const WALL = "#0b0f14";
const PLANE = "#161d27";
const RAISED = "#232c39";
const INK = "#e6e9ee";
const MUTED = "#7f8a98";
const ACCENT = "var(--accent)";
const GOLD = "var(--gold)";

/** A bar of text: a name, a title, a line of words. */
function Bar({ x, y, w, h = 4, fill = INK, opacity = 1 }: { x: number; y: number; w: number; h?: number; fill?: string; opacity?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} opacity={opacity} />;
}

/** The band: the news plate with the mark, the clock plate beside it. */
function Band({ clock = true }: { clock?: boolean }) {
  return (
    <>
      <rect x="6" y="76" width={clock ? 108 : 148} height="9" rx="3.2" fill={PLANE} />
      <circle cx="12" cy="80.5" r="2.1" fill="none" stroke={ACCENT} strokeWidth="0.9" />
      <circle cx="12" cy="80.5" r="0.8" fill={ACCENT} />
      <Bar x={18} y={79.2} w={clock ? 62 : 90} h={2.6} fill={MUTED} opacity={0.7} />
      {clock ? (
        <>
          <rect x="117" y="76" width="37" height="9" rx="3.2" fill={RAISED} />
          <Bar x={122} y={79.2} w={8} h={2.6} fill={MUTED} />
          <Bar x={135} y={78.6} w={14} h={3.8} />
        </>
      ) : null}
    </>
  );
}

/** The mark: a dot in a ring, with the faint orbit of its field. */
function Mark({ cx, cy, r, tone = ACCENT }: { cx: number; cy: number; r: number; tone?: string }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r * 1.75} fill="none" stroke={INK} strokeWidth="0.5" strokeDasharray="0.8 2.4" opacity="0.28" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={tone} strokeWidth={r * 0.17} />
      <circle cx={cx} cy={cy} r={r * 0.34} fill={tone} />
    </>
  );
}

const WEEK_BARS = [3, 6, 0, 5, 8, 2, 10];

function Face() {
  return (
    <>
      <text x="9" y="47" fontSize="38" fontWeight="700" fill={INK} style={{ fontVariantNumeric: "tabular-nums" }}>
        9
      </text>
      <rect x="35" y="16" width="0.8" height="33" fill={MUTED} opacity="0.45" />
      <Bar x={41} y={18} w={36} h={4.2} />
      {WEEK_BARS.map((height, i) => {
        const today = i === WEEK_BARS.length - 1;
        return (
          <g key={i}>
            {today ? <rect x={40.2 + i * 6.6} y="27.5" width="6" height="22" rx="1.8" fill={RAISED} stroke={ACCENT} strokeWidth="0.7" /> : null}
            {height > 0 ? <rect x={41.7 + i * 6.6} y={45 - height} width="3" height={height} rx="0.9" fill={today ? INK : MUTED} opacity={today ? 1 : 0.7} /> : null}
            <rect x={41.2 + i * 6.6} y="45.6" width="4" height="0.7" fill={MUTED} opacity="0.5" />
          </g>
        );
      })}
      <rect x="9" y="56" width="68" height="11" rx="3.4" fill={PLANE} />
      <Bar x={13} y={59.6} w={14} h={3.8} />
      <Bar x={31} y={59.6} w={38} h={3.8} fill={MUTED} />
      <Mark cx={122} cy={34} r={13} />
      <Bar x={104} y={61} w={36} h={4.4} />
      <Band />
    </>
  );
}

function Clock({ clock }: { clock: ClockStyle }) {
  if (clock === "analog") {
    return (
      <>
        <circle cx="46" cy="39" r="27" fill={PLANE} />
        <circle cx="46" cy="39" r="27" fill="none" stroke={INK} strokeWidth="1.6" opacity="0.85" />
        <path d="M46 39V21M46 39l13 8" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="46" cy="39" r="1.8" fill={INK} />
        <Bar x={92} y={28} w={50} h={7} />
        <Bar x={92} y={41} w={36} h={4.6} fill={MUTED} />
        <Band clock={false} />
      </>
    );
  }
  return (
    <>
      <text x="8" y="50" fontSize="44" fontWeight="700" fill={INK} letterSpacing="-1.5" style={{ fontVariantNumeric: "tabular-nums" }}>
        12:30
      </text>
      <Bar x={10} y={59} w={64} h={5} />
      <Band clock={false} />
    </>
  );
}

function Team() {
  return (
    <>
      <Bar x={8} y={7} w={26} h={4} />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = 8 + (i % 3) * 49;
        const y = 16 + Math.floor(i / 3) * 29;
        return (
          <g key={i}>
            <rect x={x} y={y} width="46" height="26" rx="4" fill={PLANE} />
            <Bar x={x + 4} y={y + 4.5} w={22 + (i % 2) * 8} h={4.2} />
            <Bar x={x + 4} y={y + 11.5} w={16 + (i % 3) * 5} h={2.6} fill={MUTED} />
            <Bar x={x + 4} y={y + 19} w={4} h={3.4} />
            <Bar x={x + 10} y={y + 19.4} w={22} h={2.6} fill={MUTED} />
          </g>
        );
      })}
      <Band />
    </>
  );
}

/** The drawn week, a column per day — its left edge, its width, its meetings: today is the second, the widest. */
const WEEK_COLUMNS: { x: number; w: number; rows: number[] }[] = [
  { x: 7, w: 13, rows: [] },
  { x: 21.4, w: 34, rows: [20, 26, 22] },
  { x: 56.8, w: 22, rows: [14] },
  { x: 80.2, w: 22, rows: [15] },
  { x: 103.6, w: 22, rows: [13, 15] },
  { x: 127, w: 13, rows: [] },
  { x: 141.4, w: 12, rows: [] },
];

function Calendar({ view }: { view: CalendarView }) {
  if (view === "month") {
    return (
      <>
        <Bar x={8} y={7} w={30} h={4} />
        {Array.from({ length: 35 }, (_, i) => {
          const today = i === 8;
          return (
            <g key={i}>
              <rect
                x={8 + (i % 7) * 20.8}
                y={15 + Math.floor(i / 7) * 11.6}
                width="19.4"
                height="10.2"
                rx="2"
                fill={today ? RAISED : PLANE}
                stroke={today ? ACCENT : "none"}
                strokeWidth="0.8"
                opacity={i < 7 ? 0.55 : 1}
              />
              <Bar x={10.4 + (i % 7) * 20.8} y={17 + Math.floor(i / 7) * 11.6} w={3.6} h={2.4} fill={today ? ACCENT : INK} opacity={i < 7 ? 0.5 : 0.9} />
              {i % 5 === 3 && i > 7 ? <Bar x={10.4 + (i % 7) * 20.8} y={21.2 + Math.floor(i / 7) * 11.6} w={12} h={1.9} fill={MUTED} /> : null}
            </g>
          );
        })}
        <Band />
      </>
    );
  }
  return (
    <>
      <Bar x={8} y={6.5} w={30} h={4} />
      {WEEK_COLUMNS.map((column, i) => {
        const left = column.x;
        const today = i === 1;
        return (
          <g key={i} opacity={i === 0 ? 0.5 : 1}>
            <rect x={left} y="14" width={column.w} height="58" rx="3.4" fill={today ? RAISED : PLANE} stroke={today ? ACCENT : "none"} strokeWidth="0.9" opacity={column.rows.length === 0 ? 0.6 : 1} />
            <Bar x={left + 2.6} y={17.5} w={5} h={2.2} fill={MUTED} />
            <Bar x={left + 2.6} y={22} w={4.6} h={5} fill={today ? ACCENT : INK} />
            {column.rows.map((width, row) => (
              <g key={row}>
                {today && row === 1 ? <rect x={left + 1.4} y={30.6 + row * 12} width={column.w - 2.8} height="10.4" rx="2" fill={ACCENT} opacity="0.28" /> : null}
                <Bar x={left + 2.6} y={32.4 + row * 12} w={8} h={2.6} />
                <Bar x={left + 2.6} y={36.8 + row * 12} w={Math.min(width, column.w - 5.2)} h={2.4} fill={today && row === 1 ? INK : MUTED} />
              </g>
            ))}
          </g>
        );
      })}
      <Band />
    </>
  );
}

function Rating() {
  return (
    <>
      <Bar x={8} y={7} w={34} h={4} />
      <Bar x={9} y={18} w={7} h={7} fill={MUTED} />
      <Bar x={20} y={18} w={42} h={7} />
      <text x="8" y="56" fontSize="29" fontWeight="700" fill={GOLD} letterSpacing="-0.8" style={{ fontVariantNumeric: "tabular-nums" }}>
        420
      </text>
      <Bar x={9} y={63} w={52} h={3.2} fill={MUTED} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x="92" y={15 + i * 14.4} width="60" height="12.4" rx="3.4" fill={PLANE} />
          <Bar x={96} y={19.4 + i * 14.4} w={3.4} h={3.6} fill={MUTED} />
          <Bar x={103} y={19.4 + i * 14.4} w={20 + (i % 2) * 6} h={3.6} />
          <Bar x={137} y={19.4 + i * 14.4} w={11} h={3.6} fill={GOLD} />
        </g>
      ))}
      <Band />
    </>
  );
}

function Board() {
  return (
    <>
      <Bar x={9} y={9} w={56} h={6} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          {i === 1 ? <rect x="7" y={21.6 + i * 12.4} width="118" height="10.4" rx="2.6" fill={ACCENT} opacity="0.26" /> : null}
          <circle cx="12.5" cy={26.8 + i * 12.4} r="1.7" fill={i === 1 ? ACCENT : MUTED} />
          <Bar x={18} y={24.8 + i * 12.4} w={[70, 96, 58, 82][i]} h={4} opacity={i === 1 ? 1 : 0.85} />
        </g>
      ))}
      <Bar x={136} y={9} w={16} h={4} fill={MUTED} />
      <Band clock={false} />
    </>
  );
}

function Photos() {
  return (
    <>
      <rect x="6" y="6" width="148" height="66" rx="5" fill={PLANE} />
      <path d="M6 58l34-26 26 20 22-15 66 30v0a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill={RAISED} />
      <circle cx="122" cy="24" r="7" fill={MUTED} opacity="0.45" />
      <Bar x={12} y={62} w={46} h={4} />
      <Band />
    </>
  );
}

/** A person on the wall: the name, three good numbers of the week, the orders in rows. */
function Person() {
  return (
    <>
      <Bar x={9} y={10} w={70} h={8} />
      <Bar x={9} y={23} w={44} h={3.6} fill={MUTED} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Bar x={9 + i * 26} y={34} w={10} h={9} fill={i === 2 ? GOLD : INK} />
          <Bar x={9 + i * 26} y={47} w={18} h={2.6} fill={MUTED} />
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="92" y={11 + i * 15.6} width="60" height="13" rx="3.4" fill={PLANE} />
          <Bar x={96} y={15.8 + i * 15.6} w={[40, 30, 46][i]} h={3.6} />
        </g>
      ))}
      <Bar x={9} y={61} w={56} h={3.6} fill={MUTED} />
      <Band />
    </>
  );
}

/** One order on the wall: its title and its stages. */
function Task() {
  return (
    <>
      <Bar x={9} y={11} w={96} h={8} />
      <Bar x={9} y={24} w={62} h={8} />
      <Bar x={9} y={38} w={40} h={3.6} fill={MUTED} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={9 + i * 36} y="51" width="32" height="13" rx="3.4" fill={i === 1 ? ACCENT : PLANE} opacity={i === 1 ? 0.3 : 1} />
          <Bar x={13 + i * 36} y={55.6} w={[18, 22, 16, 20][i]} h={3.6} fill={i <= 1 ? INK : MUTED} />
        </g>
      ))}
      <Band />
    </>
  );
}

function Night() {
  return (
    <g opacity="0.34">
      <text x="80" y="50" fontSize="34" fontWeight="700" fill={INK} textAnchor="middle" style={{ fontVariantNumeric: "tabular-nums" }}>
        23:10
      </text>
      <Bar x={58} y={58} w={44} h={3.6} fill={MUTED} />
    </g>
  );
}

/** The welcome a guest sees in place of «Сегодня»: the company's name and the time, nothing of the team's. */
function Welcome() {
  return (
    <>
      <Bar x={12} y={30} w={84} h={10} />
      <Bar x={12} y={46} w={52} h={5} fill={MUTED} />
      <Mark cx={128} cy={40} r={11} />
      <Band clock />
    </>
  );
}

/** The round: the wall's scenes one behind another, and the turn. */
function Round() {
  return (
    <>
      <rect x="44" y="12" width="92" height="52" rx="5" fill={PLANE} opacity="0.5" />
      <rect x="34" y="19" width="92" height="52" rx="5" fill={PLANE} opacity="0.8" />
      <rect x="24" y="26" width="92" height="52" rx="5" fill={RAISED} />
      <Bar x={30} y={33} w={34} h={5} />
      <Bar x={30} y={43} w={52} h={3.4} fill={MUTED} />
      <path d="M96 60a10 10 0 1 0-3-12" fill="none" stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M89 44.5l4 3.8 4.4-3.6" fill="none" stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

export function SceneThumb({
  kind,
  clock = "digital",
  calendar = "week",
  className = "",
}: {
  kind: ThumbKind;
  /** How the wall draws its clock (the «Часы» scene). */
  clock?: ClockStyle;
  /** The calendar's view on the wall. */
  calendar?: CalendarView;
  className?: string;
}) {
  const scene: Record<ThumbKind, () => ReactNode> = {
    face: () => <Face />,
    clock: () => <Clock clock={clock} />,
    team: () => <Team />,
    calendar: () => <Calendar view={calendar} />,
    rating: () => <Rating />,
    board: () => <Board />,
    photos: () => <Photos />,
    round: () => <Round />,
    person: () => <Person />,
    task: () => <Task />,
    night: () => <Night />,
    welcome: () => <Welcome />,
  };
  return (
    <svg viewBox="0 0 160 90" className={`block h-auto w-full ${className}`} aria-hidden data-thumb={kind}>
      <rect width="160" height="90" fill={WALL} />
      {scene[kind]()}
    </svg>
  );
}
