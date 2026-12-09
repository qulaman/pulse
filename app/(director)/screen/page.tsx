"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";

import { BoardPresenter, usePresenterBusy } from "@/components/mindboard/BoardPresenter";
import { BoardSeam } from "@/components/screen/BoardSeam";
import { ScreenPageSkeleton } from "@/components/screen/RemoteSkeleton";
import { SceneThumb, type ThumbKind } from "@/components/screen/SceneThumb";
import r from "@/components/screen/remote.module.css";
import { useDisconnectScreen } from "@/components/screen/useDisconnectScreen";
import { useWallBoard } from "@/components/screen/useWallBoard";
import { LoginCodePanel } from "@/components/people/LoginCodePanel";
import { Button } from "@/components/ui/Button";
import { PageHead } from "@/components/ui/PageHead";
import { Body, Gauge, Key, Lcd, LcdDim, Led, Seam, Switch, type LedTone } from "@/components/ui/device/Device";
import { PersonPad } from "@/components/ui/device/PersonPad";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { ANSWERS } from "@/components/visits/VisitAsk";
import { useBoards } from "@/lib/mindboard/queries";
import { usePeople } from "@/lib/people/queries";
import { teamOf } from "@/lib/people/team";
import { usePointsEnabled } from "@/lib/points/queries";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { useMe } from "@/lib/tasks/queries";
import { hmAt } from "@/lib/datetime/calendar";
import { useTvControl } from "@/lib/tv/mutations";
import { useTvState, type TvState } from "@/lib/tv/queries";
import { CALENDAR_LABEL, CLOCK_LABEL, DISCONNECT_NOTE, keyLabels, RATING_LABEL, SCENE_LABEL, wallNext, wallNow, wallView } from "@/lib/tv/remote";
import {
  boardLive,
  CALENDAR_VIEWS,
  CAROUSEL_WORDS,
  CLOCK_STYLES,
  FOCUS_MS,
  RATING_VIEWS,
  WAKE_MS,
  wallAsleep,
  type CalendarView,
  type ClockStyle,
  type RatingView,
  type TvScene,
} from "@/lib/tv/state";
import { useNow } from "@/lib/useNow";
import { useAnswerVisit } from "@/lib/visits/mutations";
import { useVisits } from "@/lib/visits/queries";
import { awaitingDirector, unreadMessages, waitedSince } from "@/lib/visits/text";

/**
 * «Экран в кабинете» — the remote of the office TV in the director's pocket (D-76 §10, D-96, look and order D-247).
 *
 * The gesture it exists for: somebody walks into the office — the director presses their name — their work is on
 * the wall (CONCEPT §9). So the remote reads top to bottom by how often a thing is done, and nine presses out of
 * ten fit the first screen without a scroll:
 *
 *  1. «Стена сейчас» — a small picture of what is on the wall, its name, the screen's receipt (the director does
 *     not see the TV from the desk and must learn from the remote whether the command arrived or the screen has
 *     hung since yesterday — principle 8 for the TV) and what the wall does next. While a person or an order lies
 *     over the screensavers: «Ещё 10 мин» and «Убрать со стены»; while a guest is in the office: «Гость ушёл». Under
 *     it, when there is one: the visitor, the secretary's message, the board's presenter (D-121), the night switch
 *     (D-105).
 *  2. «Заставки» — the round as a switch (it is a mode, not a scene) and the scenes as tiles with their pictures.
 *     The lit tile is what is on the wall; a second press on it changes its view (week / month, digits / hands).
 *     A scene pressed by hand stops the round (D-123) — the line under «Стена сейчас» says so.
 *  3. «Кого показать» — the team (`teamOf`, D-194) as keys, one press.
 *  4. «Доска на стене» (D-102, D-140).
 *  5. «Гость в кабинете» (D-33, D-96).
 *  6. «Настройки стены» — a sheet with what is changed once a month: the views of the calendar, the rating and the
 *     clock as plain settings (nothing goes on the wall, the round keeps turning), «Подключить экран»
 *     (D-135), «Перезапустить экран» and «Отключить экран» (D-265) — the way out of the wall, which has no
 *     key of its own: the kiosk user's sign-in is closed on every device, after one question.
 *
 * Every command to the wall is one press, no confirmation; the remote has no offline queue — without the network a key says
 * «нет связи» (D-76 §3).
 */

