"use client";

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { CalendarClock, Megaphone, MessageSquareText, Trophy } from "lucide-react";
import { useLayoutEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";

// the desk's sheets in the order app/desk/layout.tsx puts them
import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/person-stats.css";
import "@/app/desk/team.css";
import "@/app/desk/tasks.css";
import "@/app/desk/errands.css";
import "@/app/desk/errands-pult.css";
import "@/app/desk/today.css";
import "@/app/desk/today-band.css";
import "@/app/desk/today-line.css";
import "@/app/desk/today-work.css";
import "@/app/desk/today-figures.css";
import "@/app/desk/today-pult.css";
import "@/app/desk/today-ether.css";
import "@/app/desk/today-feed.css";
import "@/app/desk/today-people.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";

import { momentOf, nextOf } from "@/app/dev/today-band/BandSandbox";
import { clockOf, DAY, dueOf, eventOf, idOf, MEETINGS, meetingOf, DUE, WORDS } from "@/app/dev/today-feed/FeedSandbox";
import { clientOf, dayOf, errandOf, ME, RACE } from "@/app/dev/today-pult/PultSandbox";
import { DECISIONS, EXTRAS, LATE, SENT, TEL, WATCH, WORKING, NOW as WORK_NOW, task } from "@/app/dev/today-work/WorkSandbox";
import { companyOf, rowsOf } from "@/app/dev/today/fixtures";
import type { MomentCounter } from "@/components/desk/tasks/MomentBar";
import { PeopleNowView, PersonWindow, type PersonRow } from "@/components/desk/today/PeopleNow";
import { Attention, Decisions, JustSent, Overdue, Working, type ExtraDecision, type WatchItem } from "@/components/desk/today/TodayParts";
import { DayAgenda, agendaOf } from "@/components/desk/today/day/DayAgenda";
import { DayColumn, type DaySlot } from "@/components/desk/today/day/DayColumn";
import { DayEther, type DayPin } from "@/components/desk/today/day/DayEther";
import { DayFeed } from "@/components/desk/today/day/DayFeed";
import { ReportsTile, WeekTile } from "@/components/desk/today/day/DayFigures";
import { DayLine } from "@/components/desk/today/day/DayLine";
import { DayMessages } from "@/components/desk/today/day/DayMessages";
import { DayMoment } from "@/components/desk/today/day/DayMoment";
import { DayNext, doorHolds, nextUp, restOfDay, standingNext } from "@/components/desk/today/day/DayNext";
import { DayPult } from "@/components/desk/today/day/DayPult";
import { Folded, Ghost } from "@/components/desk/today/day/kit";
import { meetingNow } from "@/components/desk/today/day/NowBand";
import { DeskPanelProvider, useDeskPanelState } from "@/components/desk/ui/DeskPanel";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { aqtobeDay, humanAqtobe } from "@/lib/ai/time";
import { nextEvent, ymdOfEvent } from "@/lib/calendar/agenda";
import type { CalendarEvent } from "@/lib/calendar/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import type { HomeMessage } from "@/lib/desk/home";
import { rowMoves, type Move } from "@/lib/desk/tasks";
import { errandKeys } from "@/lib/errands/queries";
import type { Announcement } from "@/lib/ether/queries";
import { lookOf } from "@/lib/idle/look";
import { setCompanyNames, useNamesKey } from "@/lib/people/names";
import { isTeamMember, peopleKeys, type Person } from "@/lib/people/queries";
import type { BoardTask } from "@/lib/pulse/board";
import { greeting } from "@/lib/pulse/briefing";
import type { DeskItem } from "@/lib/tasks/desk";
import { BLIND_NUDGE_HINT } from "@/lib/tasks/reasons";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TvEvent } from "@/lib/tv/feed";
import { useHydrated } from "@/lib/useHydrated";
import type { Visit, VisitAnswer } from "@/lib/visits/queries";

/** `deadline` — a quiet day whose one thing ahead is a task's deadline today: it stands in «Дальше» alone (D-253). */
export type PageDay = "busy" | "quiet" | "deadline";
type Theme = "dark" | "light";
type Setup = { day: PageDay; theme: Theme; width: number | null };

