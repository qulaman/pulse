import type { ReactNode } from "react";

/**
 * The home dashboard's own signs (D-264): one file, one line weight, drawn on a 24 grid with round
 * ends — large enough to be read at arm's length (28–32 px in a badge). Never an emoji: a sign
 * wears the colour of its state (`currentColor`).
 */
export type HomeIconName =
  // stages of an order
  | "inbox"
  | "work"
  | "flame"
  | "alarm"
  | "rework"
  | "review"
  | "medal"
  // time
  | "clock"
  | "clockPlus"
  | "calendar"
  | "sun"
  // the day
  | "megaphone"
  | "message"
  | "report"
  | "coin"
  | "streak"
  | "phone"
  // people and the team
  | "person"
  | "people"
  | "personPlus"
  | "delegate"
  | "send"
  | "bellOff"
  | "signalOff"
  | "trophy"
  | "decision"
  // marks
  | "check"
  | "checks"
  | "x"
  | "question"
  | "plus"
  | "arrow"
  | "calm";

const PATHS: Record<HomeIconName, ReactNode> = {
  // a tray with something dropped into it: an order has come
  inbox: (
    <>
      <path d="M12 3.5v8" />
      <path d="M8.5 8.5 12 12l3.5-3.5" />
      <path d="M3.5 13.5h4.2l1.3 2.5h6l1.3-2.5h4.2" />
      <path d="M3.5 13.5v4a2.5 2.5 0 0 0 2.5 2.5h12a2.5 2.5 0 0 0 2.5-2.5v-4" />
    </>
  ),
  // a bolt: taken and going
  work: <path d="M13.2 3 5.5 13.2h5.2L9.8 21l8.7-11h-5.6z" />,
  flame: (
    <>
      <path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3.4-2.3-5.2-3.6-7.6-.6-1.1-.8-2.3-.7-3.4-2.6 1.2-4.2 3.5-4.2 6.1-1.1-.5-1.8-1.5-2-2.6C6.5 8.8 5.5 11 5.5 14.5A6.5 6.5 0 0 0 12 21z" />
      <path d="M12 21a2.8 2.8 0 0 0 2.8-2.8c0-1.5-1-2.3-2.8-4-1.8 1.7-2.8 2.5-2.8 4A2.8 2.8 0 0 0 12 21z" />
    </>
  ),
  // an alarm clock ringing: the time is up
  alarm: (
    <>
      <circle cx="12" cy="13" r="7" />
      <path d="M12 9.5V13l2.3 1.7" />
      <path d="M4 6.5 7 4M20 6.5 17 4" />
      <path d="M6.5 19 5 20.5M17.5 19l1.5 1.5" />
    </>
  ),
  rework: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20.5 4v4.5H16" />
    </>
  ),
  // an hourglass: handed in, somebody else's turn
  review: (
    <>
      <path d="M7 3.5h10M7 20.5h10" />
      <path d="M8 3.5c0 4 4 5 4 8.5s-4 4.5-4 8.5" />
      <path d="M16 3.5c0 4-4 5-4 8.5s4 4.5 4 8.5" />
    </>
  ),
  medal: (
    <>
      <circle cx="12" cy="14.5" r="5.5" />
      <path d="M8.5 3.5 6 3.5l3.2 6.2M15.5 3.5H18l-3.2 6.2" />
      <path d="m10 14.5 1.5 1.5 2.7-3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  clockPlus: (
    <>
      <path d="M20.3 10.5A8.5 8.5 0 1 0 12 20.5" />
      <path d="M12 7.5V12l2.5 1.7" />
      <path d="M18 14.5v6M15 17.5h6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 10v4a1.5 1.5 0 0 0 1.5 1.5H8l8.5 4V4.5L8 8.5H5.5A1.5 1.5 0 0 0 4 10z" />
      <path d="M19.5 9.5a3.5 3.5 0 0 1 0 5" />
      <path d="M8 15.5 9.2 20" />
    </>
  ),
  message: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" />
      <path d="M8.5 8.5h7M8.5 11.8h4.5" />
    </>
  ),
  report: (
    <>
      <path d="M7 3.5h7l4.5 4.5v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5z" />
      <path d="M14 3.5V8h4.5" />
      <path d="m8.5 14 2 2 4-4.3" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m12 7.8 1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4z" />
    </>
  ),
  // a rising run of bars: a streak
  streak: <path d="M5 19.5v-4M10 19.5v-8M15 19.5V8M20 19.5V4" />,
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.5" r="3.3" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M15.5 5.4a3.3 3.3 0 0 1 0 6.2M18 14.3a6.5 6.5 0 0 1 3.5 5.7" />
    </>
  ),
  personPlus: (
    <>
      <circle cx="10" cy="8" r="3.8" />
      <path d="M3 20.5a7 7 0 0 1 11.5-5.4" />
      <path d="M18.5 13.5v7M15 17h7" />
    </>
  ),
  // one hand to another: a task passed down
  delegate: (
    <>
      <path d="M4 8h13.5M14 4.5 17.5 8 14 11.5" />
      <path d="M20 16H6.5M10 12.5 6.5 16l3.5 3.5" />
    </>
  ),
  send: (
    <>
      <path d="M20.5 3.5 10 14" />
      <path d="M20.5 3.5 14 20.5l-4-6.5-6.5-4z" />
    </>
  ),
  bellOff: (
    <>
      <path d="M8.5 5.7A5.5 5.5 0 0 1 17.5 10v3.5M19 18H5l1.5-1.5V10c0-.7.1-1.3.3-1.9" />
      <path d="M10 21h4" />
      <path d="M3.5 3.5l17 17" />
    </>
  ),
  // the waves of a connection struck through: nothing came down the wire
  signalOff: (
    <>
      <path d="M4.5 10.5a11 11 0 0 1 3.4-2.2M11 7.1a11 11 0 0 1 8.5 3.4" />
      <path d="M8 14.2a6 6 0 0 1 3-1.6M15 13.4c.4.2.7.5 1 .8" />
      <path d="M12 18.2h.01" />
      <path d="M4 3.5l16 17" />
    </>
  ),
  trophy: (
    <>
      <path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0z" />
      <path d="M7.5 6H5a2.5 2.5 0 0 0 2.7 4.3M16.5 6H19a2.5 2.5 0 0 1-2.7 4.3" />
      <path d="M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z" />
    </>
  ),
  // a stamp: a decision waits
  decision: (
    <>
      <path d="M9.5 3.5h5v3.2c0 1.3.5 2.5 1.4 3.4l.6.6v2.8h-9v-2.8l.6-.6c.9-.9 1.4-2.1 1.4-3.4z" />
      <path d="M5 13.5h14v3.5H5zM5 20.5h14" />
    </>
  ),
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  checks: (
    <>
      <path d="M2.5 12.5 7 17l8-9" />
      <path d="M11.5 16 12.5 17l9-10" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  question: (
    <>
      <path d="M8.5 9a3.5 3.5 0 1 1 5.3 3c-1.2.7-1.8 1.5-1.8 2.8" />
      <circle cx="12" cy="18.5" r="0.7" fill="currentColor" />
    </>
  ),
  plus: <path d="M12 4.5v15M4.5 12h15" />,
  arrow: <path d="M9 5.5 15.5 12 9 18.5" />,
  // a still horizon with a low sun: nothing in hand
  calm: (
    <>
      <path d="M3 17h18M6 20.5h12" />
      <path d="M7 17a5 5 0 0 1 10 0" />
      <path d="M12 5.5v2.5M5.2 9.2 7 11M18.8 9.2 17 11" />
    </>
  ),
};

/** `size` in px; `weight` — the line (2 by default, a little heavier inside a small solid badge). */
export function HomeIcon({ name, size = 24, weight = 2 }: { name: HomeIconName; size?: number; weight?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
      data-icon={name}
    >
      {PATHS[name]}
    </svg>
  );
}

export const HOME_ICON_NAMES = Object.keys(PATHS) as HomeIconName[];
