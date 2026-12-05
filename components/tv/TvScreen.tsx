"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { ME_KEY } from "@/lib/people/me";
import type { Me } from "@/lib/tasks/query-core";
import { lineOf } from "@/lib/tv/feed";
import { momentOf } from "@/lib/tv/moment";
import { noticesToStamp, overlayOf } from "@/lib/tv/overlay";
import { useTvPhotos } from "@/lib/tv/photos";
import { useTvBoard, useTvCalendar, useTvFeed, useTvFocus, useTvOverlay, useTvRating, useTvState, useTvSummary } from "@/lib/tv/queries";
import { MONTH_DAYS, monthGridFrom, WEEK_FETCH_DAYS, weekFrom } from "@/lib/tv/calendar";
import {
  awakeUntil,
  calendarViewOf,
  carouselScenes,
  clockStyleOf,
  effectiveMode,
  focusRemainingMs,
  guestOf,
  isNight,
  ratingViewOf,
  roundOn,
  sceneOf,
  wallAsleep,
  weekInRound,
} from "@/lib/tv/state";
import { tickerItems } from "@/lib/tv/ticker";
import { speechOf } from "@/lib/tv/voice";
import { useNow } from "@/lib/useNow";

import { TvFrame } from "./TvFrame";
import { primeTvPhotos } from "./TvPhotos";
import { useHeartbeat, useNightReload, useOffline, useRemoteReload, useStayedUp } from "./useKiosk";

/**
 * Киоск: данные стены и её appliance-часть. Раскладку рисует `TvFrame` — чистый вид на
 * пропсах, его же на фикстурах показывает песочница `/dev/tv`.
 *
 * Что показывать, решает строка `tv_state`, а не сам киоск (D-76): фокус на сотруднике
 * с телефона директора живёт 10 минут и гаснет по часам экрана, заставка эфира — лицо,
 * часы, команда или календарь — не истекает вовсе, вид часов — цифры или стрелки (D-96).
 * Строка переживает и ночной перезапуск, и деплой, поэтому команда с пульта не теряется,
 * пока экран моргает. Посетитель от секретаря приходит той же строкой: визит поднимает её
 * версию, киоск перечитывает надпись `tv_overlay()`. Доска директора — тоже: правка доски на
 * стене поднимает версию строки, киоск перечитывает `tv_board()` (D-102). Ночь стена
 * считает по своим часам, но разбудка с пульта — отметка `awake_until` в той же строке (D-105).
 */
