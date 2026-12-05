import { memo, useCallback, useEffect, useRef, useState } from "react";

import type { MascotAct, MascotState } from "@/components/brand/Mascot";
import { EventSheet } from "@/components/calendar/EventSheet";
import type { BallsShow, OrbitId } from "@/components/pulse/OrbitBalls";
import { ThreadSheet } from "@/components/tasks/thread/ThreadSheet";
import { springs } from "@/lib/design/tokens";
import type { BoardTask } from "@/lib/pulse/board";
import { wakeDeepRest } from "@/lib/useDeepRest";

/**
 * The home stage both faces stand on — Пульс for the director, Лента for everybody else (D-57,
 * D-62): the words above the head, the face in the middle, the cards under it. One set of sizes,
 * springs and rules, so the two screens move the same way.
 */

/** idle — the face asleep in the middle; ring — awake, the balls orbit it; panel — one ball opened as a card under the row of balls. */
export type Mode = "idle" | "ring" | "panel";

export const FACE = 128;
export const FACE_SMALL = 88;
/** Distance from the face's centre to the balls' centres. */
export const RING_RADIUS = 124;
/** From the face's box down to the row of balls under it. */
export const ROW_GAP = 4;
/** How long a line of news stays over the head before the face says where things stand again, or dozes off. */
export const NEWS_MS = 9_000;
/** The face jumps for joy this long — a batch landed (D-82), a medal (D-110). */
export const CHEER_MS = 1_800;
/**
 * The spring the face rides when the mode changes; the words above it and the cards under it ride
 * the same one, so the three bands move together instead of the outer two jumping (D-60). A
 * thing's spring: it lands without a bounce (D-166).
 */
export const BAND_SPRING = springs.object;
/**
 * Another ball's content in the same card: the old is gone in a blink, the new shows right after it
 * (it rises on the band's spring from the first frame) — they never stand one over the other.
 */
export const SWAP_OUT = { duration: 0.05, ease: "easeOut" } as const;
export const SWAP_IN = { duration: 0.16, delay: 0.05, ease: "easeOut" } as const;

/**
 * What a tap does not change renders only when what it is given changes (D-178): every tap drew
 * the whole screen again — the sheets and the thread too.
 */
export const QuietEventSheet = memo(EventSheet);
export const QuietThreadSheet = memo(ThreadSheet);

/**
 * An open ball is a job the face does by hand while the panel is open (D-82): it ticks off the
 * tasks on a clipboard, answers a message, shouts into Эфир through a megaphone, tears a page off
 * the calendar, serves the secretary's errands; the week's first five make it glad (D-123).
 */
export const PANEL_FACE: Record<OrbitId, MascotState> = {
  tasks: "checking",
  messages: "chatting",
  ether: "announcing",
  calendar: "scheduling",
  secretary: "serving",
  rating: "happy",
};

/** On Лента Эфир is heard, not shouted: the megaphone belongs to whoever speaks to everyone (D-110). */
export const PANEL_FACE_HEARD: Record<OrbitId, MascotState> = { ...PANEL_FACE, ether: "tuned" };

/** The face's box: wide enough for the orbit on the ring, the face and its margin otherwise. */
export function faceBox(mode: Mode, faceSize: number): number {
  return mode === "ring" ? RING_RADIUS * 2 + 84 : faceSize + 24;
}

/**
 * Where the balls are (D-178): in a row under the small face over a card, orbiting on the ring,
 * inside the head at rest; `hidden` — none, whatever was out goes into the head (a phrase in hand
 * on Пульс owns the face).
 */
export function ballsShowOf(mode: Mode, cardOpen: boolean, hidden = false): BallsShow | null {
  if (cardOpen) return "row";
  if (hidden) return null;
  return mode === "idle" ? "rest" : "ring";
}

/**
 * A change on the board as a line of news (D-231): the face says it over its head, where it says
 * everything else, for `NEWS_MS` — or until `dismiss`. An opening line is the summary, never news;
 * `held` keeps the news back while something else says the same thing. `onGone` — the news has had
 * its time or was sent away: the screen says where things stand again.
 */
export function useNews<L extends { id: string; opening: boolean }>(line: L | null, held = false, onGone?: () => void): { news: L | null; dismiss: () => void } {
  const [expired, setExpired] = useState<string | null>(null);
  const news = line && !line.opening && line.id !== expired && !held ? line : null;
  const newsId = news?.id ?? null;
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);
  useEffect(() => {
    if (!newsId) return;
    const timer = setTimeout(() => {
      setExpired(newsId);
      gone.current?.();
    }, NEWS_MS);
    return () => clearTimeout(timer);
  }, [newsId]);
  const dismiss = useCallback(() => {
    if (!newsId) return;
    setExpired(newsId);
    gone.current?.();
  }, [newsId]);
  return { news, dismiss };
}

/**
 * The thread a home screen opens over itself (D-64 §5): the screen underneath is never unmounted,
 * so the deck, the balls and the face are where they were when the sheet closes. It carries whose
 * department the task is and who holds it: a department's status lines name its head (D-222).
 */
export type HomeThread = Pick<BoardTask, "id" | "title" | "department_id" | "assignee_id">;

export function useHomeThread(): { thread: HomeThread | null; openThread: (task: BoardTask) => void; closeThread: () => void } {
  const [thread, setThread] = useState<HomeThread | null>(null);
  const openThread = useCallback(
    (task: BoardTask) => setThread({ id: task.id, title: task.title, department_id: task.department_id, assignee_id: task.assignee_id }),
    [],
  );
  const closeThread = useCallback(() => setThread(null), []);
  return { thread, openThread, closeThread };
}

/** The news gone and the face back to sleep (`asleep`): it dozes off with a yawn, as it does when tapped to rest. */
export function useYawnAfterNews(newsUp: boolean, asleep: boolean, play: (act: MascotAct) => void): void {
  const hadNews = useRef(false);
  useEffect(() => {
    const had = hadNews.current;
    hadNews.current = newsUp;
    if (had && !newsUp && asleep) play("yawn");
  }, [newsUp, asleep, play]);
}

/** News on the board wakes whatever has gone still on the screen (lib/useDeepRest.ts), as a touch does. */
export function useWakeOnNews(line: { id: string; opening: boolean } | null): void {
  const newsId = line && !line.opening ? line.id : null;
  useEffect(() => {
    if (newsId) wakeDeepRest();
  }, [newsId]);
}
