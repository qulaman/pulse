"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";

import { DoorLamp, doorWords } from "@/components/desk/errands/Door";
import { useSettled } from "@/components/desk/ui/SideNav";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { Bone } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { aqtobeMinutes } from "@/lib/ai/time";
import { DIRECTOR_BUSY_ROOT } from "@/lib/calendar/secretary";
import { addDays, humanYmd, todayYmd, type Ymd } from "@/lib/datetime/calendar";
import { dayWindows, holdBlock, lengthWords, minuteHm, windowCopy, windowDayOf, type BusyBlock, type DatedWindow, type Door, type WindowDay } from "@/lib/desk/busy";

import { useDirectorDoor } from "./DirectorBusyLine";
import { useWorkHours } from "./useDirectorBusy";

/*
 * What «Окна директора» gave the secretary (D-180), kept in the column beside her week (D-256): the
 * director's door now — the lamp and the words of «Стойка» (D-175) — and the free windows of the day
 * she looks at, each copied for a call with a click. His meetings themselves are on the grid; his
 * private time there is hatched «Занят». «Не беспокоить» is no free window; a day without his
 * meetings is «нет встреч» — the calendar knows meetings only, never «весь день свободен».
 */

/** The director's busy time as the page reads it (`useDirectorBusy`): the days on screen. */
export type BusyFeed = { status: "loading" | "error" | "ready"; blocks: Map<Ymd, BusyBlock[]>; onRetry: () => void };

/** A window put on the clipboard for a call: «Свободен завтра, 12:30–14:00». */
async function copyWindow(window: DatedWindow, now: Date): Promise<void> {
  const text = windowCopy(window, now);
  try {
    await navigator.clipboard.writeText(text);
    toast(`Скопировал: ${text}`);
  } catch {
    toast("Браузер не дал скопировать — время на экране");
  }
}

/** The day's line: how long he is free, or why he is not. */
function dayWords(kind: WindowDay, day: ReturnType<typeof dayWindows>, closed: BusyBlock | null): { text: string; tone?: "ok" | "dnd" } | null {
  if (kind === "past") return { text: "день прошёл" };
  if (kind === "off") return { text: "выходной" };
  if (kind === "today" && closed) return { text: closed.end >= 24 * 60 ? "не беспокоить" : `не беспокоить до ${minuteHm(closed.end)}`, tone: "dnd" };
  if (!day.busy) return { text: "нет встреч" };
  if (day.free === 0) return { text: kind === "today" ? "занят до конца дня" : "занят весь день" };
  return { text: kind === "today" ? `свободен ещё ${lengthWords(day.free)}` : `свободен ${lengthWords(day.free)}`, tone: "ok" };
}

const DOOR_TITLE: Record<Door["state"], string> = {
  free: "Директор свободен",
  busy: "Директор на встрече",
  dnd: "Не беспокоить",
};

/**
 * The head of the secretary's column (D-256, from D-180's «Окна директора»): the door now, then
 * «Окна директора» of the day she looks at (`day` — the week's wide day, else today) from the page's
 * read of the days on screen (`busy`) — the free windows inside the working hours, his busy time
 * outside them in words, each window copied for a call. With several directors their busy time is
 * one: a window is a time when all of them are free.
 */
export function DirectorDay({ day, now, busy, workdays, meId, directors }: { day: Ymd; now: Date; busy: BusyFeed; workdays: readonly number[]; meId: string; directors: number }) {
  const settled = useSettled();
  const queryClient = useQueryClient();
  const { door, pending, hold } = useDirectorDoor(settled, now);
  const hours = useWorkHours();
  const today = todayYmd(now);
  const kind = windowDayOf(day, today, workdays);
  const isToday = day === today;
  const closed = isToday ? holdBlock(hold, now) : null;
  const view = dayWindows({
    blocks: busy.blocks.get(day) ?? [],
    kind,
    from: hours.from,
    to: hours.to,
    nowMinute: isToday ? aqtobeMinutes(now) : null,
    hold: closed,
    night: busy.blocks.get(addDays(day, 1)) ?? [],
  });
  const ready = busy.status === "ready";
  const words = ready ? dayWords(kind, view, closed) : null;
  const retryDoor = () => void queryClient.refetchQueries({ queryKey: [DIRECTOR_BUSY_ROOT] });

  return (
    <div className="cal-wside" data-testid="cal-director-day">
      {door ? (
        <section className="cal-wside-door" data-state={door.state} data-testid="cal-windows-door">
          <p className="cal-wside-door-title">
            <DoorLamp state={door.state} size={10} />
            {DOOR_TITLE[door.state]}
          </p>
          <p className="cal-wside-door-words nums">{doorWords(door, now, meId)}</p>
        </section>
      ) : pending ? (
        <Bone h={68} />
      ) : (
        <section className="cal-wside-door" data-state="unknown">
          <p className="cal-wside-door-title">Не знаю, занят ли директор</p>
          <p className="cal-wside-door-words">
            Календарь не ответил.{" "}
            <button type="button" className="cal-wside-link desk-focus" onClick={retryDoor}>
              Повторить
            </button>
          </p>
        </section>
      )}

      <section className="cal-wside-part" data-testid="cal-windows">
        <h3 className="cal-wside-title">
          Окна директора · {humanYmd(day, now)}
          {words ? (
            <span className="cal-wside-say nums" data-tone={words.tone}>
              {" "}
              · {words.text}
            </span>
          ) : null}
        </h3>
        {busy.status === "loading" ? (
          <div className="flex flex-col gap-2 pt-1">
            <Bone h={20} />
            <Bone h={20} />
          </div>
        ) : busy.status === "error" ? (
          <p className="cal-wside-empty">
            Когда директор занят, сейчас не видно — свободным его не считаю.{" "}
            <button type="button" className="cal-wside-link desk-focus" onClick={busy.onRetry} data-testid="desk-windows-retry">
              Повторить
            </button>
          </p>
        ) : kind === "past" || kind === "off" ? null : view.windows.length === 0 ? (
          <p className="cal-wside-empty">Свободных окон нет</p>
        ) : (
          <ul className="cal-wside-lines">
            {view.windows.map((window, index) => {
              const dated = { ...window, ymd: day };
              return (
                <li key={window.start}>
                  <Tooltip label="Скопировать для звонка" side="top" className="flex w-full">
                    <button
                      type="button"
                      className="cal-wside-line desk-focus"
                      data-next={isToday && index === 0 ? "" : undefined}
                      data-testid="cal-window-line"
                      aria-label={`${windowCopy(dated, now)}, ${lengthWords(window.end - window.start)} — скопировать`}
                      onClick={() => void copyWindow(dated, now)}
                    >
                      <span className="cal-wside-time nums">
                        {minuteHm(window.start)}–{minuteHm(window.end)}
                      </span>
                      <span className="cal-wside-words nums">{lengthWords(window.end - window.start)}</span>
                      <Copy aria-hidden size={14} className="cal-wside-copy" />
                    </button>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
        )}
        {ready && (view.early || view.late) && kind !== "past" ? <p className="cal-wside-empty nums">{[view.early, view.late].filter(Boolean).join(" · ")}</p> : null}
        {directors > 1 ? <p className="cal-wside-hint">Директоров {directors}: окно — когда свободны все</p> : null}
      </section>
    </div>
  );
}