/** The made-up minute of the whole page: the line, the feed, «Дальше» and the agenda are said against it. */
const AT = "16:40";
const MINUTE = 60_000;
/** How many decisions stand before «…ещё N», as on the live screen. */
const DECISIONS_SHOWN = 6;
/** The menu's room on the left: the frame's work area starts where the live one does. */
const NAV = 253;
/** The live page's top bar over the work area (graphite.css `.desk-head`). */
const TOP = 56;
/** The widths the switch offers: the monitors the page is drawn for. */
const WIDTHS = [2560, 1920, 1440] as const;
const DATE = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Aqtobe" });

/** An ISO moment of a fixture made against another «now», moved by `by` ms; anything else stays. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function shifted<T>(value: T, by: number): T {
  if (typeof value === "string") return (ISO.test(value) ? new Date(new Date(value).getTime() + by).toISOString() : value) as T;
  if (Array.isArray(value)) return value.map((item) => shifted(item, by)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shifted(item, by)])) as T;
  return value;
}

/** A plain word in one of the director's tasks, unread: what «Сообщения» lists. */
function wordOf(id: string, title: string, who: string, text: string, minutes: number, by: number): HomeMessage {
  const said = new Date(WORK_NOW.getTime() - minutes * MINUTE).toISOString();
  const board = shifted(task(id, title, who, { last_message: { id: `m-${id}`, content: text, type: "text", sender_id: `p-${id}`, seq: 2, created_at: said }, seen_seq: 1 }), by);
  return { task: board, kind: "word", text, at: board.last_message?.created_at ?? board.updated_at, who };
}

/** The live screen's own links of the moment's counters. */
const COUNTER_HREF: Record<string, string> = {
  working: "/desk/tasks?tab=working",
  untaken: "/desk/tasks?tab=working&status=sent",
  today: "/desk/tasks?tab=yours&due=today",
  overdue: "/desk/tasks?tab=yours&due=overdue",
  held: "/desk/tasks?tab=working&status=held",
};

