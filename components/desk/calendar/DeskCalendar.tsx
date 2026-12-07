"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { CalendarRange, ChevronLeft, ChevronRight, Diamond, MonitorUp, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, ViewTransition, type ReactNode } from "react";

import { useDeskParams, writeDeskAddress } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { useScreenKeys } from "@/components/desk/team/keys";
import { InPanel, useDeskPanel } from "@/components/desk/ui/DeskPanel";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import { IconButton } from "@/components/desk/ui/IconButton";
import { Kbd } from "@/components/desk/ui/Kbd";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { SegmentTabs } from "@/components/desk/ui/Toolbar";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import type { Tone } from "@/components/desk/ui/tone";
import { Button } from "@/components/ui/Button";
import { Bone } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { PICK_SWAP, stepType, SWITCH_OR_STEP } from "@/lib/desk/motion";
import { noticeOfEdit, ymdOfEvent } from "@/lib/calendar/agenda";
import { canMove, MOVE_HOLD_MS, moveDraft } from "@/lib/calendar/move";
import { DESK_WORDS, isGoneError, useEditEvent } from "@/lib/calendar/mutations";
import { calendarScreen, isRunning, type CalendarScreen } from "@/lib/calendar/overview";
import { useCalendar, useCalendarMonth, useEvent, warmCalendarMonth, type CalendarEvent } from "@/lib/calendar/queries";
import { DIRECTOR_BUSY_ROOT, directorsOf, ownMeetings, privateSpans, secretaryIdsOf, secretaryMayChange } from "@/lib/calendar/secretary";
import { addDays, addMonths, compareYmd, monthOf, parseYmd, todayYmd, ymdOf, type Ymd } from "@/lib/datetime/calendar";
import { useReportSettings } from "@/lib/daily-report/queries";
import { busyByDay } from "@/lib/desk/busy";
import { useNamesKey } from "@/lib/people/names";
import { useRoster } from "@/lib/people/roster";
import { usePointsEnabled } from "@/lib/points/queries";
import { useMe, useSentTasks } from "@/lib/tasks/queries";
import { useTvControl } from "@/lib/tv/mutations";
import { useTvState } from "@/lib/tv/queries";
import { sceneOf } from "@/lib/tv/state";
import { useNow } from "@/lib/useNow";
import { useOnline } from "@/lib/useOnline";

import { MonthGrid } from "./CalendarGrids";
import { CalendarSide, MeetingPanel } from "./CalendarSide";
import { deadlineMarks, loudest, markCount } from "./deadlines";
import { EventForm, type EventSeed, type SecretaryForm } from "./EventForm";
import { QuickCreate } from "./QuickCreate";
import { daysOf, monthTitle, weekTitle, type CalendarView } from "./range";
import type { Slot } from "./slots";
import { isMeetingKey, meetingKey } from "./state";
import { useDirectorBusy } from "./useDirectorBusy";
import { useHeadDeadlines } from "./useHeadDeadlines";
import { eventsByDay } from "./week";
import { WeekHours } from "./WeekHours";
import { DirectorDay, type BusyFeed } from "./Windows";

const EMPTY: CalendarEvent[] = [];
/** Monday to Friday, until the company's own working days have come (`settings.daily_report.workdays`). */
const WORKDAYS: readonly number[] = [1, 2, 3, 4, 5];
const AQTOBE_WHEN = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Aqtobe" });

/** The full form: a meeting to change, or a new one from what is known of it. */
type FormState = { event: CalendarEvent | null; seed: EventSeed | null };
/** A meeting being made with the mouse: its slot on the grid, the ghost it stands on, the title so far. */
type QuickState = { slot: Slot; anchor: HTMLElement; title: string };
/** A dragged meeting waiting out its «Отменить» (D-180): drawn at its new time from the drop. */
type Moving = { start: Date; end: Date };

/** The phone's headline says «мероприятие»; the desk says «встреча» on every screen (D-158). */
function meetingWords(text: string): string {
  return text.replace(/мероприятий/g, "встреч").replace(/мероприятия/g, "встречи").replace(/мероприятие/g, "встреча");
}

/**
 * The moment in one sentence under the title (D-154) — the phone's status screen (D-100) said in
 * a line, loudest first: on now; about to start; invitations waiting; what today holds; a free day.
 * It is print: only an invitation that waits for this person's answer is written in the pen.
 */
