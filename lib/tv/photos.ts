"use client";

import { useQuery } from "@tanstack/react-query";

import { aqtobeDay } from "@/lib/ai/time";
import { hmAt } from "@/lib/datetime/calendar";

/**
 * Photos from task reports on the wall (D-185). The kiosk's role reads no task tables and no
 * storage (G.5): `GET /api/tv/photos` picks the photos on the server, inside the caller's company
 * (`lib/tv/photosServer.ts`), and hands back links signed for an hour.
 */

export type TvPhoto = {
  /** The task message that carries the photo. */
  id: string;
  /** Signed link to the image, valid for an hour. */
  url: string;
  task_id: string;
  /** The person who sent the report. */
  employee_id: string;
  name: string;
  /** The task's title; null with a guest in the office. */
  title: string | null;
  /** When the photo was sent. */
  at: string;
  /** When the report was handed in (the task went to review); null while it has not been. */
  done_at?: string | null;
};

export const tvPhotoKeys = {
  recent: ["tv", "photos", "recent"] as const,
  task: (taskId: string) => ["tv", "photos", "task", taskId] as const,
  person: (employeeId: string) => ["tv", "photos", "person", employeeId] as const,
};

const dayFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric", month: "long" });

/**
 * The caption's time: «готово в 14:22» today, «готово вчера в 14:22», «готово 17 ноября» earlier in
 * the week — when the report was handed in, or when the photo was sent if it has not been.
 */
export function handedIn(photo: Pick<TvPhoto, "at" | "done_at">, now: Date): string {
  const at = new Date(photo.done_at ?? photo.at);
  const days = aqtobeDay(now) - aqtobeDay(at);
  if (days <= 0) return `готово в ${hmAt(at)}`;
  if (days === 1) return `готово вчера в ${hmAt(at)}`;
  return `готово ${dayFmt.format(at)}`;
}

/**
 * The list is asked again every ten minutes (a new report comes onto the wall within them); the
 * server signs every link anew each time, for an hour (`SIGN_SECONDS`).
 */
const REFRESH_MS = 10 * 60_000;
/**
 * A photo the wall already has keeps its link this long: a new link is a new address, and the
 * browser would download the whole photo again. Kept below the hour minus one refresh, so a link
 * on the wall never outlives its signature.
 */
export const KEEP_LINK_MS = 45 * 60_000;

export type HeldLink = { url: string; at: number };

/**
 * The list with the links the wall already holds: a known photo keeps its link until it is
 * `KEEP_LINK_MS` old, then takes the new one; a new photo takes its own. `held` is the memory of
 * links by photo id (moved here, pruned of what has aged out).
 */
export function keepLinks(photos: readonly TvPhoto[], held: Map<string, HeldLink>, now: number): TvPhoto[] {
  for (const [id, link] of held) if (now - link.at >= KEEP_LINK_MS) held.delete(id);
  return photos.map((photo) => {
    const kept = held.get(photo.id);
    if (kept) return kept.url === photo.url ? photo : { ...photo, url: kept.url };
    held.set(photo.id, { url: photo.url, at: now });
    return photo;
  });
}

/** The links this kiosk holds, across its three lists (the round, a person, an order). */
const heldLinks = new Map<string, HeldLink>();

const NONE: TvPhoto[] = [];
const hide = (): TvPhoto[] => NONE;

async function fetchPhotos(taskId: string | null, employeeId: string | null): Promise<TvPhoto[]> {
  const path = taskId
    ? `/api/tv/photos?task_id=${encodeURIComponent(taskId)}`
    : employeeId
      ? `/api/tv/photos?employee_id=${encodeURIComponent(employeeId)}`
      : "/api/tv/photos";
  // the session's cookies, as every other call of the kiosk; a failure keeps the photos already on the wall
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw new Error(`tv photos: ${res.status}`);
  const body = (await res.json()) as { photos?: TvPhoto[] };
  return Array.isArray(body.photos) ? keepLinks(body.photos, heldLinks, Date.now()) : NONE;
}

/**
 * Recent photos of finished tasks (the round's «Фото»), a person's reports (`employeeId`, the person
 * on the wall), or the photos of one task (`taskId`, an order on the wall). With a guest in the
 * office the query stops and nothing is handed out — not even what the cache still holds.
 */
export function useTvPhotos({
  enabled,
  guest,
  taskId = null,
  employeeId = null,
}: {
  enabled: boolean;
  guest: boolean;
  taskId?: string | null;
  employeeId?: string | null;
}) {
  return useQuery({
    queryKey: taskId ? tvPhotoKeys.task(taskId) : employeeId ? tvPhotoKeys.person(employeeId) : tvPhotoKeys.recent,
    queryFn: () => fetchPhotos(taskId, employeeId),
    enabled: enabled && !guest,
    staleTime: REFRESH_MS,
    refetchInterval: REFRESH_MS,
    // a stopped query still answers from its cache: a guest gets an empty list instead
    select: guest ? hide : undefined,
  });
}