/** Everything the page shows on one made-up day, made once: the same data every render. */
function fixturesOf(which: PageDay, day: number, now: Date) {
  const busy = which === "busy";
  const by = now.getTime() - WORK_NOW.getTime();
  const company = companyOf("three");
  const team = company.people.filter(isTeamMember);

  /* the people: the same company both days — a quiet day leaves most of them free, two at calm work */
  const rows = rowsOf(company.people);
  let kept = 0;
  const people: PersonRow[] = busy
    ? rows
    : rows.map((row) => {
        if (row.away || !(row.look.busy || row.active > 0)) return row;
        // only work that goes well stays: nothing late, nothing handed in, nothing lying untaken
        const calm = row.ring === null && /в работе/.test(row.line);
        if (calm && kept < 2) {
          kept += 1;
          return row;
        }
        return { ...row, ring: null, line: "дел нет", active: 0, look: lookOf([]) };
      });

  /* the moment: amber with a queue on a busy day, green and calm on a quiet one — counting the people's work */
  const base = momentOf(busy ? "warn" : "calm", 0);
  const working = people.reduce((sum, row) => sum + row.active, 0);
  const values: Record<string, number> = busy ? { working: 9, untaken: 2, today: DUE.length, overdue: LATE.length, held: 1 } : { working, today: which === "deadline" ? 1 : 0 };
  const counters: MomentCounter[] = base.counters.map((counter) => ({ ...counter, value: values[counter.key] ?? counter.value, href: COUNTER_HREF[counter.key] }));
  const moment = busy
    ? {
        screen: { ...base.screen, value: DECISIONS.length, label: "задач ждут вас", detail: "2 на проверке · 1 просьба о сроке · 1 вопрос · 2 отказа" },
        counters,
        queue: DECISIONS.length + LATE.length,
      }
    : { screen: { ...base.screen, value: working, label: working === 1 ? "задача у команды" : working < 5 ? "задачи у команды" : "задач у команды" }, counters, queue: 0 };

  /* the day by the clock: today's meetings and deadlines; a quiet day has a deadline tomorrow and a meeting after it */
  const ahead = nextOf("due", day, now);
  const lone: TaskWithPeople[] | null = which === "deadline" ? ahead.tasks.slice(0, 1).map((row) => ({ ...row, deadline: clockOf(day, "18:00").toISOString() })) : null;
  const meetings: CalendarEvent[] = busy ? MEETINGS.map((row) => meetingOf(day, row)) : lone ? [] : ahead.events;
  const due: TaskWithPeople[] = busy ? DUE.map((row) => dueOf(day, row)) : (lone ?? []);
  const open: TaskWithPeople[] = busy ? due : (lone ?? ahead.tasks);
  const today = todayYmd(now);
  const todays = meetings.filter((event) => ymdOfEvent(event) === today);
  const meeting = meetingNow(meetings, now);
  const upcoming = nextUp(meetings, open, now, meeting);
  const agenda = agendaOf(meetings, now, meeting);
  const later = nextEvent(meetings.filter((event) => ymdOfEvent(event) > today), now);

  /* the company's day: what the wall told, up to the made-up minute */
  const feed: TvEvent[] = busy ? DAY.filter((step) => step[0] <= AT).map((step, index) => eventOf(step, clockOf(day, step[0]), `e${index}`)) : [];
  const taskIds = new Map(DAY.flatMap((step) => (step[3] && step[4] ? [[step[3].trim().toLowerCase(), step[4]] as const] : [])));

  /* the director's own lists */
  const decisions: DeskItem[] = busy ? shifted(DECISIONS, by) : [];
  const extras: ExtraDecision[] = busy ? shifted(EXTRAS, by) : [];
  const watch: WatchItem[] = busy ? shifted(WATCH, by) : [];
  const late: DeskItem[] = busy ? shifted(LATE, by) : [];
  const sent: BoardTask[] = busy ? shifted(SENT, by) : [];
  // the team's work that goes without the director: there on a quiet day too
  const inWork = shifted(WORKING, by) as unknown as TaskWithPeople[];
  const words: HomeMessage[] = busy
    ? [
        wordOf("w1", "Фасад, лист 4", "Алексей Смирнов", "Заказчик просит заменить облицовку на кассеты, жду решения по бюджету — без него лист не закрыть.", 12, by),
        wordOf("w2", "Пропуска на объект «Южный»", "Ерлан Бекетов", "Список на 12 человек отдал в охрану, подтвердят завтра до 10:00.", 41, by),
        wordOf("w3", "Сверка актов за ноябрь", "Айгуль Сарсенова", "Акт подписали, оригинал у меня.", 95, by),
      ]
    : [];

  /* «Эфир»: the morning's word to everyone, read by most */
  const pin: DayPin | null = busy
    ? {
        item: {
          id: "a1",
          company_id: "c",
          author_id: ME.userId,
          audio_path: null,
          created_at: clockOf(day, "10:00").toISOString(),
          transcript: WORDS,
          author: { full_name: ME.fullName },
          acks: team.slice(0, 9).map((person) => ({ user_id: person.id, created_at: clockOf(day, "10:05").toISOString(), user: { full_name: person.full_name } })),
        } as Announcement,
        until: null,
      }
    : null;

  return {
    busy,
    company,
    team,
    moment,
    meetings,
    todays,
    due,
    meeting,
    upcoming,
    agenda,
    later,
    reminders: busy ? { count: 2, next: clockOf(day, "17:00") } : { count: 0, next: null },
    feed,
    taskIds,
    decisions,
    extras,
    watch,
    late,
    sent,
    inWork,
    words,
    people,
    pin,
    visitors: busy ? nextOf("door", day, now).visitors : [],
    reports: busy ? dayOf(19, 7, 2) : dayOf(19, 0, 0),
  };
}

/** The query cache the blocks read: the secretary, her catalogue, the director's requests, the people — nothing asks the server. */
function clientFor(busy: boolean, people: readonly Person[]): QueryClient {
  const at = Date.now();
  const client = clientOf(7, busy ? "busy" : "calm", at);
  client.setQueryData(peopleKeys.all, people);
  if (busy) {
    // two requests on their way: a coffee carried, a tea nobody has taken yet
    const errands = [
      errandOf(at, 4, {
        id: "e1",
        kind: "coffee",
        label: "Кофе",
        note: "без сахара",
        status: "accepted",
        accepted_at: new Date(at - 2 * MINUTE).toISOString(),
        eta_at: new Date(at + 3 * MINUTE).toISOString(),
        claimed_by: "s1",
        claimed: { full_name: "Сауле Нурланова" },
      }),
      errandOf(at, 1, { id: "e3", kind: "tea", label: "Чай", status: "sent" }),
    ];
    client.setQueryData(errandKeys.list(), errands);
  }
  return client;
}

export function TodayPageSandbox(setup: Setup) {
  // the made-up day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...setup} /> : null;
}