function stateLine(screen: CalendarScreen, running: boolean): { text: string; tone?: Tone } | null {
  const tone: Tone | undefined = screen.focusId ? "warn" : undefined;
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");
  if (running) return { text: meetingWords(`Идёт: ${screen.detail}`), tone };
  // a free day: the side says «Встреч нет» for the day once; the line only names what comes next.
  // Never «на неделе тоже пусто» — the week on screen may be another one (D-194)
  if (screen.value === null) return screen.nearest ? { text: meetingWords(screen.detail), tone } : null;
  if (screen.tone === "warn" && !screen.focusId) return { text: meetingWords(join(screen.eyebrow, screen.detail)), tone };
  const detail = screen.detail ? screen.detail.charAt(0).toLowerCase() + screen.detail.slice(1) : null;
  return { text: meetingWords(join(`${screen.value} ${screen.label}`, screen.focusId ? screen.detail : detail)), tone };
}

/**
 * «Календарь» of the desk (D-153, D-154, D-180). The director's week is the main form: the day he
 * looks at (`?day`, a click on its date or Shift+←/→; today by default) is wider inside the week,
 * meetings that overlap cascade, deadlines stand on a rail of their own (`?deadlines=1`, D). Beside
 * the grid, in one fixed column, is the day — what is on now, invitations, answers, what is next.
 * A meeting opens as a window in the middle of the page (D-252), out of the place clicked — its
 * block, its chip, its line of the side — with the calendar behind it, the day still beside the
 * week (`?e=<id>`, kept in the address: reload and links keep it).
 * A click or a drag over an empty stretch makes a meeting with the quick card beside its ghost;
 * a drag of his own meeting moves it after 5 s that «Отменить» can stop (everyone gets «Перенос»).
 * The secretary runs the directors' calendars (D-256): the same week and month with every meeting
 * RLS gives her — all but the private ones, which stand hatched «Занят» (`privateSpans`); she makes,
 * changes, moves and deletes them in the director's name, «Чей календарь» when there are several.
 * What stays the director's on the server is not shown to her: the wall, a series, the receipts,
 * «Сроки задач». Her column opens with the director's door and the free windows of the day.
 * A head of a department reads the director's week and month (D-245): his own meetings — the ones he
 * is in, as RLS gives them — with «Буду / Не смогу» on an invitation, and «Сроки задач» of the work he
 * answers for (`useHeadDeadlines`); nothing is made, moved, changed or put on the wall.
 * A failed read says so and offers «Повторить» — never an empty week that looks free (D-158).
 */
