"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Mascot } from "@/components/brand/Mascot";
import { RecurrenceSection } from "@/components/recurrence/RecurrenceSection";
import { Icon } from "@/components/tasks/icons";
import { Button } from "@/components/ui/Button";
import { HeadButton } from "@/components/ui/HeadButton";
import { PageHead } from "@/components/ui/PageHead";
import { Sheet } from "@/components/ui/Sheet";
import { usePhones } from "@/lib/people/card-queries";
import { shortName } from "@/lib/people/names";
import { useTaskReactions } from "@/lib/points/game";
import { usePointsEnabled } from "@/lib/points/queries";
import { isReactable, showsReactionBar } from "@/lib/points/reactions";
import { usePushHealth } from "@/lib/push/health-query";
import type { BoardTask } from "@/lib/pulse/board";
import type { Rule } from "@/lib/recurrence/queries";
import { noPushIds, type AttentionVerdict } from "@/lib/tasks/attention";
import type { DeskReason } from "@/lib/tasks/reasons";
import type { TaskActions } from "@/lib/tasks/mutations";
import {
  closedSections,
  directorScreen,
  directorTabOf,
  DIRECTOR_TAB_LABEL,
  matchesQuery,
  peopleLoad,
  reasonFor,
  workingSections,
  yoursSections,
  type DirectorTab,
  type Section,
} from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { compareTasks } from "@/lib/tasks/grouping";
import { purgeWords } from "@/lib/tasks/status-text";
import { useSearchHold } from "@/lib/ui/searchHold";

import { delegatesByParent, doerBelow, isDirectorTask } from "@/lib/tasks/department";
import { HEAD_TAB_LABEL, headScreen, oneCardPerWork, quietWord } from "@/lib/tasks/head-view";
import type { Me } from "@/lib/tasks/queries";

import { DepartmentsBlock } from "./DepartmentsBlock";
import { DirectorTaskCard } from "./DirectorTaskCard";
import { PeopleStrip } from "./PeopleStrip";
import { StatusScreen } from "./StatusScreen";
import { TabColumnBox, Tabs } from "./Tabs";
import { TaskColumn, useAccordion, useRevealOpen } from "./TaskList";
import { useDirectorControls } from "./useDirectorControls";
import { useFirstLook } from "./useFirstLook";
import type { DirectorDepartments } from "./useDirectorDepartments";
import { dateLineRu } from "@/lib/ai/time";

const NONE: ReadonlySet<string> = new Set();

/** The quiet word on the director's own task standing in a department (D-241). */
const FROM_YOU = "от вас";

/** A head's «У отдела»: the group of what the director gave the head's people himself (D-241). */
const FROM_DIRECTOR_TITLE = "От директора";

/** A task under «Отделы» is a card of its own: the same task may stand in the list above (D-241). */
const departmentCardId = (taskId: string) => `dept:${taskId}`;
const NO_VACANT: ReadonlyMap<string, string> = new Map();


/**
 * «Задачи» директора (D-83): a status screen on top — whose move it is, how the open work
 * splits, the nearest deadline — then the people who hold the work, then three tabs
 * «Ждут вас / В работе / Закрытые», and the tasks as cards that open in place with their
 * buttons. The tab that asks for a move opens its first card by itself, and when that
 * move is made the next card takes its place — the director clears the pile without
 * leaving the list (principle 1). All actions are the existing ones (`useTaskActions`).
 */