function Sandbox(setup: Setup) {
  const [data] = useState(() => {
    const day = aqtobeDay(new Date());
    const now = clockOf(day, AT);
    const fixtures = fixturesOf(setup.day, day, now);
    return { now, fixtures, client: clientFor(fixtures.busy, fixtures.company.people) };
  });
  const panel = useDeskPanelState();

  // the desk's look on <html>, as DESK_SHEET_SCRIPT puts it on /desk
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.surface = "desk";
    root.dataset.journal = "";
    root.dataset.graphite = "";
    root.dataset.deskTheme = setup.theme;
    return () => {
      delete root.dataset.surface;
      delete root.dataset.journal;
      delete root.dataset.graphite;
      delete root.dataset.deskTheme;
    };
  }, [setup.theme]);

  return (
    <QueryClientProvider client={data.client}>
      <DeskPanelProvider value={panel.api}>
        <Today setup={setup} now={data.now} f={data.fixtures} />
      </DeskPanelProvider>
    </QueryClientProvider>
  );
}

function Today({ setup, now, f }: { setup: Setup; now: Date; f: ReturnType<typeof fixturesOf> }) {
  const [said, setSaid] = useState("—");
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [chosenId, setChosenId] = useState<string | null>(null);
  // the names told apart against the company, as the roster does on /desk: «Марат О.»
  useNamesKey();
  useLayoutEffect(() => setCompanyNames(f.company.people.map((person) => person.full_name)), [f.company]);

  const note = (words: string) => setSaid(words);
  const openTask = (id: string) => note(`задача ${id}`);
  const movesOf = (item: DeskItem): Move[] => rowMoves(item.task, item.reason, { request: item.task.time_request, suggestion: item.task.suggestion, nudgedAt: item.task.nudged_at }, now);
  const onMove = (move: Move, item: DeskItem) => note(`${move.action}: ${item.task.id}`);
  const menuOf = (item: DeskItem): MenuItem[] => [{ key: "open", label: "Открыть", onSelect: () => openTask(item.task.id) }];
  const onMenu = (item: DeskItem, event: MouseEvent) => {
    event.preventDefault();
    note(`меню: ${item.task.id}`);
  };
  const taskMenu = (task: BoardTask): MenuItem[] => [{ key: "open", label: "Открыть", onSelect: () => openTask(task.id) }];
  const announce = () => note("объявить: строка поручения начнётся со слова «всем»");
  const visitors = useMemo(() => f.visitors.filter((visit) => !gone.has(visit.id)), [f.visitors, gone]);
  // the thing that stands large in «Дальше» is not said again in «Встречи и сроки» (D-253), as on the
  // live page: answer the visitor, and the nearest hour takes the cell and leaves the block
  const rest = restOfDay(f.agenda, f.due, standingNext(doorHolds(visitors.length, 0, false), f.meeting, f.upcoming));
  const none = f.meeting || rest.took ? "больше сегодня нет" : "сегодня нет";
  const agendaWords = f.later ? `${none} · ближайшая ${humanAqtobe(new Date(f.later.starts_at), now)} — «${f.later.title}»` : none;
  const answer = (visit: Visit, value: VisitAnswer) => {
    note(`${visit.note} → ${value}`);
    setGone((was) => new Set([...was, visit.id]));
  };

  const line = <DayLine feed={f.feed} events={f.todays} due={f.due} now={now} onOpenTask={openTask} onAsk={(text) => note(`строка поручения: «${text}»`)} />;
  const moment = <DayMoment screen={f.moment.screen} counters={f.moment.counters} queue={f.moment.queue} />;
  const next = (
    <DayNext
      visitors={visitors}
      messages={[]}
      onAnswer={answer}
      busyId={null}
      doorNote={null}
      doorFailed={false}
      meeting={f.meeting}
      upcoming={f.upcoming}
      calendarNote={null}
      now={now}
      onOpenTask={openTask}
    />
  );

  /* the work, in the live screen's order: a list with nothing in it is not drawn; «Ждут вас» and «Сообщения» fold */
  const work: DaySlot[] = [
    {
      key: "decisions",
      node: (
        <Decisions
          items={f.decisions}
          limit={DECISIONS_SHOWN}
          openId={null}
          cursorId={null}
          movesOf={movesOf}
          onMove={onMove}
          onOpen={openTask}
          menuOf={menuOf}
          onMenu={onMenu}
          now={now}
          drafts={DRAFTS}
          extras={f.extras}
          failed={false}
          extrasNote={null}
          extrasUnknown={false}
          watching={f.watch.length > 0}
        />
      ),
    },
  ];
  if (f.watch.length > 0) {
    work.push({
      key: "attention",
      node: (
        <Attention
          items={f.watch}
          departments={{ text: "В отделах: 2 просрочены больше 2 дней", href: "/desk/tasks?tab=departments" }}
          openId={null}
          telOf={(item) => (item.reason === "no_push" ? (TEL[item.task.id] ?? null) : null)}
          moveOf={(item) => {
            const move = rowMoves(item.task, null, { nudgedAt: item.task.nudged_at }, now)[0] ?? null;
            return move && item.reason === "no_push" && move.action === "nudge" ? { ...move, title: BLIND_NUDGE_HINT } : move;
          }}
          onMove={(move, pressed) => note(`${move.action}: ${pressed.id}`)}
          onOpen={openTask}
          menuOf={taskMenu}
          onMenu={(pressed, event) => {
            event.preventDefault();
            note(`меню: ${pressed.id}`);
          }}
          now={now}
        />
      ),
    });
  }
  if (f.late.length > 0) {
    work.push({ key: "overdue", node: <Overdue items={f.late} openId={null} cursorId={null} movesOf={movesOf} onMove={onMove} onOpen={openTask} menuOf={menuOf} onMenu={onMenu} now={now} drafts={DRAFTS} /> });
  }
  if (f.sent.length > 0) work.push({ key: "sent", node: <JustSent tasks={f.sent} now={now} onOpen={openTask} openId={null} /> });
  if (f.words.length > 0) work.push({ key: "messages", node: <DayMessages me={ME} messages={f.words} now={now} onOpenTask={openTask} index={0} /> });
  else work.push({ key: "messages", node: <Folded icon={MessageSquareText} sign="messages" title="Сообщения" words="всё прочитано" testId="today-quiet-messages" /> });
  work.push({
    key: "working",
    node: <Working tasks={f.inWork} total={f.inWork.length + 3} openId={null} onOpen={openTask} menuOf={() => []} onMenu={(_task, event) => event.preventDefault()} now={now} />,
  });
  const feedCard = (
    <DayFeed
      events={f.feed}
      loading={false}
      failed={false}
      note={null}
      now={now}
      idOf={idOf}
      taskOf={(title) => (title ? (f.taskIds.get(title.trim().toLowerCase()) ?? null) : null)}
      onOpenTask={openTask}
      etherHrefOf={() => "/desk/ether"}
      index={0}
    />
  );

  /* the people, and under them what was said to them all */
  const opened = f.people.find((row) => row.id === chosenId) ?? null;
  const crew: DaySlot[] = [
    {
      key: "people",
      node: (
        <>
          <PeopleNowView
            rows={f.people}
            loading={false}
            failed={false}
            chosenId={opened ? opened.id : null}
            onOpen={(id) => setChosenId(id)}
            onMenu={(_id, event) => event.preventDefault()}
            note={null}
            people={f.company.people}
            departments={f.company.departments}
          />
          {/* the person's window (D-252): drawn where the sandbox draws the shell's window */}
          {opened ? (
            <PersonWindow id={opened.id} onClose={() => setChosenId(null)}>
              <div className="flex flex-col gap-1" data-testid="today-person-panel">
                <p className="desk-figure truncate text-[20px] leading-7">{opened.name}</p>
                <p className="text-[13px] leading-[18px] text-muted">{opened.line}</p>
                <p className="text-[13px] leading-[18px] text-muted">Здесь на живом экране — карточка человека: его задачи и «Дать задачу».</p>
              </div>
            </PersonWindow>
          ) : null}
        </>
      ),
    },
    {
      key: "ether",
      node: f.pin ? (
        <DayEther pin={f.pin} more={0} team={f.team} director loading={false} note={null} now={now} onAnnounce={announce} index={0} />
      ) : (
        <Folded icon={Megaphone} sign="ether" title="Эфир" href="/desk/ether" words="объявлений сегодня нет" testId="today-quiet-ether">
          <Ghost icon={Megaphone} pen onPress={announce} title="Строка поручения начнётся со слова «всем» — объявление получит вся команда" testId="today-quiet-ether-announce">
            Объявить
          </Ghost>
        </Folded>
      ),
    },
  ];

  /* the day by the clock and its figures */
  const daySlots: DaySlot[] = [
    {
      key: "agenda",
      node:
        rest.events.length > 0 || rest.due.length > 0 || f.reminders.count > 0 ? (
          <DayAgenda events={rest.events} due={rest.due} reminders={f.reminders} onOpenTask={openTask} now={now} note={null} index={0} />
        ) : (
          <Folded icon={CalendarClock} sign="calendar" title="Встречи и сроки" href="/desk/calendar" words={agendaWords} testId="today-quiet-agenda" />
        ),
    },
    { key: "reports", node: <ReportsTile day={f.reports} index={0} remind={ME} now={now} /> },
    {
      key: "rating",
      node: f.busy ? (
        <WeekTile rows={RACE} index={1} />
      ) : (
        <Folded icon={Trophy} sign="rating" title="Неделя" href="/desk/rating" words="очков за неделю пока нет" wordsTitle="Начислите строкой поручения: «Марату 50 очков за объект»" testId="today-quiet-rating" />
      ),
    },
  ];

  return (
    // the window as the desk's shell draws it: the body never scrolls, the work area does (#desk-main)
    <div className="h-dvh" style={{ background: "var(--chrome)", color: "var(--ink)" }}>
      <div className="flex h-full flex-col" style={{ maxWidth: setup.width ?? undefined, paddingLeft: NAV, paddingTop: TOP }} data-testid="sandbox-frame">
        <main id="desk-main" className="relative isolate min-h-0 flex-1 overflow-y-auto">
          <DeskPage width="full">
            <div className="flex w-full min-w-0 flex-col gap-5">
              <PageTitle title="Сегодня" state={{ text: `${DATE.format(now)} · ${greeting(now, ME.fullName.split(" ")[0] ?? "")}` }} />
              <div className="@container">
                <DayColumn line={line} moment={moment} pult={<DayPult me={ME} index={0} />} next={next} work={work} feed={feedCard} people={crew} day={daySlots} />
              </div>
            </div>
          </DeskPage>
        </main>
      </div>
      <Switch setup={setup} said={said} />
    </div>
  );
}