export function DeskCalendar() {
  // a namesake gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const { role } = useDeskScope();
  const isDirector = role === "director";
  // a head reads his calendar (D-245): the director's week and month, his meetings and the deadlines
  // of his branch — nothing made, moved or put on the wall from here
  const isHead = role === "manager";
  const reads = isDirector || isHead;
  // the secretary runs the directors' calendars (D-256): she writes while there is a director to write for
  const isSecretary = role === "secretary";
  const roster = useRoster();
  const directors = useMemo(() => (isSecretary ? directorsOf(roster.data ?? []) : []), [isSecretary, roster.data]);
  const secretaryForm: SecretaryForm | null = useMemo(
    () => (isSecretary && directors.length > 0 ? { directors, secretaries: secretaryIdsOf(roster.data ?? []) } : null),
    [isSecretary, directors, roster.data],
  );
  const writes = isDirector || secretaryForm !== null;
  /** What the server lets this person change: the director — any meeting, the secretary — any but a private one. */
  const mayChange = (event: CalendarEvent) => isDirector || (secretaryForm !== null && secretaryMayChange(event));
  const me = useMe();
  const meId = me.data?.userId ?? "";
  const now = useNow();
  const today = todayYmd(now);
  const queryClient = useQueryClient();
  const online = useOnline();
  // read as a head may too (`useReportSettings`): `/api/settings` would answer him 403 (D-245)
  const settings = useReportSettings();
  // the company's working days live with the daily report (D-155 §7): one list for the whole product
  const workdays = settings.data?.daily_report.workdays ?? WORKDAYS;

  const params = useDeskParams();
  const pathname = usePathname();
  const view: CalendarView = params.get("view") === "month" ? "month" : "week";
  const asked = params.get("d");
  const anchor: Ymd = asked && parseYmd(asked) ? asked : today;
  const month = monthOf(anchor);
  // the layer of deadlines: the director's orders, by his own hand; a head's — the work he answers for
  const showDeadlines = reads && params.get("deadlines") === "1";
  const openId = params.get("e");

  /**
   * The address holds what is on screen: steps replace it, a change of view is a step back can undo.
   * Through the desk's address (D-184): the week and the month swap as two pictures, the side
   * changes in place for a day, the meeting's window for another meeting, a step of weeks or months
   * slides the way it goes (a held arrow — at once). A meeting's closing carries no type: the window
   * flies back by itself (D-252).
   */
  const go = (next: { d?: Ymd; view?: CalendarView; deadlines?: boolean; day?: Ymd | null; e?: string | null }, push = false, fromKeys = false) => {
    // from the address as it is now, not as drawn: a step may still wait for its transition
    const query = new URLSearchParams(window.location.search);
    const set = (name: string, value: string | null) => (value === null ? query.delete(name) : query.set(name, value));
    if (next.d !== undefined) set("d", next.d === today ? null : next.d);
    if (next.view !== undefined) set("view", next.view === "week" ? null : next.view);
    if (next.deadlines !== undefined) set("deadlines", next.deadlines ? "1" : null);
    if (next.day !== undefined) set("day", next.day);
    if (next.e !== undefined) set("e", next.e);
    const text = query.toString();
    const url = text ? `${pathname}?${text}` : pathname;
    const switched = next.view !== undefined && next.view !== view;
    // a step only when the week or the month on screen changes: a date inside it does not slide
    const target = !switched && next.d !== undefined ? daysOf(view, next.d, monthOf(next.d))[0] : undefined;
    const stepped = target !== undefined && target !== first ? stepType(first, target) : undefined;
    // a meeting opened while another one's window is up changes in place; the first one opens with no
    // type — its window is the move, and a transition of the page under it would only hold it back
    const swapped = Boolean(next.e) && Boolean(new URLSearchParams(window.location.search).get("e"));
    const picked = !switched && next.d === undefined && (swapped || next.day !== undefined);
    writeDeskAddress(url, { push, type: switched ? "desk-switch" : (stepped ?? (picked ? "desk-pick" : undefined)), burst: fromKeys });
  };

  // seven to forty-two day strings: cheaper to draw again than to remember
  const days = daysOf(view, anchor, month);
  const first = days[0];
  const last = days[days.length - 1];
  // the company's calendar as RLS gives it: a director — every meeting, the secretary — every one but
  // the private ones (D-256), a head — his own
  const head = useCalendarMonth(monthOf(first), "company");
  const tail = useCalendarMonth(monthOf(last), "company");
  const upcoming = useCalendar(true, "company");

  // the day the week is looking at: chosen, else today when it is on screen, else none (all equal)
  const chosenDay = params.get("day");
  const focusDay: Ymd | null = view === "week" ? (chosenDay && days.includes(chosenDay) ? chosenDay : days.includes(today) ? today : null) : null;
  // the side speaks of a day: the one looked at, else today, else the first of the screen
  const sideDay: Ymd = focusDay ?? (chosenDay && parseYmd(chosenDay) ? chosenDay : days.includes(today) ? today : first);

  // the neighbours of what is shown are read before the arrow is pressed
  useEffect(() => {
    void warmCalendarMonth(queryClient, addMonths(monthOf(first), -1));
    void warmCalendarMonth(queryClient, addMonths(monthOf(last), 1));
  }, [queryClient, first, last]);

  // a dragged meeting stands at its new time from the drop, while its write waits for «Отменить»
  const [moving, setMoving] = useState<ReadonlyMap<string, Moving>>(() => new Map());
  const events = useMemo(() => {
    const byId = new Map<string, CalendarEvent>();
    for (const event of [...(head.data ?? EMPTY), ...(tail.data ?? EMPTY)]) byId.set(event.id, event);
    for (const [id, to] of moving) {
      const event = byId.get(id);
      if (event) byId.set(id, { ...event, starts_at: to.start.toISOString(), ends_at: to.end.toISOString() });
    }
    return [...byId.values()];
  }, [head.data, tail.data, moving]);
  const byDay = eventsByDay(events, days);

  // the director's open orders due on the days on screen — counted for the switch even while it is off
  const sent = useSentTasks(isDirector ? meId || undefined : undefined);
  // a head's: the branch's work he runs and his own orders, his own said «Вы» (D-245)
  const headDeadlines = useHeadDeadlines(isHead ? me.data : undefined);
  const marks = deadlineMarks(isDirector ? (sent.data ?? []) : isHead ? headDeadlines : [], days, today, now, { meId: isHead ? meId : null });
  const marksShown = markCount(marks);
  const marksTone = loudest([...marks.values()].flat());

  // the secretary: the directors' busy time of the days on screen and the night after the last
  // (`to` is exclusive, long ranges are read in parts) — his private time on the grid, his free
  // windows in her column; a day of the column off the screen (a link's `?day`) is read by itself
  const busy = useDirectorBusy(first, addDays(last, 2), isSecretary);
  const sideOnScreen = compareYmd(sideDay, first) >= 0 && compareYmd(sideDay, last) <= 0;
  const sideRead = useDirectorBusy(sideDay, addDays(sideDay, 2), isSecretary && !sideOnScreen);
  const sideBusy = sideOnScreen ? busy : sideRead;
  const busyFeed: BusyFeed = { status: sideBusy.status, blocks: sideBusy.blocks, onRetry: () => void sideBusy.refetch() };
  // his time she cannot read: busy, and under none of the meetings she sees — the hatched «Занят».
  // Against the rows as read (a dragged one waiting for «Отменить» still covers its old time), and
  // never against the previous month still standing in while the new one loads. Only from spans
  // whose last read answered: rows read with no session come back as none, and the old spans over
  // them would paint the whole week «Занят» — then the grid says it does not know (`busyUnknown`)
  const rowsRead = !head.isPlaceholderData && !tail.isPlaceholderData;
  const headData = rowsRead ? head.data : undefined;
  const tailData = rowsRead ? tail.data : undefined;
  const busySpans = busy.refused ? null : busy.spans;
  const busyUnknown = isSecretary && (busy.status === "error" || busy.refused);
  const hidden = useMemo(
    () => (isSecretary && busySpans && headData && tailData ? busyByDay(privateSpans(busySpans, [...headData, ...tailData]), days) : null),
    // `days` is a fresh array each draw: its first and last say it
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSecretary, busySpans, headData, tailData, first, last],
  );
  // a meeting of his changed under her eyes (the same days on screen, new rows): the spans are asked again,
  // a moved one leaves no «Занят» behind; a step to other days reads its own spans anyway
  const seenData = useRef<{ range: string; head: unknown; tail: unknown } | null>(null);
  const range = `${first}|${last}`;
  useEffect(() => {
    if (!isSecretary || !headData || !tailData) return;
    const before = seenData.current;
    seenData.current = { range, head: headData, tail: tailData };
    if (before && before.range === range && (before.head !== headData || before.tail !== tailData)) void queryClient.invalidateQueries({ queryKey: [DIRECTOR_BUSY_ROOT] });
  }, [isSecretary, range, headData, tailData, queryClient]);

  // the moment in a line under the title — this person's own: the secretary's invitations, not his day
  const ahead = upcoming.data ?? EMPTY;
  const ownAhead = useMemo(() => (isSecretary ? ownMeetings(ahead, meId) : ahead), [isSecretary, ahead, meId]);
  const screen = calendarScreen(ownAhead, meId, now);
  const running = ownAhead.some((event) => isRunning(event, now) && ymdOfEvent(event) === today);

  // the open meeting, by id from the address: it stays open (and live) when an edit carries it off
  const known = openId ? (events.find((event) => event.id === openId) ?? upcoming.data?.find((event) => event.id === openId) ?? null) : null;
  const opened = useEvent(openId, known, "company");
  const missing = Boolean(openId) && opened.isFetched && !opened.isError && !opened.data;
  const [form, setForm] = useState<FormState | null>(null);
  const [quick, setQuick] = useState<QuickState | null>(null);

  // a link's `?e`: the grid turns to that meeting's day once it is read; `?e` itself stays
  // — once per meeting and day: after that T, W and M turn the grid freely under the open window
  const linkedDay = openId && opened.data?.id === openId ? ymdOfEvent(opened.data) : null;
  const turnedTo = useRef<string | null>(null);
  useEffect(() => {
    const link = linkedDay ? `${openId}:${linkedDay}` : null;
    if (turnedTo.current === link) return;
    turnedTo.current = link;
    if (linkedDay && !days.includes(linkedDay)) go({ d: linkedDay, day: view === "week" ? linkedDay : null });
  });

  const open = (event: CalendarEvent) => {
    setQuick(null);
    go({ e: event.id });
  };
  // the window's own ×, Esc and a click beside it close it (the shell's keys) — here `?e` goes
  const close = () => go({ e: null });
  const panel = useDeskPanel();
  /**
   * The meeting whose window stands over the page. The window comes a commit after `?e` (the shell
   * takes it up then): the block in the week is marked open in that same commit, not before — the
   * window flies out of a block that still looks as it was pressed (D-252). Nothing of the block
   * flies on its own: the window is one picture (`Morph` carries no name inside it).
   */
  const shownId = openId && isMeetingKey(panel.openKey) ? openId : null;
  /**
   * A meeting gone under a write — deleted, or made «Личное» while the secretary held it (D-256: the
   * server answers her «not found»): the write's toast has said «Этой встречи уже нет», its window closes.
   */
  const dropOpen = (id: string) => {
    if (new URLSearchParams(window.location.search).get("e") === id) panel.close();
  };
  const follow = (startsAt: string) => go({ d: ymdOfEvent({ starts_at: startsAt }), day: null });
  // a new meeting is made for a day ahead: from a past day the form starts at today
  const newDay = compareYmd(sideDay, today) < 0 ? today : sideDay;
  const newMeeting = (seed: EventSeed = { day: newDay }) => {
    setQuick(null);
    setForm({ event: null, seed });
  };
  const editOpen = () => {
    if (!opened.data) return;
    setForm({ event: opened.data, seed: null });
  };

  // a drag of the director's own meeting (D-180): the write waits 5 s for «Отменить», a new drag or
  // leaving the page sends the waiting one at once — a meeting is never left moved only on screen
  const edit = useEditEvent(DESK_WORDS);
  const holds = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void; token: number }>());
  const tokens = useRef(0);
  const setMoved = (id: string, to: Moving | null) =>
    setMoving((current) => {
      const next = new Map(current);
      if (to) next.set(id, to);
      else next.delete(id);
      return next;
    });
  /** Send one waiting move now (or every one: leaving the page). */
  const flushMove = (id?: string) => {
    for (const [key, waiting] of [...holds.current]) {
      if (id !== undefined && key !== id) continue;
      clearTimeout(waiting.timer);
      holds.current.delete(key);
      waiting.send();
    }
  };
  /** «Отменить» of one toast: that move only, and only while it still waits. */
  const cancelMove = (id: string, token: number) => {
    const waiting = holds.current.get(id);
    if (!waiting || waiting.token !== token) return;
    clearTimeout(waiting.timer);
    holds.current.delete(id);
    setMoved(id, null);
  };
  const onMove = (event: CalendarEvent, start: Date, end: Date) => {
    if (!canMove(event, meId, now, isSecretary) || start.getTime() < now.getTime()) {
      toast("В прошлое встречу не перенести");
      return;
    }
    // the same meeting dragged again: the newer place replaces the waiting one, the timer starts over
    const before = holds.current.get(event.id);
    if (before) clearTimeout(before.timer);
    const draft = moveDraft(event, start, end);
    const notice = noticeOfEdit(event, draft, now);
    const send = () =>
      edit.mutate(
        { eventId: event.id, draft, toast: `Перенёс «${event.title}» на ${AQTOBE_WHEN.format(start)}` },
        {
          onSettled: () => setMoved(event.id, null),
          onError: (error) => (isGoneError(error) ? dropOpen(event.id) : toast(error instanceof Error && error.message ? error.message : "Не получилось перенести — встреча на прежнем месте")),
        },
      );
    const token = ++tokens.current;
    holds.current.set(event.id, { timer: setTimeout(() => flushMove(event.id), MOVE_HOLD_MS), send, token });
    setMoved(event.id, { start, end });
    // who gets what is the server's rule (declined people get nothing): the same rule says it here
    toast(`Перенесу «${event.title}» на ${AQTOBE_WHEN.format(start)}${notice === "Перенос" ? " — участникам уйдёт «Перенос»" : ""}`, {
      lifetimeMs: MOVE_HOLD_MS,
      action: { label: "Отменить", onClick: () => cancelMove(event.id, token) },
    });
  };
  useEffect(() => {
    const leave = () => flushMove();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
    // the holds live in a ref: one listener for the page's life
  }, []);

  const step = (delta: -1 | 1, fromKeys = false) => {
    setQuick(null);
    if (view === "week") return go({ d: addDays(anchor, delta * 7), day: null, e: null }, false, fromKeys);
    const next = addMonths(month, delta);
    const todayParts = parseYmd(today)!;
    // today when the month has it, its first day otherwise — as the phone's arrows do
    go({ d: todayParts.year === next.year && todayParts.month === next.month ? today : ymdOf(next.year, next.month, 1), day: null, e: null }, false, fromKeys);
  };
  /** Shift+←/→: the day looked at moves along the week (the grid widens it). */
  const stepDay = (delta: -1 | 1) => {
    if (view !== "week") return;
    const from = focusDay ?? (delta > 0 ? addDays(first, -1) : addDays(last, 1));
    const next = addDays(from, delta);
    if (days.includes(next)) go({ day: next });
  };

  const toggleDeadlines = () => go({ deadlines: !showDeadlines });
  const setView = (next: CalendarView) => {
    if (next !== view) go({ view: next, day: null }, true);
  };

  // the keys of the screen, by the physical key so a Russian layout works. The secretary's M stays
  // «Сообщение» of the top bar (D-175): her W turns the week and the month in turn, and «Сроки
  // задач» (D) are not hers. Esc is the shell's: it closes the meeting's window as any window
  // (MeetingPanel takes it first while «Удалить?» is asked).
  useScreenKeys((event) => {
    const code = event.code;
    const arrow = code === "ArrowLeft" || code === "ArrowRight";
    if (event.shiftKey) {
      if (arrow) {
        stepDay(code === "ArrowLeft" ? -1 : 1);
        return true;
      }
      return false;
    }
    if (arrow) step(code === "ArrowLeft" ? -1 : 1, true);
    else if (code === "KeyT") go({ d: today, day: null });
    else if (code === "KeyW") setView(isSecretary && view === "week" ? "month" : "week");
    else if (code === "KeyM" && reads) setView("month");
    else if (code === "KeyD" && reads) toggleDeadlines();
    else if (code === "KeyN" && writes) newMeeting();
    else if (code === "KeyE" && shownId && opened.data && mayChange(opened.data)) editOpen();
    else return false;
    return true;
  });

  useShortcuts("Календарь", [
    { keys: ["←", "→"], label: view === "week" ? "Прошлая и следующая неделя" : "Прошлый и следующий месяц" },
    ...(view === "week" ? [{ keys: ["Shift", "←", "→"], label: "День крупно — соседний" }] : []),
    { keys: ["T"], label: "Сегодня" },
    ...(reads
      ? [
          { keys: ["W"], label: "Неделя" },
          { keys: ["M"], label: "Месяц" },
        ]
      : [{ keys: ["W"], label: "Неделя · месяц" }]),
    ...(writes ? [{ keys: ["N"], label: "Новая встреча" }] : []),
    ...(reads ? [{ keys: ["D"], label: "Сроки задач на календаре" }] : []),
    ...(writes ? [{ keys: ["E"], label: "Изменить открытую встречу" }] : []),
    { keys: ["Tab", "Enter"], label: "К встрече и открыть её" },
    { keys: ["Esc"], label: "Закрыть встречу" },
  ]);

  const failed = (head.isError && !head.data) || (tail.isError && !tail.data);
  const loading = !failed && ((head.isLoading && !head.data) || (tail.isLoading && !tail.data));
  const unreachable = !online && !head.data && !tail.data;
  const retry = () => {
    void head.refetch();
    void tail.refetch();
  };
  const title = view === "week" ? weekTitle(first, last) : monthTitle(month);

  const sideStatus = upcoming.isError && !upcoming.data ? "error" : upcoming.isLoading && !upcoming.data ? "loading" : "ready";
  // the side reads every meeting loaded — the months on screen and the month ahead — so a focused
  // day outside the month ahead is not «Встреч нет»
  const sideEvents = useMemo(() => {
    const byId = new Map<string, CalendarEvent>();
    for (const event of [...events, ...ahead]) if (!byId.has(event.id)) byId.set(event.id, event);
    return [...byId.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }, [events, ahead]);

  let grid: ReactNode;
  if (unreachable) {
    grid = <EmptyState title="Нет связи — эта неделя не загружена" hint="Встречи появятся, как только вернётся связь" />;
  } else if (failed) {
    grid = (
      <EmptyState
        title="Не удалось загрузить календарь"
        hint="Встречи не пропали — их не получилось прочитать"
        action={
          <Button size="sm" variant="secondary" onClick={retry} data-testid="desk-calendar-retry">
            Повторить
          </Button>
        }
      />
    );
  } else if (loading) {
    grid = <Bone h={view === "week" ? 628 : 640} />;
  } else if (view === "month") {
    grid = (
      <MonthGrid
        days={days}
        byDay={byDay}
        today={today}
        now={now}
        meId={meId}
        onOpen={open}
        openId={shownId}
        month={month}
        onDay={(ymd) => go({ d: ymd, view: "week", day: ymd }, true)}
        onNew={writes ? (ymd) => newMeeting({ day: ymd }) : null}
        deadlines={showDeadlines ? marks : null}
        busy={hidden}
        workdays={workdays}
      />
    );
  } else {
    grid = (
      <WeekHours
        days={days}
        byDay={byDay}
        today={today}
        now={now}
        meId={meId}
        focusDay={focusDay}
        workdays={workdays}
        onFocusDay={(ymd) => go({ day: ymd === focusDay && ymd !== today ? null : ymd })}
        onOpen={open}
        deadlines={showDeadlines ? marks : null}
        onSlot={
          writes
            ? (slot, element) => {
                setQuick({ slot, anchor: element, title: "" });
              }
            : null
        }
        ghost={quick ? { slot: quick.slot, title: quick.title } : null}
        onMove={writes ? onMove : null}
        // the secretary drags any meeting she may change; the director — his own (canMove)
        canDrag={secretaryForm ? (event) => canMove(event, meId, now, true) : undefined}
        hidden={hidden}
        openId={shownId}
      />
    );
  }

  return (
    <DeskPage width="full">
      <PageTitle
        title="Календарь"
        state={upcoming.data ? stateLine(screen, running) : null}
        actions={
          <>
            <h2 className="desk-figure min-w-[150px] text-[20px] leading-6" data-testid="desk-calendar-title">
              {title}
            </h2>
            <div className="cal-nav flex items-center">
              <IconButton label={view === "week" ? "Прошлая неделя" : "Прошлый месяц"} keys={["←"]} icon={<ChevronLeft size={16} aria-hidden />} onClick={() => step(-1)} testId="desk-calendar-prev" />
              <Tooltip label="Сегодня" keys={["T"]} side="bottom">
                <Button size="sm" variant="ghost" className="cal-today-button" disabled={anchor === today && !chosenDay} onClick={() => go({ d: today, day: null })} data-testid="desk-calendar-today">
                  Сегодня
                </Button>
              </Tooltip>
              <IconButton label={view === "week" ? "Следующая неделя" : "Следующий месяц"} keys={["→"]} icon={<ChevronRight size={16} aria-hidden />} onClick={() => step(1)} testId="desk-calendar-next" />
            </div>
            {reads ? <DeadlinesToggle on={showDeadlines} count={marksShown} tone={marksTone} onToggle={toggleDeadlines} /> : null}
            <SegmentTabs<CalendarView>
              aria-label="Вид календаря"
              value={view}
              onChange={setView}
              items={[
                { value: "week", label: <KeyLabel label="Неделя" hint="W" /> },
                // the secretary's M is «Сообщение» of the top bar: her W turns both
                { value: "month", label: reads ? <KeyLabel label="Месяц" hint="M" /> : <KeyLabel label="Месяц" hint="W" /> },
              ]}
            />
            {/* the wall is the director's (tv_control): never offered to the secretary */}
            {isDirector ? <CalendarOnWallButton view={view} /> : null}
            {writes ? (
              <Tooltip label="Новая встреча" keys={["N"]} side="bottom">
                <Button size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => newMeeting()} data-testid="desk-event-new">
                  Новая встреча
                </Button>
              </Tooltip>
            ) : null}
          </>
        }
      />

      {/* the grid and, beside it, the day; the shell's own right panel takes the side's place */}
      <div className="cal-layout grid items-start gap-6">
        <div className="min-w-0">
          {/* her grid without his busy time is never a week that looks free (D-158) */}
          {busyUnknown && !failed && !loading && !unreachable ? (
            <p className="cal-busy-unknown" role="status" data-testid="desk-busy-unknown">
              Не удалось узнать, когда директор занят — пустые часы на сетке могут быть заняты.{" "}
              <button type="button" className="cal-wside-link desk-focus" onClick={busy.refetch}>
                Повторить
              </button>
            </p>
          ) : null}
          {/* the week and the month swap as two pictures, a step slides the way it goes (D-184) */}
          <ViewTransition update={SWITCH_OR_STEP} default="none">
            {grid}
          </ViewTransition>
        </div>
        {/* the day — the secretary's opens with the director's door and windows; the side stays, another day changes in place */}
        <ViewTransition update={PICK_SWAP} default="none">
          <div className="cal-side-slot min-w-0">
            <CalendarSide
              day={sideDay}
              upcoming={sideEvents}
              status={sideStatus}
              onRetry={() => void upcoming.refetch()}
              now={now}
              meId={meId}
              deadlines={showDeadlines ? (marks.get(sideDay) ?? []) : null}
              onOpen={open}
              lead={isSecretary ? <DirectorDay day={sideDay} now={now} busy={busyFeed} workdays={workdays} meId={meId} directors={directors.length} /> : null}
              wholeDay={isSecretary}
            />
          </div>
        </ViewTransition>
      </div>

      {/* the open meeting: a window in the middle of the page, out of the place clicked and back (D-252) */}
      {openId ? (
        <InPanel panelKey={meetingKey(openId)} onClose={close} size="card">
          <MeetingPanel open={{ id: openId, event: opened.data ?? null, missing }} now={now} meId={meId} isDirector={isDirector} mayChange={mayChange} onClose={panel.close} onEdit={editOpen} />
        </InPanel>
      ) : null}

      {writes ? (
        <>
          <QuickCreate
            slot={quick?.slot ?? null}
            anchor={quick?.anchor ?? null}
            meId={meId}
            now={now}
            secretary={secretaryForm}
            onClose={() => setQuick(null)}
            onTitle={(text) => setQuick((current) => (current ? { ...current, title: text } : current))}
            onMore={(seed) => newMeeting(seed)}
            onCreated={follow}
            events={events}
          />
          <EventForm
            open={form !== null}
            onClose={() => setForm(null)}
            event={form?.event ?? null}
            seed={form?.seed ?? null}
            meId={meId}
            now={now}
            secretary={secretaryForm}
            known={sideEvents}
            onSaved={follow}
            onGone={dropOpen}
          />
        </>
      ) : null}
    </DeskPage>
  );
}