export function TvScreen({
  company,
  guest: initialGuest,
  logoUrl,
  role,
  me,
}: {
  company: string;
  guest: boolean;
  logoUrl: string | null;
  role: string;
  /** The profile the page has just read: every live socket of the wall waits for `["me"]` (lib/realtime). */
  me: Me;
}) {
  const queryClient = useQueryClient();
  // seeded while rendering, as RoleScope and DeskScope do on the phone and the desk: the wall's channels
  // open at once, without a first `/api/me` round trip that may fail while its Wi-Fi comes up (D-255)
  useState(() => {
    if (queryClient.getQueryData(ME_KEY) === undefined) queryClient.setQueryData(ME_KEY, me);
    return null;
  });
  // the wall's clock ticks every ten seconds: the minute on the wall is never late
  const now = useNow(10_000);
  const state = useTvState();
  const row = state.data ?? null;

  const mode = effectiveMode(row, now);
  const guest = guestOf(row, initialGuest, now);
  // the dim night clock: nobody reads the numbers, so the polls stretch and the photos rest
  const asleep = wallAsleep(row, now);

  const feed = useTvFeed();
  const summary = useTvSummary(guest, asleep);
  // the rating needs points (D-48); before the summary comes, the base decides (D-123)
  const points = summary.data?.points_enabled ?? true;
  const scene = sceneOf(row, now, points, guest);
  // the round prefetches its scenes, so a turn never lands on an empty screen (D-123)
  const round = roundOn(row, now) ? carouselScenes(points && !guest, weekInRound(row, now, guest), guest) : [];
  const focus = useTvFocus(mode !== "ether");
  // this week and the next from Monday, or six weeks from the Monday the month starts in (D-98)
  const calendarView = calendarViewOf(row);
  const calendar = useTvCalendar(
    guest,
    scene === "calendar" || round.includes("calendar"),
    calendarView === "month" ? { from: monthGridFrom(now), days: MONTH_DAYS } : { from: weekFrom(now), days: WEEK_FETCH_DAYS },
    asleep,
  );
  const overlay = useTvOverlay(asleep);
  // the director's board, only while it is on the wall (D-102) — or the week board's turn is in the round (D-144)
  const board = useTvBoard(
    guest,
    scene === "board" || round.includes("board"),
    round.length > 0 ? (row?.week_board_id ?? null) : (row?.board_id ?? null),
    asleep,
  );
  // the rating scene: the first five, the riser, the rewards (D-123)
  const rating = useTvRating(guest, scene === "rating" || round.includes("rating"), ratingViewOf(row), asleep);
  // photos of finished tasks for the round's «Фото» (D-185); never for a guest, and not while the wall sleeps
  const photos = useTvPhotos({ enabled: (scene === "photos" || round.includes("photos")) && !asleep, guest });
  // the person on the wall shows their own reports, the order its own photos, whatever its stage
  const employeeId = focus.data?.mode === "employee" ? focus.data.employee.id : null;
  const personPhotos = useTvPhotos({ enabled: mode === "employee" && employeeId !== null, guest, employeeId });
  const taskId = focus.data?.mode === "task" ? focus.data.task.id : null;
  const taskPhotos = useTvPhotos({ enabled: mode === "task" && taskId !== null, guest, taskId });
  // the round's photos load as soon as their links come: «Фото» opens on a photo, not on a blank (D-185)
  useEffect(() => {
    if (photos.data) primeTvPhotos(photos.data);
  }, [photos.data]);
  // when the wall first saw each notice: its full-screen minute and its chime count from here (D-185).
  // State set while rendering, guarded: the second pass finds nothing left to stamp.
  const [seen, setSeen] = useState<ReadonlyMap<string, number>>(() => new Map());
  const toStamp = noticesToStamp(overlay.data, now, seen);
  if (toStamp.length > 0) setSeen(new Map([...seen, ...toStamp.map((id): [string, number] => [id, now.getTime()])]));
  const offline = useOffline(summary.dataUpdatedAt, asleep);
  // waking (08:00, a person or a board put up at night, «Разбудить»): every number of the wall is read anew
  const wasAsleep = useRef(asleep);
  useEffect(() => {
    if (wasAsleep.current && !asleep) void queryClient.invalidateQueries({ queryKey: ["tv"] });
    wasAsleep.current = asleep;
  }, [asleep, queryClient]);

  useNightReload();
  useStayedUp();
  useHeartbeat(role, row?.version ?? null);
  useRemoteReload(row);

  const data = summary.data;
  const lines = (feed.data ?? []).map((event) => lineOf(event, guest));
  // the face says what runs in the band and is recomputed with the clock: news ages by itself, no timer
  // of its own; with no news it is the director's face — watchful, calm or glad by what the summary counts
  const speech = speechOf(lines, data?.today ?? { sent: 0, done: 0, in_work: 0 }, now, data ?? null);
  // a person after an order or an order after a person: the one on the wall stays until the next one's data
  // is there — one transition, not two through the ether scene underneath
  const switching = mode !== "ether" && focus.data != null && focus.data.mode !== mode && focus.isFetching;
  const focused = focus.data?.mode === "employee" && (mode === "employee" || switching) ? focus.data : null;
  const task = focus.data?.mode === "task" && (mode === "task" || switching) ? focus.data : null;

  return (
    <div className="h-dvh w-full">
      <TvFrame
        company={company}
        logoUrl={logoUrl}
        now={now}
        guest={guest}
        scene={scene}
        clock={clockStyleOf(row)}
        // the director woke the wall from the remote: the night waits till the mark (D-105)
        night={isNight(now) && !awakeUntil(row, now)}
        offline={offline}
        items={tickerItems(lines, data, now)}
        speech={speech}
        summary={data ?? null}
        focus={focused}
        task={task}
        focusRemainingMs={focusRemainingMs(row, now)}
        rating={scene === "rating" ? (rating.data ?? null) : null}
        calendar={calendar.data ?? null}
        calendarView={calendarView}
        board={scene === "board" ? (board.data ?? null) : null}
        overlay={overlayOf(overlay.data, data?.events ?? [], now, seen)}
        photos={photos.data ?? []}
        personPhotos={personPhotos.data ?? []}
        taskPhotos={taskPhotos.data ?? []}
        moment={momentOf(lines, now, guest)}
        inRound={round.length > 0}
        // only the kiosk rings: the director peeking at /tv from a laptop is not the wall
        sound={role === "tv"}
      />
    </div>
  );
}