const DRAFTS: ReadonlySet<string> = new Set(["d4", "l2"]);

/** The sandbox's own switch, in the menu's empty room: the day, the theme, the monitor; what was last pressed. */
function Switch({ setup, said }: { setup: Setup; said: string }) {
  const href = (change: Partial<{ day: PageDay; theme: Theme; w: number | null }>) => {
    const day = change.day ?? setup.day;
    const theme = change.theme ?? setup.theme;
    const w = "w" in change ? change.w : setup.width;
    const params = new URLSearchParams({ day });
    if (theme === "light") params.set("theme", "light");
    if (w) params.set("w", String(w));
    return `?${params.toString()}`;
  };
  return (
    <nav className="fixed left-3 top-3 z-50 flex flex-col gap-2 text-[12px]" style={{ width: NAV - 24 }} data-testid="sandbox-switch">
      <Row>
        <Pick on={setup.day === "busy"} href={href({ day: "busy" })}>
          занятой день
        </Pick>
        <Pick on={setup.day === "quiet"} href={href({ day: "quiet" })}>
          тихий день
        </Pick>
        <Pick on={setup.day === "deadline"} href={href({ day: "deadline" })}>
          один срок
        </Pick>
      </Row>
      <Row>
        <Pick on={setup.theme === "dark"} href={href({ theme: "dark" })}>
          тёмная
        </Pick>
        <Pick on={setup.theme === "light"} href={href({ theme: "light" })}>
          светлая
        </Pick>
      </Row>
      <Row>
        {WIDTHS.map((w) => (
          <Pick key={w} on={setup.width === w} href={href({ w })}>
            {w}
          </Pick>
        ))}
        <Pick on={setup.width === null} href={href({ w: null })}>
          окно
        </Pick>
      </Row>
      <p className="truncate" style={{ color: "var(--ink-3)" }} title={said} data-testid="sandbox-said">
        нажато: {said}
      </p>
    </nav>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1">{children}</div>;
}

function Pick({ on, href, children }: { on: boolean; href: string; children: ReactNode }) {
  return (
    <a href={href} className="rounded-[6px] px-2 py-1" style={{ background: on ? "var(--pen)" : "var(--hover)", color: on ? "var(--on-pen)" : "var(--ink-2)" }}>
      {children}
    </a>
  );
}