/**
 * «Сроки задач»: the director's open orders (a head's — the work he answers for) on the calendar, on and off — a word of the head with
 * how many are due on the days on screen, red while one of them is already late.
 */
function DeadlinesToggle({ on, count, tone, onToggle }: { on: boolean; count: number; tone: "danger" | "warn" | "muted"; onToggle: () => void }) {
  return (
    <Tooltip label="Сроки открытых задач на этих днях" keys={["D"]} side="bottom">
      <button
        type="button"
        aria-pressed={on}
        onClick={onToggle}
        data-testid="desk-deadlines-toggle"
        data-tone={tone}
        className={`cal-deadlines flex h-8 items-center gap-1.5 text-[14px] leading-5 transition-colors duration-[140ms] ${on ? "font-semibold text-text shadow-[inset_0_-2px_0_var(--text)]" : "text-muted hover:text-text"}`}
      >
        <Diamond aria-hidden size={14} className="cal-deadlines-icon" />
        Сроки
        {count > 0 ? (
          <span className="cal-deadlines-count nums text-[12px]" style={{ color: tone === "danger" ? "var(--danger)" : undefined }}>
            {count}
          </span>
        ) : null}
        <Kbd>D</Kbd>
      </button>
    </Tooltip>
  );
}

/** A segment's word with its key, quiet until hovered — the mouse teaches the keyboard. */
function KeyLabel({ label, hint }: { label: string; hint: string }) {
  // the key in the tooltip only — no letter printed on a button (owner, 2026-11-25)
  return <span title={`${label} · ${hint}`}>{label}</span>;
}

