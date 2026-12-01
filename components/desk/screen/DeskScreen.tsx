"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Cast, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { DeskPresenter } from "@/components/desk/screen/DeskPresenter";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { SectionLabel } from "@/components/desk/ui/SectionLabel";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { SegmentTabs } from "@/components/desk/ui/Toolbar";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { ejectReceipt } from "@/components/mindboard/carry";
import { EXTEND_MINUTES } from "@/components/mindboard/WallSheet";
import { useWallBoard } from "@/components/screen/useWallBoard";
import { Button } from "@/components/ui/Button";
import { Bone } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { isPlainKey, isTypingTarget } from "@/lib/desk/keys";
import { defaultTitle, splitBoards } from "@/lib/mindboard/list";
import { useCreateBoard } from "@/lib/mindboard/mutations";
import { useBoards } from "@/lib/mindboard/queries";
import { useNotes } from "@/lib/notes/queries";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { useMe, useSentTasks } from "@/lib/tasks/queries";
import { tvTime } from "@/lib/tv/clock";
import { useTvBoardControl, useTvControl, useTvWeekBoard, type TvControlInput } from "@/lib/tv/mutations";
import { cartridgeLine } from "@/lib/tv/presenter";
import { tvKeys, useTvState, type TvState } from "@/lib/tv/queries";
import { CALENDAR_LABEL, CLOCK_LABEL, RATING_LABEL, SCENE_LABEL, uncover, wallNext, wallNow, wallReceipt } from "@/lib/tv/remote";
import {
  afterBoard,
  awakeUntil,
  boardExtendTo,
  boardUntilFrom,
  CALENDAR_VIEWS,
  calendarViewOf,
  CAROUSEL_WORDS,
  CLOCK_STYLES,
  clockStyleOf,
  effectiveMode,
  focusRemainingMs,
  guestEndsAt,
  guestOf,
  isNight,
  RATING_VIEWS,
  ratingViewOf,
  roundOn,
  sceneOf,
  TV_SCENES,
  WAKE_MS,
  weekBoardLive,
  weekInRound,
  type CalendarView,
  type ClockStyle,
  type RatingView,
} from "@/lib/tv/state";
import { useAnswerVisit } from "@/lib/visits/mutations";
import { useVisits } from "@/lib/visits/queries";
import { awaitingDirector, unreadMessages } from "@/lib/visits/text";

import { SceneCards, type SceneKey } from "./SceneCards";
import { BoardsPick, ConnectDialog, PeoplePick, Section, SettingRow, Switch, TaskPick, Visits } from "./ScreenParts";
import { useRoom } from "./useRoom";
import { WallFrame } from "./WallFrame";

