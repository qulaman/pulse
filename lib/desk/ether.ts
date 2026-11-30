/**
 * «Объявления» on the desk: who has read what, and what still waits for the delivery window
 * (D-38, D-129). Pure: the same acks and the same outbox as the phone's Эфир, read for a table.
 */

import { aqtobeDay } from "@/lib/ai/time";

export type Reach<P> = { seen: number; of: number; missing: P[] };

/**
 * How far an announcement got among the people working now: an ack of a person since fired
 * counts for nobody, so the figure never reads «10 из 9».
 */
export function reachOf<P extends { id: string }>(acks: readonly { user_id: string }[], team: readonly P[]): Reach<P> {
  const read = new Set(acks.map((ack) => ack.user_id));
  const missing = team.filter((person) => !read.has(person.id));
  return { seen: team.length - missing.length, of: team.length, missing };
}

export type EtherParts<T> = { held: { item: T; until: string }[]; sent: T[] };

/**
 * What still waits and what has gone. The soonest to go first, then the newest; a moment already
 * past is no longer waiting, whatever the last read of the outbox said.
 */
export function splitEther<T extends { id: string; created_at: string }>(items: readonly T[], held: Readonly<Record<string, string>> | undefined, now: Date): EtherParts<T> {
  const parts: EtherParts<T> = { held: [], sent: [] };
  for (const item of items) {
    const until = held?.[item.id];
    if (until && new Date(until) > now) parts.held.push({ item, until });
    else parts.sent.push(item);
  }
  parts.held.sort((a, b) => a.until.localeCompare(b.until));
  parts.sent.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return parts;
}

/** The announcement «Сегодня» shows: with `until` — it still waits for the delivery window. */
export type EtherPin<T> = { item: T; until: string | null };

/**
 * «Эфир» on «Сегодня» (D-235): the announcement that matters now — the one waiting for the delivery
 * window (the soonest to go), else today's last — and how many more today holds, waiting or gone.
 * An announcement of another day is not today's news: none of today — nothing to show.
 */
export function etherToday<T extends { id: string; created_at: string }>(items: readonly T[], held: Readonly<Record<string, string>> | undefined, now: Date): { pin: EtherPin<T> | null; more: number } {
  const parts = splitEther(items, held, now);
  const day = aqtobeDay(now);
  const today = parts.sent.filter((item) => aqtobeDay(new Date(item.created_at)) === day);
  const waiting = parts.held[0];
  if (waiting) return { pin: { item: waiting.item, until: waiting.until }, more: parts.held.length - 1 + today.length };
  const last = today[0];
  return last ? { pin: { item: last, until: null }, more: today.length - 1 } : { pin: null, more: 0 };
}

const squash = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ");

/**
 * The announcement a line of the wall tells. The line is born with it, in one transaction
 * (tv_events_announcement): the same moment, its words squashed and cut to 120 with «…»
 * (lib/tv/feed). Both must agree — two announcements of one second are told apart by their words.
 */
export function announcementOfLine<T extends { created_at: string; transcript: string | null }>(line: { at: Date; detail: string | null }, items: readonly T[]): T | undefined {
  const detail = line.detail ?? "";
  return items.find((item) => {
    if (Math.abs(line.at.getTime() - new Date(item.created_at).getTime()) > 5_000) return false;
    const words = squash(item.transcript);
    return detail.endsWith("…") ? words.startsWith(detail.slice(0, -1)) : words === detail;
  });
}