export function DirectorTasksView({
  meId,
  companyId,
  tasks: given,
  board,
  vacant = NO_VACANT,
  actions: base,
  now,
  onPurge,
  purging: purgePending = false,
  closedPages,
  rules,
  departments,
  viewer = null,
  quiet = NONE,
  far = NONE,
  notice = null,
  title = "Задачи",
  switcher,
  onlyIds = null,
  onGive,
  fresh = true,
}: {
  meId: string;
  companyId: string;
  /**
   * Everything this director handed out (`useSentTasks`) — the director's own lane: a task by his
   * hand never carries a department (CONTRACT §2.2), so the status screen, the tabs and «Ждут вас»
   * hear nothing of the departments (D-224).
   */
  tasks: readonly TaskWithPeople[];
  /** The live board (`usePulseBoard`): questions, refusal reasons, last words, read cursors. */
  board: readonly BoardTask[];
  /**
   * A department's task handed in or refused where nobody heads the branch at work all the way up
   * waits for the director (D-224, D-236, `useOwnBoard`): by task id, the card's tail in words
   * (`vacancyWords`: «Склад · без руководителя», «Опт · за Ерлана: в отпуске»). Those rows of the
   * board join the list — «Ждут вас», the status screen, the number. On a head's «Отдел» the same map
   * says whom the head stands in for (`standInsOf`: «за Ерлана: в отпуске») and adds no rows.
   */
  vacant?: ReadonlyMap<string, string>;
  actions: TaskActions;
  now: Date;
  /** «Очистить закрытые» — the director's (`purge_closed_tasks`); absent — no such button. */
  onPurge?: (done: () => void) => void;
  purging?: boolean;
  /**
   * The closed tasks come a page at a time (D-130): how many there are on the server, and the
   * next page. Absent — the list holds all of them (the /dev sandbox).
   */
  closedPages?: { total: number | undefined; loading: boolean; onMore: () => void };
  /** «Повторы» (D-148) of the /dev sandbox; absent — the company's, from the server. */
  rules?: readonly Rule[];
  /** The departments under «У команды» and their one line in «Ждут вас» (D-224); absent or empty — the screen as it was. */
  departments?: DirectorDepartments;
  /**
   * A head reads the screen — «Отдел» of their «Дела» (D-222): the department's work they run, in the
   * head's words («Ждут меня · У отдела · Закрытые»), with the director's keys but «Удалить», no
   * «Повторы», reactions or «Очистить». Absent — the director, as always.
   */
  viewer?: Pick<Me, "userId" | "role"> | null;
  /** Tasks the reader sees and does not run — what else the head's people hold: quiet, «от директора» / «от Марата», no keys. */
  quiet?: ReadonlySet<string>;
  /**
   * Tasks the reader runs where a nearer head decides — a group with a head of its own (D-224): «У
   * отдела» with their keys, but no reason — not in «Ждут меня», not in the number, not in the status screen.
   */
  far?: ReadonlySet<string>;
  /** A head away himself (D-236): who decides his department's work meanwhile (`awayNotice`), one quiet line under the switch. */
  notice?: string | null;
  title?: string;
  /** Under the title: the head's «Мои дела · Отдел». */
  switcher?: ReactNode;
  /** Whom «Передать» and «Выдать снова» may give a task to — the head's branch. */
  onlyIds?: ReadonlySet<string> | null;
  /** A head's «+» (D-227): «Новая задача», with the person the list is narrowed to, if any. */
  onGive?: (personId: string | null) => void;
  /** The list has been read from the server since the screen opened: the first look is decided on it (D-173); absent — it is. */
  fresh?: boolean;
}) {
  const head = viewer?.role === "manager";
  const labels = head ? HEAD_TAB_LABEL : DIRECTOR_TAB_LABEL;
  // the director's list and what of the departments waits for him — a vacant branch's hand-in (D-224)
  const all = useMemo(() => {
    if (vacant.size === 0) return given;
    const listed = new Set(given.map((task) => task.id));
    const more = board.filter((row) => vacant.has(row.id) && !listed.has(row.id));
    return more.length > 0 ? [...given, ...more] : given;
  }, [given, board, vacant]);
  // the director's own reactions (D-133): gold on the card, the row of seven once it is handed in
  const reactions = useTaskReactions();
  const pointsEnabled = usePointsEnabled().data === true;
  const [personId, setPersonId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [purgeAsk, setPurgeAsk] = useState(false);
  const searchField = useRef<HTMLInputElement>(null);
  const holdSearch = useSearchHold(searchField, query);

  // the board holds the company; the director's rows are his lane — every task without a department,
  // whoever gave it: he is the one who answers its question and decides its refusal (`task_owner`)
  const rows = useMemo(() => {
    const map = new Map<string, BoardTask>();
    // a head's rows are the department's work they run: whoever of the branch gave it (D-222)
    for (const row of board) if (head ? !quiet.has(row.id) : isDirectorTask(row) || vacant.has(row.id)) map.set(row.id, row);
    return map;
  }, [board, head, quiet, vacant]);
  // a department's card, unfolded under «Отделы», reads the same board: its question, its refusal
  const boardById = useMemo(() => new Map(board.map((row) => [row.id, row])), [board]);
  // a task of his a head passed down: who does it now (D-223), from the subtask on the board
  const delegates = useMemo(() => delegatesByParent(board), [board]);

  const reasons = useMemo(() => {
    const map = new Map<string, DeskReason>();
    for (const task of all) {
      // a task the reader does not run, or one a group's own head decides, waits for nobody's move here (D-224)
      if (quiet.has(task.id) || far.has(task.id)) continue;
      const row = rows.get(task.id);
      const reason = reasonFor(task, row?.question, now, Boolean(row?.time_request));
      if (reason) map.set(task.id, reason);
    }
    return map;
  }, [all, rows, now, quiet, far]);

  // whose pushes do not reach them (D-114): an order to them needs the director at once (D-194)
  const health = usePushHealth();
  const noPush = useMemo(() => noPushIds(health.data), [health.data]);
  const phones = usePhones();

  // a head's «Отдел»: a task and its subtask are one work — one card, the one above (D-234)
  const listed = useMemo(() => (head ? oneCardPerWork(all, (id) => reasons.has(id)) : all), [head, all, reasons]);
  const people = useMemo(() => peopleLoad(listed, reasons), [listed, reasons]);
  const scoped = useMemo(() => (personId ? listed.filter((task) => task.assignee_id === personId) : listed), [listed, personId]);
  // the verdict counts only what the reader runs and is called by (D-224): the director's orders to a
  // head's people are seen, not heard; a group's work its own head is called by is not the head above's alarm.
  // A head away (D-236) is called by none of it, yet it is his department's: the screen counts it, calmly
  // What is seen and not heard still stands on the screen: counted, calmly — the words never say «нет»
  // over cards that are there. Each task at the stage of the one who does it (D-194)
  const screen = useMemo(() => {
    const away = Boolean(notice);
    const isHeard = (task: TaskWithPeople) => !quiet.has(task.id) && (away || !far.has(task.id));
    const split = quiet.size > 0 || far.size > 0;
    const heard = split ? scoped.filter(isHeard) : scoped;
    const seen = split ? scoped.filter((task) => !isHeard(task)) : [];
    const said = directorScreen(heard, reasons, now, { noPush, doers: delegates, seen });
    return head ? headScreen(said) : said;
  }, [scoped, reasons, now, noPush, quiet, far, head, notice, delegates]);
  const found = useMemo(() => scoped.filter((task) => matchesQuery(task, query)), [scoped, query]);

  const piles = useMemo(() => {
    const byTab: Record<DirectorTab, TaskWithPeople[]> = { yours: [], working: [], closed: [] };
    for (const task of found) byTab[directorTabOf(task, reasons.get(task.id) ?? null)].push(task);
    return byTab;
  }, [found, reasons]);

  // the first look opens where the director's move is; after that the tab is theirs
  // — decided again by the first fresh read, while the reader has not picked a tab (D-127 copy)
  const [tab, setTab] = useFirstLook<DirectorTab>(piles.yours.length > 0 ? "yours" : "working", fresh);
  const current = tab;
  // «В отделах: …» was tapped: «У команды» is up, and its departments are brought into view
  const [reveal, setReveal] = useState(0);
  useEffect(() => {
    if (reveal === 0) return;
    const timer = setTimeout(() => document.querySelector('[data-testid="departments"]')?.scrollIntoView({ block: "start", behavior: "smooth" }), 120);
    return () => clearTimeout(timer);
  }, [reveal]);

  const sections: Section<TaskWithPeople>[] = useMemo(() => {
    if (current === "yours") {
      return yoursSections(piles.yours.map((task) => ({ task, reason: reasons.get(task.id) as DeskReason })));
    }
    if (current === "working") {
      // a head's «У отдела»: what the director gave his people himself stands apart, quiet, «От директора» —
      // the director runs it, the head only sees it (D-222, D-241)
      const fromDirector = head ? piles.working.filter((task) => quiet.has(task.id) && isDirectorTask(task)) : [];
      if (fromDirector.length === 0) return workingSections(piles.working, now, { reviewTitle: "На проверке", unacceptedFirst: true });
      const theirs = new Set(fromDirector.map((task) => task.id));
      return [
        ...workingSections(piles.working.filter((task) => !theirs.has(task.id)), now, { reviewTitle: "На проверке", unacceptedFirst: true }),
        { key: "from-director", title: FROM_DIRECTOR_TITLE, tone: "muted" as const, tasks: [...fromDirector].sort(compareTasks) },
      ];
    }
    return closedSections(piles.closed, now);
  }, [current, piles, reasons, now, head, quiet]);

  // the departments stand under «У команды» while nothing narrows the list to a person or a search
  const showDepartments = current === "working" && !personId && !query.trim() && (departments?.lines.length ?? 0) > 0;
  const departmentTasks = useMemo(
    () => (showDepartments && departments ? [...(departments.tasks ?? []), ...(departments.closed ?? [])] : []),
    [showDepartments, departments],
  );
  // one card open on the screen (D-83): an unfolded department's cards share the list's accordion
  const ids = useMemo(
    () => [...sections.flatMap((section) => section.tasks.map((task) => task.id)), ...departmentTasks.map((task) => departmentCardId(task.id))],
    [sections, departmentTasks],
  );
  const accordion = useAccordion(ids, {
    scope: `${current}|${personId ?? ""}|${query.trim()}`,
    autoOpen: current === "yours" && !query.trim(),
  });
  useRevealOpen(accordion.openId, accordion.userTouched);

  useEffect(() => {
    if (searchOpen) searchField.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  const byId = (id: string) => all.find((task) => task.id === id) ?? null;
  // the director may move any task he opens, an unfolded department's too (CONTRACT §0.2)
  const controlled = useMemo(() => (departmentTasks.length > 0 ? [...all, ...departmentTasks] : all), [all, departmentTasks]);
  const rowOf = (id: string) => rows.get(id) ?? boardById.get(id);
  const controls = useDirectorControls({
    base,
    companyId,
    tasks: controlled,
    questionOf: (id) => rowOf(id)?.question ?? null,
    requestOf: (id) => rowOf(id)?.time_request ?? null,
    suggestionOf: (id) => rowOf(id)?.suggestion ?? null,
    now,
    viewer: head ? viewer : null,
    onlyIds,
    // «Удалить» of a task passed down names who does its work — down the chain, from the board
    doerOf: (id) => doerBelow(board, id)?.assignee?.full_name,
    // a date picked on the copy under «Отделы» flies into that copy, where the finger was (D-241)
    cardOf: (id) => (accordion.openId === departmentCardId(id) ? departmentCardId(id) : id),
  });
  const { press, answer } = controls;

  const showNearest = (id: string) => {
    const task = byId(id);
    if (!task) return;
    const target = directorTabOf(task, reasons.get(id) ?? null);
    setQuery("");
    if (personId && task.assignee_id !== personId) setPersonId(null);
    setTab(target);
    accordion.focus(id);
  };

  // the move for what needs the director: a call when a push will not reach, else the task's card
  // (its first key is «Напомнить» — said there once, not twice on the screen)
  // (once that card is open under the screen, the button has said its piece)
  const focus = screen.attention && !screen.attention.ok && screen.focus && accordion.openId !== screen.focus ? byId(screen.focus) : null;
  const focusPhone = focus && screen.attention?.action === "call" ? phones.data?.[focus.assignee_id] : undefined;
  const statusAction = focus
    ? focusPhone
      ? { label: `Позвонить · ${shortName(focus.assignee?.full_name)}`, href: `tel:${focusPhone.replace(/[^+\d]/g, "")}` }
      : { label: "Открыть задачу", onClick: () => showNearest(focus.id) }
    : null;

  const person = personId ? people.find((p) => p.id === personId) : undefined;
  // the director's lane only: a vacant branch's refusal joins the list to be decided, but it is a
  // department's task, and «Очистить закрытые» leaves the departments' tasks alone (`purge_closed_tasks`)
  const closedLoaded = given.filter((task) => task.status === "done" || task.status === "revoked" || task.status === "declined").length;
  // the server's count: the list holds the latest pages only, the purge takes all of them
  const closedCount = Math.max(closedLoaded, closedPages?.total ?? 0);
  const moreClosed = closedPages !== undefined && closedCount > closedLoaded;

  const empty = (
    <EmptyState
      tab={current}
      query={query}
      nothingAtAll={all.length === 0}
      working={piles.working.length}
      attention={screen.attention}
      onWorking={() => setTab("working")}
      workingLabel={labels.working}
      head={head}
    />
  );

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead
        eyebrow={dateLineRu(now)}
        title={title}
        tone={screen.tone}
        actions={
          <>
            {/* a head gives a task by hand (D-227): to the person the list is narrowed to, or to anybody of the branch */}
            {onGive ? (
              <HeadButton
                label={person ? `Новая задача · ${person.name}` : "Новая задача"}
                icon="plus"
                testId="head-give"
                onClick={() => onGive(personId)}
              />
            ) : null}
            <HeadButton
              label={searchOpen ? "Закрыть поиск" : "Поиск по задачам"}
              icon={searchOpen ? "close" : "search"}
              pressed={searchOpen}
              onClick={() => {
                if (searchOpen) setQuery("");
                setSearchOpen((open) => !open);
              }}
            />
          </>
        }
      />

      {switcher}
      {notice ? (
        <p className="mt-2 px-1 text-[14px] leading-[19px] text-muted" data-testid="head-away-notice">
          {notice}
        </p>
      ) : null}

      <div className="mt-3">
        <StatusScreen screen={screen} now={now} title={person ? person.name : undefined} onNearest={showNearest} action={statusAction} />
      </div>

      <PeopleStrip people={people} value={personId} onChange={setPersonId} />

      {/* the repeating orders (D-148): one line while there are any, the list by a tap — the director's (D-222) */}
      {head ? null : <RecurrenceSection personId={personId} rules={rules} />}

      <Tabs
        className="mt-2"
        id="sent"
        value={current}
        onChange={(next) => setTab(next)}
        items={[
          { key: "yours", label: labels.yours, count: piles.yours.length, alert: screen.tone === "danger" ? "danger" : "warn" },
          { key: "working", label: labels.working, count: piles.working.length },
          // a person or a search narrows what is loaded; the plain tab counts what the server has
          { key: "closed", label: labels.closed, count: personId || query.trim() ? piles.closed.length : closedCount },
        ]}
      >
        {searchOpen ? (
          <div className="mt-2 flex items-center gap-2 field px-3">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden className="shrink-0 text-muted">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={searchField}
              type="search"
              value={query}
              onChange={(event) => {
                holdSearch(event.target.value);
                setQuery(event.target.value);
              }}
              placeholder="Название, описание или имя"
              aria-label="Поиск по задачам"
              className="min-h-[42px] min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
            />
            {query ? (
              <button type="button" aria-label="Очистить" onClick={() => setQuery("")} className="text-[20px] leading-none text-muted">
                ×
              </button>
            ) : null}
          </div>
        ) : null}
      </Tabs>

      <TabColumnBox columnKey={`${current}|${personId ?? ""}`}>
        <TaskColumn
          sections={sections}
          // an empty «У команды» of the director's own is said by the departments when there are some
          empty={showDepartments && all.length > 0 ? null : empty}
          renderCard={(task) => (
            <DirectorTaskCard
              task={task}
              row={rows.get(task.id)}
              reason={reasons.get(task.id) ?? null}
              meId={meId}
              open={accordion.openId === task.id}
              now={now}
              showPerson={!personId}
              reacted={Boolean(reactions.data?.[task.id])}
              // reactions are the director's (D-30): a head's «Отдел» has none
              canReact={!head && isReactable(task, meId, Boolean(reactions.data?.[task.id])) && showsReactionBar(task.status, Boolean(reactions.data?.[task.id]))}
              quiet={quiet.has(task.id) ? quietWord(task) : null}
              canRemove={!head}
              pointsEnabled={pointsEnabled}
              noPush={noPush}
              phone={phones.data?.[task.assignee_id] ?? null}
              onToggle={() => accordion.toggle(task.id)}
              onAction={press}
              onAnswer={answer}
              onMore={controls.more}
              delegate={delegates.get(task.id) ?? null}
              vacant={vacant.get(task.id) ?? null}
              onlyIds={head ? onlyIds : null}
            />
          )}
        />
        {showDepartments && departments ? (
          <DepartmentsBlock
            departments={departments}
            renderCard={(task, line) => {
              const row = boardById.get(task.id);
              // the director's own task to a person of the department stands here too (D-241): the same
              // card and keys as in his list above, a card of its own (one open at a time), «от вас»
              const cardId = departmentCardId(task.id);
              return (
                <DirectorTaskCard
                  task={task}
                  row={row}
                  // the row above names the head: the head's own order says only who has it
                  groupHead={line.head || null}
                  reason={reasonFor(task, row?.question, now, Boolean(row?.time_request))}
                  meId={meId}
                  open={accordion.openId === cardId}
                  now={now}
                  noPush={noPush}
                  phone={phones.data?.[task.assignee_id] ?? null}
                  onToggle={() => accordion.toggle(cardId)}
                  onAction={press}
                  onAnswer={answer}
                  onMore={controls.more}
                  delegate={delegates.get(task.id) ?? null}
                  cardId={cardId}
                  tail={isDirectorTask(task) ? FROM_YOU : null}
                />
              );
            }}
          />
        ) : null}
        {/* the one thing of the departments «Ждут вас» says: work late there past the company's threshold (D-224) */}
        {current === "yours" && departments?.stale && !personId && !query.trim() ? (
          <button
            type="button"
            onClick={() => {
              setTab("working");
              setReveal((count) => count + 1);
            }}
            className="mt-4 flex min-h-[44px] w-full items-center gap-2 rounded-[14px] px-3 text-left text-[14px] leading-[19px] text-muted transition-colors duration-[120ms] active:bg-surface"
            data-testid="departments-stale"
          >
            <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
            <span className="min-w-0 flex-1">{departments.stale}</span>
            <Icon name="open" size={13} />
          </button>
        ) : null}
      </TabColumnBox>

      {current === "closed" && moreClosed ? (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" size="sm" loading={closedPages.loading} onClick={closedPages.onMore}>
            Показать ещё · {closedCount - closedLoaded}
          </Button>
        </div>
      ) : null}

      {/* cleanup of history: wrong and test orders go for good, company-wide — so not under a person */}
      {current === "closed" && !personId && closedCount > 0 && onPurge ? (
        <div className="mt-5 flex justify-center">
          <Button variant="ghost" size="sm" className="!text-danger/80" onClick={() => setPurgeAsk(true)}>
            Очистить закрытые ({closedCount})
          </Button>
        </div>
      ) : null}

      {controls.sheets}

      <Sheet open={purgeAsk} onClose={() => setPurgeAsk(false)} title="Очистить закрытые">
        <p className="text-[16px] leading-[22px] text-muted">
          {purgeWords(closedCount, (departments?.lines.length ?? 0) > 0)}
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" block loading={purgePending} onClick={() => onPurge?.(() => setPurgeAsk(false))}>
            Удалить
          </Button>
          <Button variant="secondary" block onClick={() => setPurgeAsk(false)}>
            Не сейчас
          </Button>
        </div>
      </Sheet>
    </main>
  );
}

function EmptyState({
  tab,
  query,
  nothingAtAll,
  working,
  attention,
  onWorking,
  workingLabel,
  head,
}: {
  /** «У команды», or «У отдела» on a head's «Отдел» */
  workingLabel: string;
  /** a head reads the screen: his tasks are given by the form, not by voice (D-227) */
  head: boolean;
  tab: DirectorTab;
  query: string;
  nothingAtAll: boolean;
  working: number;
  /** the one verdict: no green «всё хорошо» while something needs the director (D-194) */
  attention?: AttentionVerdict;
  onWorking: () => void;
}) {
  if (nothingAtAll) {
    return (
      <div className="flex flex-col items-center rounded-[20px] border border-border/70 px-6 py-10 text-center">
        <Mascot state="calm" size={64} />
        {/* a head gives tasks by hand, never by voice (D-227): the way is the form behind «+» */}
        <p className="mt-4 font-display text-[17px] font-semibold">{head ? "В отделе пока нет задач" : "Пока ничего не отправлено"}</p>
        <p className="mt-1 text-[14px] leading-[19px] text-muted">
          {head ? "Новая задача — «+» вверху: кому, что сделать и к какому сроку" : "Задача — голосом: потяните маскота на Пульсе вниз и скажите, что сделать"}
        </p>
      </div>
    );
  }
  if (query.trim()) {
    return (
      <p className="rounded-[20px] border border-border/70 px-6 py-8 text-center text-[15px] text-muted">
        Ничего не нашёл по «{query.trim()}»
      </p>
    );
  }
  if (tab === "yours") {
    const calm = attention?.ok !== false;
    return (
      <div className="flex flex-col items-center rounded-[20px] border border-border/70 px-6 py-9 text-center">
        <span className={`flex h-12 w-12 items-center justify-center rounded-full ${calm ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"}`}>
          <Icon name={calm ? "check" : "clock"} size={24} />
        </span>
        {/* «решений не ждут» only while nothing needs the director (D-194) */}
        <p className="mt-3 font-display text-[17px] font-semibold">{calm ? "Решений от вас не ждут" : "Требует внимания"}</p>
        <p className="mt-1 text-[14px] leading-[19px] text-muted">
          {calm ? "Сданная работа, вопросы, просьбы о сроке, отказы и просрочки появятся здесь" : attention?.words}
        </p>
        {working > 0 ? (
          <Button variant="secondary" size="sm" className="mt-4" onClick={onWorking}>
            {workingLabel} · {working}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <p className="rounded-[20px] border border-border/70 px-6 py-8 text-center text-[15px] text-muted">
      {tab === "working" ? `${workingLabel} нет открытых задач` : "Закрытых пока нет"}
    </p>
  );
}