/** «ещё N мин» melts by itself: every ten seconds is enough, the minute is never late. */
function useTick(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Pick = "people" | "task" | "board";

/** The pick list never shrinks under about six rows and its search: on a low window the page scrolls instead. */
const PICK_MIN = 300;

/**
 * «Экран» of the desk (D-153, D-154, D-76): the wall in the office as it is — the live `/tv` in a
 * bezel, two thirds of the screen at 1440 and as large as the window's height allows on a wide
 * monitor (planning.css) — the secretary's visitor and messages, which lie over everything on the
 * wall, and one line under it: the wall's receipt, what is on the wall now, what it does next
 * (`wallNext`) and the moves of the moment — «Убрать со стены» and «Ещё 10 мин» while a person or an
 * order is up, «Гость ушёл» while a guest is in the office; under that the row of scenes and «По
 * кругу», and the board with its presenter while a board is up. On the
 * right: «Показать на стене» — a person (the daily job: a list that runs down to the window's
 * bottom), an order or a board — and under it «Вид на стене»: how the clock, the calendar and the
 * rating look (settings — the saved choice is always lit, a click changes the look only) and the
 * guest. The service keys («Перезапустить», «Подключить экран») sit by the title. The keyboard is a
 * remote too (wave 3): 1–6 — the scenes and «По кругу», E — takes a person or an order down, Ctrl+F
 * — the search of «Показать», and while a board is up ←/→ (or a presentation clicker's
 * PageUp/PageDown) lead the meeting. No queue: without network a command says so (D-76 §3).
 */
export function DeskScreen() {
  const now = useTick();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { pointsEnabled: points } = useDeskScope();
  const me = useMe();
  const state = useTvState();
  const people = usePeople();
  const departments = useDepartments();
  const control = useTvControl();
  const boardControl = useTvBoardControl();
  const weekBoard = useTvWeekBoard();
  const createBoard = useCreateBoard(me.data);
  const visits = useVisits();
  const answer = useAnswerVisit();
  const boards = useBoards(me.data?.userId);
  const notes = useNotes(me.data?.userId);
  const sent = useSentTasks(me.data?.userId);
  const wall = useWallBoard(state.data ?? null, now);
  const [connecting, setConnecting] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [pickBox, pickRoom] = useRoom<HTMLDivElement>(PICK_MIN);

  const row = state.data ?? null;
  const mode = effectiveMode(row, now);
  const guest = guestOf(row, false, now);
  const scene = sceneOf(row, now, points, guest);
  const round = roundOn(row, now);
  const week = weekInRound(row, now, guest);
  const sceneKeys = TV_SCENES.filter((value) => value !== "rating" || points);
  const clock = clockStyleOf(row);
  const calendarView = calendarViewOf(row);
  const ratingView = ratingViewOf(row);
  const guestEnds = guestEndsAt(row, now);
  const night = isNight(now);
  const awake = awakeUntil(row, now);
  const receipt = wallReceipt(row, now);
  const minutes = Math.max(1, Math.ceil(focusRemainingMs(row, now) / 60_000));
  const personId = mode === "employee" ? (row?.employee_id ?? null) : null;
  const taskId = mode === "task" ? (row?.task_id ?? null) : null;
  const taskTitle = taskId ? (sent.data?.find((task) => task.id === taskId)?.title ?? null) : null;
  const visitors = awaitingDirector(visits.data ?? []);
  const messages = unreadMessages(visits.data ?? []);
  const screens = (people.data ?? []).filter((person) => person.role === "tv" && person.is_active);
  const liveBoards = splitBoards(boards.data ?? [], now, wall.boardId).live;
  const weekId = row && weekBoardLive(row, now) ? row.week_board_id : null;
  const mine = wall.board !== null && wall.board.deleted_at === null;
  const until = row?.board_until ? new Date(row.board_until) : null;
  // a person or an order over the screensaver: a scene or a board picked here takes them down in the
  // same command (`uncover`, D-76) — the wall moves at once; a view of the clock, the calendar or the
  // rating changes the look only and leaves them up
  const covered = mode !== "ether";
  const takeDown = uncover(row, now);

  /** A command to the wall; `then` — the words of its toast, or what to do instead. */
  const show = (input: TvControlInput, then: string | ((row: TvState) => void)) => {
    control.mutate(input, { onSuccess: (next) => (typeof then === "string" ? toast(then) : then(next)) });
  };
  const openBoard = (id: string) => router.push(`/desk/boards/${id}`);

  const loading = state.isLoading || people.isLoading;
  const connected = Boolean(row?.seen_at);
  const tone = loading ? "muted" : receipt.tone;
  // the receipt heads the line under the wall, said once: «Сейчас на стене» while the wall answers,
  // otherwise what is wrong — «Отправлено, экран ещё не показал», «Экран не отвечает с 16:50»
  const head = !connected ? "Экран" : receipt.tone === "ok" ? "Сейчас на стене" : receipt.text;
  const screenName = screens.length === 1 ? screens[0].full_name : screens.length > 1 ? `${screens.length} экрана` : null;
  const next = connected ? wallNext(row, now, { points, guest, week }) : "Войдите на телевизоре под пользователем роли «ТВ-экран» — «Подключить экран» даст код";
  // the list of «Показать на стене» opens on what is up there now
  const shownPick: Pick = pick ?? (taskId ? "task" : wall.boardId ? "board" : "people");

  /** «Убрать со стены»: the person or the order goes, the screensavers come back. */
  const takeOff = () => show({ mode: "ether" }, "Убрано со стены");
  /** «Ещё 10 мин»: the same command that put them up — the wall keeps them ten minutes from now. */
  const moreTime = () => {
    if (personId) show({ mode: "employee", employeeId: personId }, "Ещё 10 минут");
    else if (taskId) show({ mode: "task", taskId }, "Ещё 10 минут");
  };

  const sceneValue: SceneKey = round ? "round" : scene;
  const pickScene = (value: SceneKey) => {
    if (value === "round") {
      // a second click on the lit round stops it on «Сегодня» (a round a run-out board left, D-144,
      // stops as well); under a person or an order the click puts the round up, it does not stop it
      if (round && !covered) show({ carousel: false, scene: "face" }, "Заставки больше не меняются");
      else show({ ...takeDown, carousel: true }, `Заставки меняются по кругу · ${CAROUSEL_WORDS}`);
      return;
    }
    if (round || scene !== value || covered) show({ ...takeDown, scene: value }, `Заставка: ${SCENE_LABEL[value].toLowerCase()}`);
  };
  // the row of scenes in its order: what the digits pick
  const sceneOrder: SceneKey[] = [...sceneKeys, "round"];

  // the views are settings: the saved one is lit, a click changes the look only — no scene goes up,
  // the round keeps turning, a person on the wall stays (tv_control alters the view alone)
  const onWallNow = (value: SceneKey) => connected && !covered && scene === value;
  const setClock = (value: ClockStyle) => {
    if (value !== clock) show({ clock: value }, value === "analog" ? "Часы: стрелки" : "Часы: цифры");
  };
  const setCalendar = (value: CalendarView) => {
    if (value === calendarView) return;
    show({ calendar: value }, onWallNow("calendar") ? `На стене — ${value === "month" ? "месяц" : "неделя"}` : `Календарь: ${CALENDAR_LABEL[value].toLowerCase()}`);
  };
  const setRating = (value: RatingView) => {
    if (value === ratingView) return;
    show({ rating: value }, onWallNow("rating") ? `На стене — рейтинг ${value === "month" ? "месяца" : "недели"}` : `Рейтинг: ${RATING_LABEL[value].toLowerCase()}`);
  };

  // «Новая доска на стену» (D-140), as on the phone: the board is made, goes up and opens
  const newBoard = () => {
    if (!navigator.onLine) {
      toast("Нет связи — новую доску на стену не поставить");
      return;
    }
    const id = crypto.randomUUID();
    createBoard.mutate(
      { id, title: defaultTitle(new Date()), client_request_id: crypto.randomUUID() },
      {
        // the row as the cache holds it now: a person put up meanwhile goes down with the same command
        onSuccess: () =>
          show({ ...uncover(queryClient.getQueryData<TvState | null>(tvKeys.state) ?? row, new Date()), board: id }, () => {
            toast("Новая доска на стене — пишите пункты");
            openBoard(id);
          }),
      },
    );
  };

  // the remote's keys, by the physical key: a digit — a scene (the wall changes at once, as a click
  // on the card does), E — the person or the order down, Ctrl+F — the search of «Показать на стене»
  const keys = useRef<(event: KeyboardEvent) => boolean>(() => false);
  useEffect(() => {
    keys.current = (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyF") {
        const field = document.querySelector<HTMLInputElement>("[data-testid=desk-screen-pick] input[type=search]");
        if (!field) return false;
        field.focus();
        field.select();
        return true;
      }
      if (!isPlainKey(event) || event.shiftKey || isTypingTarget(event.target) || loading) return false;
      const digit = /^Digit([1-9])$/.exec(event.code);
      if (digit) {
        const value = sceneOrder[Number(digit[1]) - 1];
        if (!value) return false;
        pickScene(value);
        return true;
      }
      if (event.code === "KeyE" && covered) {
        takeOff();
        return true;
      }
      return false;
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (document.body.hasAttribute("data-sheet-open") || document.body.hasAttribute("data-dialog-open")) return;
      if (keys.current(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useShortcuts("Экран", [
    { keys: sceneOrder.length > 1 ? ["1", "…", String(sceneOrder.length)] : ["1"], label: `Заставка: ${sceneOrder.map((value) => (value === "round" ? "по кругу" : SCENE_LABEL[value].toLowerCase())).join(", ")}` },
    { keys: ["E"], label: "Убрать со стены человека или задачу" },
    { keys: ["Ctrl F"], label: "Найти, что показать на стене" },
  ]);

  return (
    <DeskPage width="full">
      <PageTitle
        title="Экран"
        actions={
          <>
            <Tooltip label="Стена загрузится заново — если зависла или не обновилась" side="bottom">
              <Button size="sm" variant="ghost" icon={<RotateCw aria-hidden size={14} />} onClick={() => show({ reload: true }, "Экран перезапускается")} data-testid="desk-screen-reload">
                Перезапустить
              </Button>
            </Tooltip>
            <Button size="sm" variant="secondary" icon={<Cast aria-hidden size={16} />} onClick={() => setConnecting(true)} data-testid="desk-screen-connect">
              Подключить экран
            </Button>
          </>
        }
      />

      <div className="screen-layout grid items-start gap-8">
        <div className="screen-main flex min-w-0 flex-col gap-3">
          <WallFrame />

          {/* the secretary's visitor and her words lie over everything on the wall: said first */}
          <Visits
            visitors={visitors}
            messages={messages}
            now={now}
            busyId={answer.isPending ? (answer.variables?.id ?? null) : null}
            onAnswer={(visit, value) => answer.mutate({ id: visit.id, answer: value })}
          />

          {/* one line under the wall: the receipt, what is up, what comes next and the moves of the moment */}
          <section className="screen-now flex flex-col" data-testid="desk-screen-now" data-tone={tone} data-mode={mode}>
            <div className="screen-now-head flex min-h-6 items-center gap-x-3" data-testid="desk-wall-receipt" data-tone={tone}>
              <h2 className="screen-now-label desk-label flex min-w-0 items-center gap-[7px] whitespace-nowrap text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-muted">
                <span aria-hidden className="screen-now-dot shrink-0" />
                {loading ? <Bone h={12} w={110} /> : <span className="truncate">{head}</span>}
              </h2>
              {screenName ? (
                <span className="ml-auto min-w-0 max-w-[40%] truncate text-[12px] leading-4 text-muted" title={screenName}>
                  {screenName}
                </span>
              ) : null}
            </div>
            {tone === "warn" ? (
              // what to do, not only what broke (D-160): the wall is a browser on a TV
              <p className="screen-help pl-[14px] text-[12px] leading-4 text-muted" data-testid="desk-wall-help">
                Проверьте, что телевизор включён, а на нём открыт Pulse — страница «Стена»
              </p>
            ) : null}
            <div className="screen-now-body flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-2.5 pt-1.5">
              <div className="min-w-0 flex-1">
                {loading ? (
                  <Bone h={28} w="55%" />
                ) : (
                  <p className="desk-figure text-[24px] leading-8 [overflow-wrap:anywhere]" data-testid="desk-screen-now-line">
                    {connected
                      ? wallNow(row, people.data ?? [], now, boards.data ?? [], { points, guest, taskTitle, boardPoints: wall.points.map((point) => point.id) })
                      : "Экран ещё не подключался"}
                  </p>
                )}
                {!loading && next ? (
                  <p className="mt-0.5 text-[13px] leading-[18px] text-muted" data-testid="desk-screen-next">
                    {next}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {/* the night dims the wall to its clock (D-96 §8); a late evening wakes it for two hours (D-105) */}
                {night ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className={awake ? "" : "desk-move"}
                    onClick={() => show({ wake: awake === null }, awake === null ? `Экран проснулся до ${tvTime(new Date(Date.now() + WAKE_MS))}` : "Экран снова спит")}
                    data-testid="desk-screen-wake"
                  >
                    {awake ? `Не спит до ${tvTime(awake)} · усыпить` : "Разбудить на два часа"}
                  </Button>
                ) : null}
                {/* a guest switched on by hand stays till a hand switches it off: here, where the director looks */}
                {guest ? (
                  <Tooltip label={guestEnds ? `Имена вернутся сами в ${tvTime(guestEnds)}` : "Имена на стене снова будут видны"} side="bottom">
                    <Button size="sm" variant="secondary" onClick={() => show({ guest: false }, "Гость ушёл: имена снова видны")} data-testid="desk-screen-guest-gone">
                      Гость ушёл
                    </Button>
                  </Tooltip>
                ) : null}
                {covered ? (
                  <>
                    <Tooltip label="Ещё 10 минут на стене — с этой минуты" side="bottom">
                      <Button size="sm" variant="secondary" onClick={moreTime} data-testid="desk-screen-more">
                        Ещё 10 мин
                      </Button>
                    </Tooltip>
                    <Tooltip label="Убрать со стены — вернутся заставки" keys={["E"]} side="bottom">
                      <Button size="sm" variant="secondary" onClick={takeOff} data-testid="desk-screen-ether">
                        Убрать со стены
                      </Button>
                    </Tooltip>
                  </>
                ) : null}
              </div>
            </div>
            <div className="screen-now-scenes border-t border-border/60 pt-3" data-testid="desk-screen-scenes">
              <SceneCards
                value={sceneValue}
                // what the office sees this minute: the screensaver, unless a person, an order or a board is up instead
                live={connected && mode === "ether" ? scene : null}
                clock={clock}
                calendar={calendarView}
                onPick={pickScene}
                items={sceneOrder.map((value, index) => ({ value, label: value === "round" ? "По кругу" : SCENE_LABEL[value], hint: String(index + 1) }))}
              />
            </div>
          </section>

          {wall.boardId ? (
            <section className="screen-cartridge flex flex-col" data-testid="desk-screen-cartridge">
              <SectionLabel className="mb-0.5">Доска на стене</SectionLabel>
              <div className="screen-cartridge-body flex flex-wrap items-center justify-between gap-3 border-t border-text py-2">
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-semibold leading-6">{wall.board ? wall.board.title : wall.loading ? "" : "Доска другого директора"}</p>
                  <p className="nums text-[13px] leading-[18px] text-muted">
                    {wall.board?.deleted_at ? "в корзине — на стене её уже нет" : until ? cartridgeLine(wall.counts.get(wall.boardId), until) : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {mine ? (
                    <Link href={`/desk/boards/${wall.boardId}`} className="screen-link inline-flex min-h-[36px] items-center px-3 text-[13px] font-medium text-text hover:underline">
                      Открыть
                    </Link>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!mine || boardControl.isPending}
                    onClick={() =>
                      boardControl.mutate(
                        // from the row as the cache holds it this instant: clicks in a row add up, a repeat does not
                        { until: boardExtendTo(queryClient.getQueryData<TvState | null>(tvKeys.state) ?? row, EXTEND_MINUTES, new Date()).toISOString() },
                        { onSuccess: (next) => toast(next.board_until ? `Доска на стене до ${tvTime(new Date(next.board_until))}` : "Продлил") },
                      )
                    }
                  >
                    +{EXTEND_MINUTES} мин
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => show(afterBoard(row, new Date()), () => ejectReceipt(queryClient, me.data, wall.board, notes.data ?? [], openBoard))}>
                    Убрать
                  </Button>
                  {guest ? (
                    <Button
                      size="sm"
                      variant={row?.board_guest ? "secondary" : "ghost"}
                      aria-pressed={row?.board_guest ?? false}
                      onClick={() => show({ boardGuest: !row?.board_guest }, row?.board_guest ? "Доска скрыта от гостя" : "Доска видна гостю")}
                    >
                      Показать гостю
                    </Button>
                  ) : null}
                </div>
              </div>
              {/* ◀ ✓ ▶ of the meeting on the wall — the phone's presenter in desk controls (D-121) */}
              {mine && wall.board ? <DeskPresenter boardId={wall.board.id} points={wall.points} now={now} /> : null}
            </section>
          ) : null}
        </div>

        <div className="screen-panel flex min-w-0 flex-col gap-4" data-testid="desk-screen-panel">
          {/* showing a person is the daily job: first, and its list as tall as the window lets it */}
          <Section title="Показать на стене" testId="desk-screen-show">
            <div className="flex flex-col gap-0.5 py-1">
              <SegmentTabs<Pick>
                aria-label="Что показать"
                value={shownPick}
                onChange={setPick}
                items={[
                  { value: "people", label: "Человека" },
                  { value: "task", label: "Дело" },
                  { value: "board", label: "Доску" },
                ]}
              />
              <p className="pt-1 text-[12px] leading-4 text-muted">
                {shownPick === "people"
                  ? "Его задачи, числа недели и фото — на 10 минут"
                  : shownPick === "task"
                    ? "Задача целиком, её путь и фото — на 10 минут"
                    : `На стене до ${tvTime(boardUntilFrom(now))}; «Неделя» — в круг до воскресенья`}
              </p>
            </div>
            <div ref={pickBox} className="screen-pick desk-fields flex min-h-0 flex-col [&_label]:!w-full" style={pickRoom ? { maxHeight: pickRoom } : undefined} data-testid="desk-screen-pick">
              {shownPick === "people" ? (
                <PeoplePick
                  people={people.data ?? []}
                  departments={departments.data ?? null}
                  now={now}
                  activeId={personId}
                  minutes={minutes}
                  onPick={(person) =>
                    show({ mode: "employee", employeeId: person.id }, person.id === personId ? "Ещё 10 минут" : `На стене — ${person.full_name.split(/\s+/)[0]} · 10 мин`)
                  }
                />
              ) : shownPick === "task" ? (
                <TaskPick
                  tasks={sent.data ?? []}
                  activeId={taskId}
                  minutes={minutes}
                  onPick={(task) => show({ mode: "task", taskId: task.id }, task.id === taskId ? "Ещё 10 минут" : `На стене — «${task.title.trim()}» · 10 мин`)}
                />
              ) : (
                <BoardsPick
                  boards={liveBoards}
                  counts={wall.counts}
                  wallId={wall.boardId}
                  weekId={weekId}
                  weekBusy={weekBoard.isPending}
                  loading={boards.isLoading}
                  creating={createBoard.isPending}
                  onPut={(board) => show({ ...takeDown, board: board.id }, `На стене — «${board.title}»`)}
                  onWeek={(board, on) =>
                    weekBoard.mutate(on ? board.id : null, {
                      onSuccess: () => toast(on ? "Доска недели — в круге заставок до воскресенья, 21:00" : "Доска ушла из круга заставок"),
                    })
                  }
                  onNew={newBoard}
                />
              )}
            </div>
          </Section>

          <Section title="Вид на стене" testId="desk-screen-look" note="Только вид — на стену заставку ставит её карточка">
            <SettingRow label="Часы">
              <SegmentTabs<ClockStyle> aria-label="Часы на стене" value={clock} onChange={setClock} items={CLOCK_STYLES.map((value) => ({ value, label: CLOCK_LABEL[value] }))} />
            </SettingRow>
            <SettingRow label="Календарь">
              <SegmentTabs<CalendarView> aria-label="Календарь на стене" value={calendarView} onChange={setCalendar} items={CALENDAR_VIEWS.map((value) => ({ value, label: CALENDAR_LABEL[value] }))} />
            </SettingRow>
            {points ? (
              <SettingRow label="Рейтинг">
                <SegmentTabs<RatingView> aria-label="Рейтинг на стене" value={ratingView} onChange={setRating} items={RATING_VIEWS.map((value) => ({ value, label: RATING_LABEL[value] }))} />
              </SettingRow>
            ) : null}
            <SettingRow label="Гость в кабинете" hint={guest ? (guestEnds ? `Имена скрыты до ${tvTime(guestEnds)}` : "Имена скрыты") : "Имена на стене видны"}>
              <Switch on={guest} label="Гость в кабинете" testId="desk-screen-guest" onToggle={() => show({ guest: !guest }, guest ? "Гость ушёл: имена снова видны" : "Гость в кабинете: имена скрыты")} />
            </SettingRow>
          </Section>
        </div>
      </div>

      <ConnectDialog open={connecting} onClose={() => setConnecting(false)} screens={screens} />
    </DeskPage>
  );
}