/**
 * «Календарь на стену» (D-96, D-98): the view on screen — the week or the month — goes up on the
 * office wall as the «Календарь» scene; again — the face comes back. A remote command (`tv_control`),
 * no queue: without network an honest «нет связи». An icon of the head, lit while it is up.
 */
function CalendarOnWallButton({ view }: { view: CalendarView }) {
  const state = useTvState();
  const control = useTvControl();
  // the round of scenes counts the rating only with points on (D-123): the same count as the wall
  const points = usePointsEnabled().data ?? true;
  const onWall = sceneOf(state.data ?? null, new Date(), points) === "calendar";
  const word = view === "month" ? "месяц" : "неделя";
  return (
    <IconButton
      label={onWall ? "Календарь на стене — убрать" : `Календарь на стену · ${word}`}
      icon={onWall ? <CalendarRange size={16} aria-hidden /> : <MonitorUp size={16} aria-hidden />}
      pressed={onWall}
      disabled={control.isPending}
      testId="desk-calendar-on-wall"
      onClick={() =>
        control.mutate(
          onWall ? { scene: "face" } : { scene: "calendar", calendar: view === "month" ? "month" : "week" },
          { onSuccess: () => toast(onWall ? "Календарь убран со стены" : `Календарь на стене · ${word}`) },
        )
      }
    />
  );
}