/** The order on the wall has a name on the remote's display (D-123); the director reads tasks. */
function useTaskTitle(taskId: string | null) {
  return useQuery({
    queryKey: ["tv", "task-title", taskId],
    enabled: Boolean(taskId),
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      const supabase = createBrowserSupabase();
      const { data } = await supabase.from("tasks").select("title").eq("id", taskId!).maybeSingle();
      return data?.title ?? null;
    },
  });
}

const RECEIPT_COLOR = { ok: "var(--ok)", warn: "var(--warn)", muted: "var(--text-muted)" } as const;

/** The remote's blocks move with the design's spring (cards, counters): a slide, never a jump. */
const SLIDE = { type: "spring", stiffness: 260, damping: 24 } as const;
/**
 * A block that comes with the wall's state. The remote under it slides away first and the block fades in on the
 * room it made — faded in at once, it would show through the keys sliding over it; leaving, it is gone before
 * they slide back up over its place.
 */
const COMES_AND_GOES = {
  layout: "position",
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.2, delay: 0.12, ease: [0.2, 0, 0, 1] } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: [0.2, 0, 0, 1] } },
  transition: { layout: SLIDE },
} as const;

export default function ScreenPage() {
  // «ещё N мин» melts by itself: every ten seconds is enough, the minute is never late
  const now = useNow(10_000);
  const state = useTvState();
  const people = usePeople();
  // «Подключить экран» (D-135): a code for the wall's kiosk user, typed with the TV's remote
  const screens = (people.data ?? []).filter((p) => p.role === "tv" && p.is_active);
  const team = useMemo(() => teamOf(people.data ?? []), [people.data]);
  // the display names a person as their key does («Бекзат», «Айгерим С.»): one line, so putting somebody on the
  // wall does not make the plane taller and move the keys under the finger
  const named = useMemo(() => {
    const labels = keyLabels(team);
    return (people.data ?? []).map((person) => ({ id: person.id, full_name: labels.get(person.id) ?? person.full_name }));
  }, [people.data, team]);
  const [connect, setConnect] = useState<{ open: boolean; id: string | null; key: number }>({ open: false, id: null, key: 0 });
  const connectTo = screens.find((p) => p.id === connect.id) ?? (screens.length === 1 ? screens[0] : null);
  // «Отключить экран» (D-265): which screen, then one question — it signs the television out as well
  const [leave, setLeave] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const leaveFrom = screens.find((p) => p.id === leave.id) ?? (screens.length === 1 ? screens[0] : null);
  const disconnect = useDisconnectScreen();
  const closeLeave = () => setLeave((l) => ({ ...l, open: false }));
  const [settings, setSettings] = useState(false);
  const control = useTvControl();
  const visits = useVisits();
  const answer = useAnswerVisit();
  const me = useMe();
  const boards = useBoards(me.data?.userId);
  const pointsEnabled = usePointsEnabled();
  const taskTitle = useTaskTitle(state.data?.mode === "task" ? (state.data.task_id ?? null) : null);
  const wall = useWallBoard(state.data ?? null, now);
  const presenting = usePresenterBusy();

  if (state.isLoading || people.isLoading) return <ScreenPageSkeleton />;

  const row = state.data ?? null;
  // the wall as both remotes read it (`wallView`, lib/tv/remote.ts): the rating needs points (D-48) — its tile
  // waits for a known «on», the scene and the round follow the company switch (D-123); the week board takes its
  // turn last in the round (D-144) — the same round as the wall's; a person or an order over the screensaver is
  // `covered`: a scene or a board put up from here takes them down in the same command (`takeDown`), and no
  // tile is lit as «on the wall» meanwhile
  const {
    mode,
    points,
    guest,
    scene,
    round,
    week,
    ratingView,
    sceneKeys,
    clock,
    calendarView,
    guestEnds,
    night,
    awake,
    receipt,
    remainingMs,
    personId: onScreenId,
    covered,
    takeDown,
  } = wallView(row, now, { points: pointsEnabled.data });
  const visitor = awaitingDirector(visits.data ?? [])[0] ?? null;
  // the secretary's words on the wall (D-116): the newest one, as the wall shows it
  const messages = unreadMessages(visits.data ?? []);
  const message = messages[messages.length - 1] ?? null;
  // the screen has never come up: first how to bring it up, then the commands
  const neverSeen = !row?.seen_at;
  // the dot blinks while a command is on its way: from the press till the kiosk marked it shown
  const inFlight = control.isPending || presenting || (receipt.tone === "muted" && !neverSeen);
  const led: LedTone = inFlight ? "accent" : neverSeen ? "off" : receipt.tone;
  // the picture of the wall: what lies over the scenes first, then the scene
  const picture: ThumbKind =
    mode === "employee" ? "person" : mode === "task" ? "task" : wallAsleep(row, now) ? "night" : boardLive(row, now) ? "board" : guest && scene === "face" ? "welcome" : scene;
  const overWall = visitor?.status === "waiting" ? "Поверх всего — «К вам посетитель»" : message ? "Поверх всего — сообщение секретаря" : null;

  // the receipt of a command: its words in a toast, or (D-140) what the caller does instead
  const show = (input: Parameters<typeof control.mutate>[0], then: string | ((row: TvState) => void)) => {
    control.mutate(input, { onSuccess: (row) => (typeof then === "string" ? toast(then) : then(row)) });
  };

  /** The view a scene has, and the command and the words that change it. */
  const viewOf = (value: TvScene): { now: string; other: string; turn: () => void } | null => {
    if (value === "calendar") {
      const other: CalendarView = calendarView === "month" ? "week" : "month";
      return { now: CALENDAR_LABEL[calendarView], other: CALENDAR_LABEL[other], turn: () => show({ calendar: other }, `Календарь: ${CALENDAR_LABEL[other].toLowerCase()}`) };
    }
    if (value === "rating") {
      const other: RatingView = ratingView === "month" ? "week" : "month";
      return { now: RATING_LABEL[ratingView], other: RATING_LABEL[other], turn: () => show({ rating: other }, `Рейтинг: ${RATING_LABEL[other].toLowerCase()}`) };
    }
    if (value === "clock") {
      const other: ClockStyle = clock === "analog" ? "digital" : "analog";
      return { now: CLOCK_LABEL[clock], other: CLOCK_LABEL[other], turn: () => show({ clock: other }, `Часы: ${CLOCK_LABEL[other].toLowerCase()}`) };
    }
    return null;
  };

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      {/* the sky is lit only when the screen does not answer (D-117): a wall that simply works is quiet */}
      <PageHead title="Экран в кабинете" tone={receipt.tone === "warn" ? "warn" : "muted"} />

      <Body className="mx-auto mt-3 w-full max-w-[420px]">
        <Lcd>
          <div className="flex items-start gap-3" data-testid="remote-now">
            <div className={r.wall}>
              <SceneThumb kind={neverSeen ? "night" : picture} clock={clock} calendar={calendarView} />
            </div>
            <div className="min-w-0 flex-1">
              {neverSeen ? (
                <>
                  <p className="font-display text-[17px] font-bold leading-[22px] tracking-[-0.02em]">Экран ещё не подключался</p>
                  <LcdDim className="mt-1 block text-[13px] leading-[18px]">
                    Откройте Pulse на телевизоре и подключите его: «Настройки стены» внизу → «Подключить экран»
                  </LcdDim>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-1.5 text-[13px] leading-[18px]" style={{ color: RECEIPT_COLOR[receipt.tone] }} data-testid="remote-receipt">
                    <Led tone={led} blink={inFlight} />
                    <span className="min-w-0 truncate">{receipt.text}</span>
                  </p>
                  <p
                    className="mt-0.5 line-clamp-2 font-display text-[17px] font-bold leading-[22px] tracking-[-0.02em] [overflow-wrap:anywhere]"
                    data-testid="remote-now-line"
                  >
                    {wallNow(row, named, now, boards.data ?? [], {
                      points,
                      guest,
                      taskTitle: taskTitle.data,
                      boardPoints: wall.points.map((point) => point.id),
                    })}
                  </p>
                  {/* the third block keeps its height whatever is in it — the line of what is next, or the keys that
                      keep or take down what lies over the screensavers: a press on a person's key must not move the
                      keys from under the finger (a second press there adds ten minutes) */}
                  <div className="mt-1 flex min-h-[40px] items-start">
                    {covered ? (
                      <div className="grid w-full grid-cols-2 gap-2" data-testid="remote-cover">
                        <Key
                          className={r.chip}
                          data-testid="remote-more"
                          onClick={() =>
                            show(mode === "task" && row?.task_id ? { mode: "task", taskId: row.task_id } : { mode: "employee", employeeId: onScreenId ?? undefined }, "Ещё 10 минут")
                          }
                        >
                          Ещё 10 мин
                        </Key>
                        <Key className={r.chip} data-testid="remote-take-down" onClick={() => show({ mode: "ether" }, "Убрано со стены")}>
                          Убрать
                        </Key>
                      </div>
                    ) : guest && !overWall ? (
                      <Key className={r.chip} data-testid="remote-guest-gone" onClick={() => show({ guest: false }, "Гость ушёл: имена снова видны")}>
                        Гость ушёл
                      </Key>
                    ) : (
                      <LcdDim className="block text-[13px] leading-[18px]">
                        <span data-testid="remote-next-line">{overWall ?? wallNext(row, now, { points, guest, week, brief: true })}</span>
                      </LcdDim>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
          {/* the strip of the ten minutes: its row stays while nobody is on the wall, the strip fades in */}
          <div className="mt-3" style={{ opacity: covered ? 1 : 0, transition: "opacity var(--t-screen) var(--ease-out)" }}>
            <Gauge ratio={covered ? remainingMs / FOCUS_MS : 0} />
          </div>
        </Lcd>

        {/* blocks that come and go with the wall's state fade in place, and the remote under them slides
            (a spring) instead of jumping — the visitor card alone is ~230 px (FLIP: transform only) */}
        <AnimatePresence mode="popLayout" initial={false}>
          {/* the visitor at the secretary's desk: the answer from the remote too (D-96) */}
          {visitor ? (
            <motion.div key="visitor" {...COMES_AND_GOES}>
              <div className="mt-3 rounded-[16px] p-3" style={{ background: "color-mix(in srgb, var(--accent) 10%, transparent)" }} data-testid="remote-visitor">
                <p className="text-[13px] leading-4 text-muted">
                  {visitor.status === "waiting" ? "К вам посетитель" : "Посетитель ждёт"} · {waitedSince(visitor.created_at, now)}
                </p>
                <p className="mt-0.5 truncate font-display text-[17px] font-semibold leading-[22px]">
                  {visitor.note?.trim() || "Без имени"}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {ANSWERS.map((option) => (
                    <Key
                      key={option.value}
                      className={option.value === "invited" ? "col-span-2" : ""}
                      on={option.value === "invited"}
                      disabled={(answer.isPending && answer.variables?.id === visitor.id) || (option.value === "wait" && visitor.status === "wait")}
                      onClick={() => answer.mutate({ id: visitor.id, answer: option.value })}
                    >
                      <span className="text-[13px] leading-4">{option.label}</span>
                    </Key>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : null}

          {/* the secretary's message on the wall: «Понятно» from the remote takes it down (D-116) */}
          {message ? (
            <motion.div key="message" {...COMES_AND_GOES}>
              <div className="mt-3 rounded-[16px] p-3" style={{ background: "color-mix(in srgb, var(--accent) 10%, transparent)" }} data-testid="remote-message">
                <p className="text-[13px] leading-4 text-muted">
                  Сообщение · {waitedSince(message.created_at, now)}
                  {messages.length > 1 ? ` · ещё ${messages.length - 1}` : ""}
                </p>
                <p className="mt-0.5 line-clamp-2 font-display text-[17px] font-semibold leading-[22px] [overflow-wrap:anywhere]">
                  {message.note?.trim()}
                </p>
                <div className="mt-2 grid">
                  <Key
                    on
                    disabled={answer.isPending && answer.variables?.id === message.id}
                    onClick={() => answer.mutate({ id: message.id, answer: "read" })}
                  >
                    <span className="text-[13px] leading-4">Понятно</span>
                  </Key>
                </div>
              </div>
            </motion.div>
          ) : null}

          {/* the presenter (D-121): right under «Стена сейчас» while the director's board is on the wall —
              a meeting is run from here without scrolling the remote */}
          {wall.board && !wall.board.deleted_at ? (
            <motion.div key="presenter" {...COMES_AND_GOES}>
              <BoardPresenter variant="remote" boardId={wall.board.id} points={wall.points} now={now} />
            </motion.div>
          ) : null}

          {/* the night dims the wall to its clock (D-96 §8); the director working late wakes it
              for two hours, and the same switch puts it back to sleep (D-105) */}
          {night ? (
            <motion.div key="night" {...COMES_AND_GOES}>
              <div className="mt-3">
                <Switch
                  on={awake !== null}
                  icon={<SunIcon />}
                  title={awake ? "Экран не спит" : "Разбудить экран"}
                  value={awake ? `до ${hmAt(awake)}, потом снова ночь` : "ночь: тусклые часы до 08:00"}
                  onToggle={(next) =>
                    show(
                      { wake: next },
                      next ? `Экран проснулся до ${hmAt(new Date(Date.now() + WAKE_MS))}` : "Экран снова спит",
                    )
                  }
                />
              </div>
            </motion.div>
          ) : null}

          <motion.div key="keys" layout="position" transition={{ layout: SLIDE }}>
            {/* the scenes as tiles with their pictures, the round last. The framed tile is what is on the wall now.
                A press on another scene puts it up and stops the round (D-123); a second press on the framed one
                changes its view. The round is a mode, not a scene: its tile is never framed — it says «включён» */}
            <Seam label="Заставки" />
            <div className="mt-2 grid grid-cols-3 gap-2" data-testid="remote-scenes">
              {sceneKeys.map((value) => {
                const lit = scene === value && !covered;
                const view = viewOf(value);
                return (
                  <Key
                    key={value}
                    on={lit}
                    className={r.tile}
                    aria-label={lit && view && !round ? `${SCENE_LABEL[value]} на стене · ещё раз — ${view.other.toLowerCase()}` : SCENE_LABEL[value]}
                    data-testid={`remote-scene-${value}`}
                    onClick={() => {
                      // on the wall and standing: a second press turns its view; in the round's turn it pins the scene
                      if (lit && !round) view?.turn();
                      else show({ ...takeDown, scene: value }, `Заставка: ${SCENE_LABEL[value].toLowerCase()}`);
                    }}
                  >
                    <span className={r.tilePicture}>
                      <SceneThumb kind={value} clock={clock} calendar={calendarView} />
                    </span>
                    <span>
                      <span className={r.tileName}>{SCENE_LABEL[value]}</span>
                      <span className={r.tileView}>{view ? (lit && !round ? `ещё раз — ${view.other.toLowerCase()}` : view.now.toLowerCase()) : " "}</span>
                    </span>
                  </Key>
                );
              })}
              <Key
                className={r.tile}
                aria-pressed={round}
                aria-label={round ? `По кругу — включён, ${CAROUSEL_WORDS}` : "По кругу — выключен"}
                data-testid="remote-carousel"
                onClick={() =>
                  show(
                    // off pins the face: a round that a run-out board left (D-144) stops as well;
                    // under a person or an order the tile puts the round up, it does not stop it
                    round && !covered ? { carousel: false, scene: "face" } : { ...takeDown, carousel: true },
                    round && !covered ? "Заставки больше не меняются" : `Заставки меняются по кругу · ${CAROUSEL_WORDS}`,
                  )
                }
              >
                <span className={r.tilePicture}>
                  <SceneThumb kind="round" />
                </span>
                <span>
                  <span className={r.tileName}>По кругу</span>
                  <span className={r.tileView} style={round ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                    {round ? "включён" : "выключен"}
                  </span>
                </span>
              </Key>
            </div>

            <Seam label="Кого показать" />
            <div className="mt-2">
              <PersonPad
                // the team only (D-194): the people who are given work — never the director himself or another director
                people={team}
                activeId={onScreenId}
                now={now}
                groupLabel="Кого показать"
                ariaFor={(person, active) =>
                  active ? `${person.full_name} — на стене, продлить` : `Показать: ${person.full_name}`
                }
                onPick={(person) =>
                  show(
                    { mode: "employee", employeeId: person.id },
                    person.id === onScreenId
                      ? "Ещё 10 минут"
                      : `На стене — ${person.full_name.split(/\s+/)[0]} · 10 мин`,
                  )
                }
              />
            </div>

            {/* the director's boards (D-102, D-121): the one on the wall as a cartridge, the others on a shelf */}
            <BoardSeam wall={wall} row={row} now={now} guest={guest} show={show} />

            <div className="mt-5">
              <Switch
                on={guest}
                icon={<GuestIcon />}
                title="Гость в кабинете"
                value={
                  guest
                    ? guestEnds
                      ? `имена скрыты до ${hmAt(guestEnds)}`
                      : "без фамилий, очков и названий"
                    : "выключен"
                }
                onToggle={(next) => show({ guest: next }, next ? "Гость в кабинете: имена скрыты" : "Гость ушёл: имена снова видны")}
              />
            </div>

            {/* what is needed once a month lives one press away, out of the way of the daily keys */}
            <div className="mt-5 flex">
              <Key className={r.quiet} icon={<GearIcon />} data-testid="remote-settings" onClick={() => setSettings(true)}>
                Настройки стены
              </Key>
            </div>
          </motion.div>
        </AnimatePresence>
      </Body>

      <Sheet open={settings} onClose={() => setSettings(false)} title="Настройки стены">
        <div className="flex flex-col gap-4" data-testid="remote-settings-sheet">
          <p className="text-[13px] leading-[18px] text-muted">Как стена показывает заставки. Выбор запоминается и ничего не ставит на стену.</p>
          <Choice
            label="Календарь"
            values={CALENDAR_VIEWS}
            current={calendarView}
            words={CALENDAR_LABEL}
            icons={{ week: <WeekIcon />, month: <MonthIcon /> }}
            onPick={(value) => show({ calendar: value }, `Календарь: ${CALENDAR_LABEL[value].toLowerCase()}`)}
          />
          {pointsEnabled.data === true ? (
            <Choice
              label="Рейтинг"
              values={RATING_VIEWS}
              current={ratingView}
              words={RATING_LABEL}
              icons={{ week: <WeekIcon />, month: <MonthIcon /> }}
              onPick={(value) => show({ rating: value }, `Рейтинг: ${RATING_LABEL[value].toLowerCase()}`)}
            />
          ) : null}
          <Choice
            label="Часы"
            values={CLOCK_STYLES}
            current={clock}
            words={CLOCK_LABEL}
            icons={{ digital: <DigitsIcon />, analog: <HandsIcon /> }}
            onPick={(value) => show({ clock: value }, `Часы: ${CLOCK_LABEL[value].toLowerCase()}`)}
          />
          <div className="flex flex-col gap-2">
            <p className="px-1 font-display text-[13px] font-semibold leading-[18px] text-muted">Экран</p>
            {/* the wall signs in with a code from here: no email typed with a TV remote (D-135) */}
            <Key
              className={r.choice}
              icon={<ConnectIcon />}
              data-testid="remote-connect"
              onClick={() => {
                setSettings(false);
                setConnect((c) => ({ open: true, id: null, key: c.key + 1 }));
              }}
            >
              Подключить экран
            </Key>
            <Key
              className={r.choice}
              icon={<RefreshIcon />}
              data-testid="remote-reload"
              onClick={() => {
                setSettings(false);
                show({ reload: true }, "Экран перезапускается");
              }}
            >
              Перезапустить экран
            </Key>
            {/* the wall has no key to sign out with (principle 10): its sign-in is closed from here (D-265) */}
            {screens.length > 0 ? (
              <Key
                className={r.choice}
                icon={<DisconnectIcon />}
                data-testid="remote-disconnect"
                onClick={() => {
                  setSettings(false);
                  disconnect.clear();
                  setLeave({ open: true, id: null });
                }}
              >
                Отключить экран
              </Key>
            ) : null}
          </div>
        </div>
      </Sheet>

      <Sheet
        open={leave.open}
        onClose={() => !disconnect.pending && closeLeave()}
        title={leaveFrom ? `Отключить экран · ${leaveFrom.full_name}` : "Отключить экран"}
      >
        {leaveFrom ? (
          <div className="flex flex-col gap-3" data-testid="remote-disconnect-sheet">
            <p className="text-[16px] leading-[22px] text-muted">{DISCONNECT_NOTE}</p>
            {disconnect.error ? (
              <p role="alert" className="text-[14px] leading-[18px] text-danger">
                {disconnect.error}
              </p>
            ) : null}
            <Button block variant="danger" loading={disconnect.pending} data-testid="remote-disconnect-go" onClick={() => disconnect.run(leaveFrom, closeLeave)}>
              Отключить экран
            </Button>
            <Button block variant="ghost" disabled={disconnect.pending} onClick={closeLeave}>
              Отмена
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-[14px] leading-[18px] text-muted">Какой экран отключить?</p>
            {screens.map((screen) => (
              <Key key={screen.id} className={r.choice} icon={<DisconnectIcon />} onClick={() => setLeave((l) => ({ ...l, id: screen.id }))}>
                {screen.full_name}
              </Key>
            ))}
          </div>
        )}
      </Sheet>

      <Sheet
        open={connect.open}
        onClose={() => setConnect((c) => ({ ...c, open: false }))}
        title={connectTo ? `Подключить экран · ${connectTo.full_name}` : "Подключить экран"}
      >
        {connectTo ? (
          <LoginCodePanel
            key={connect.key}
            person={connectTo}
            tv
            autoIssue
            onDone={() => setConnect((c) => ({ ...c, open: false }))}
          />
        ) : screens.length > 1 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[14px] leading-[18px] text-muted">Какой экран подключить?</p>
            {screens.map((screen) => (
              <Key key={screen.id} className={r.choice} icon={<ConnectIcon />} onClick={() => setConnect((c) => ({ ...c, id: screen.id }))}>
                {screen.full_name}
              </Key>
            ))}
          </div>
        ) : (
          <p className="text-[16px] leading-[22px] text-muted">
            Экрана нет среди сотрудников: «Команда» → «Добавить сотрудника», роль «ТВ-экран». Потом — сюда.
          </p>
        )}
      </Sheet>
    </main>
  );
}

/**
 * A pair of views in the settings sheet: a plain setting. The saved one is always marked; a press changes how the
 * wall draws the scene and nothing else — no scene goes up, the round keeps turning.
 */
function Choice<T extends string>({
  label,
  values,
  current,
  words,
  icons,
  onPick,
}: {
  label: string;
  values: readonly T[];
  current: T;
  words: Record<T, string>;
  icons: Record<T, React.ReactNode>;
  onPick: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="px-1 font-display text-[13px] font-semibold leading-[18px] text-muted">{label}</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={label}>
        {values.map((value) => (
          <Key
            key={value}
            className={r.choice}
            on={current === value}
            role="radio"
            aria-checked={current === value}
            icon={icons[value]}
            onClick={() => {
              if (current !== value) onPick(value);
            }}
          >
            {words[value]}
          </Key>
        ))}
      </div>
    </div>
  );
}

const icon = {
  width: 20,
  height: 20,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ConnectIcon = () => (
  <svg {...icon}>
    <rect x="2.5" y="3.5" width="15" height="10" rx="1.6" />
    <path d="M7 16.5h6M10 13.5v3" />
    <path d="M8 8.5h4M10.5 7l1.5 1.5-1.5 1.5" />
  </svg>
);

const DisconnectIcon = () => (
  <svg {...icon}>
    <rect x="2.5" y="3.5" width="15" height="10" rx="1.6" />
    <path d="M7 16.5h6M10 13.5v3" />
    <path d="M8.4 6.9l3.2 3.2M11.6 6.9l-3.2 3.2" />
  </svg>
);

const RefreshIcon = () => (
  <svg {...icon}>
    <path d="M16.4 8.4A6.6 6.6 0 1 0 16 12.4" />
    <path d="M16.8 4.2v4.4h-4.4" />
  </svg>
);

const SunIcon = () => (
  <svg {...icon}>
    <circle cx="10" cy="10" r="3.4" />
    <path d="M10 2.6v1.8M10 15.6v1.8M2.6 10h1.8M15.6 10h1.8M4.8 4.8l1.3 1.3M13.9 13.9l1.3 1.3M4.8 15.2l1.3-1.3M13.9 6.1l1.3-1.3" />
  </svg>
);

const GuestIcon = () => (
  <svg {...icon}>
    <circle cx="10" cy="7" r="3.2" />
    <path d="M3.8 16.6c0-3 2.8-4.8 6.2-4.8s6.2 1.8 6.2 4.8" />
  </svg>
);

const HandsIcon = () => (
  <svg {...icon}>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 5.6V10l3 2" />
  </svg>
);

const WeekIcon = () => (
  <svg {...icon}>
    <rect x="2.8" y="4.2" width="14.4" height="12.2" rx="2.2" />
    <path d="M2.8 8.2h14.4" />
    <path d="M5.8 12.2h8.4" strokeWidth="2.4" />
  </svg>
);

const MonthIcon = () => (
  <svg {...icon}>
    <rect x="2.8" y="4.2" width="14.4" height="12.2" rx="2.2" />
    <path d="M2.8 8.2h14.4" />
    <path d="M6 11.2h.01M10 11.2h.01M14 11.2h.01M6 14h.01M10 14h.01M14 14h.01" strokeWidth="2.2" />
  </svg>
);

const DigitsIcon = () => (
  <svg {...icon}>
    <rect x="2.6" y="5" width="14.8" height="10" rx="2.2" />
    <path d="M6.4 8v4M9 8.2h1.8v1.8H9v2h1.8M13 8v4" />
  </svg>
);

const GearIcon = () => (
  <svg {...icon}>
    <path d="M3.4 6h7.2M14.4 6h2.2M3.4 14h2.2M9.4 14h7.2" />
    <circle cx="12.5" cy="6" r="1.9" />
    <circle cx="7.5" cy="14" r="1.9" />
  </svg>
);

