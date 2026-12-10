"use client";

import Link from "next/link";
import { memo, useState, type CSSProperties } from "react";

import { ActionButton, Badge, Fold, HomeIcon, Kicker, LineRow, Receipt, Ring, RollNumber, ToneCard } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import { awaitedHint, weekHint } from "@/lib/home/team/folds";
import { burningNote, burningWords, type BurningFigure, type RatingFigure, type ReportsFigure } from "@/lib/home/team/signals";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { sentAtOf } from "@/lib/tasks/attention";
import { counted, POINTS_FORMS } from "@/lib/text/plural";

import styles from "./head.module.css";

/** How many names a line holds before «и ещё N». */
const NAMES = 3;

function namesOf(people: readonly { name: string }[]): string {
  const shown = people.slice(0, NAMES).map((person) => shortName(person.name));
  const rest = people.length - shown.length;
  // the number never parts from «ещё» at the line's end
  return rest > 0 ? `${shown.join(", ")} и ещё ${rest}` : shown.join(", ");
}

/**
 * The words over the rows, as the verdict says them (`teamVerdict`): an order to somebody a push would
 * not reach is listed at once, not after long — «давно» is said only when every row has waited.
 */
function nudgeKicker(untaken: readonly BoardTask[], noPush: ReadonlySet<string> | undefined): string {
  const blind = untaken.filter((task) => noPush?.has(task.assignee_id)).length;
  if (blind === 0) return "Не приняты давно";
  return blind === untaken.length ? "Не приняты · без уведомлений" : "Не приняты";
}

/**
 * «Не приняты давно» (D-264) — the orders he runs that nobody has taken for long, one row a person,
 * with «Напомнить» in one tap: the «Напомнить» of a card in «Отдел» (`useDirectorControls`), a push
 * with the server's own limit; the key gives way to «Напомнил» at once. It waits for his tap, so it
 * is a card of its own and is never folded. A row is two lines on the narrowest phone: the title has
 * the card's whole width, who and since when stand under it beside the key. Somebody a push would
 * not reach gets «Открыть» instead — the task's own screen offers the call.
 */
export const TeamNudges = memo(function TeamNudges({
  untaken,
  onNudge,
  noPush,
  now,
}: {
  /** `nudgeTargets`: the stale untaken orders he runs */
  untaken: readonly BoardTask[];
  onNudge: (task: BoardTask) => void;
  noPush?: ReadonlySet<string>;
  now: Date;
}) {
  const [nudged, setNudged] = useState<ReadonlySet<string>>(() => new Set());
  if (untaken.length === 0) return null;
  return (
    <ToneCard tone="warn" weight="quiet" className="flex flex-col p-1.5" testId="head-signals">
      <div data-testid="head-nudge">
        {/* the verdict's own words, said once over the rows */}
        <Kicker tone="warn" className="nums px-2.5 pb-0.5 pt-2.5">
          {nudgeKicker(untaken, noPush)} · {untaken.length}
        </Kicker>
        {untaken.map((task) => {
          const blind = Boolean(noPush?.has(task.assignee_id));
          const done = nudged.has(task.id);
          return (
            // the row is the task's own surface for the way to its screen (`TaskCardsOpen`)
            <div key={task.id} className="grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] gap-x-3 rounded-[16px] px-2.5 py-1" data-testid="head-nudge-row" data-open-card>
              {/* one tap target under both lines; the key stands beside the second */}
              <Link href={`/tasks/${task.id}`} prefetch={false} className={`${kit.press} relative col-span-2 col-start-1 row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid text-left`}>
                <span className="col-span-2 line-clamp-2 pt-1.5 text-[15px] font-semibold leading-5 text-text" data-open-title>
                  {task.title}
                </span>
                {/* since when it waits — when the order went out (a held one — at its send), as the list of «Не приняты» says it */}
                {/* two lines of their own — who, then since when: in one line the dot between them would hang at the end of the first beside the key */}
                <span className="nums flex min-h-[44px] min-w-0 flex-col justify-center text-[13px] leading-[18px] text-muted" data-testid="head-nudge-sub">
                  <span className="truncate font-medium text-text/80">{shortName(task.assignee?.full_name) || "Сотрудник"}</span>
                  <span className="truncate">{blind ? "без уведомлений" : `выдана ${humanAqtobe(new Date(sentAtOf(task)), now)}`}</span>
                </span>
                <HapticSwitch />
              </Link>
              <div className="relative z-[2] col-start-2 row-start-2 flex items-center">
                {done || task.nudged_at ? (
                  <Receipt tone="muted" className="nums shrink-0" testId="head-nudged">
                    {done ? "Напомнил" : `напомнили ${humanAqtobe(new Date(task.nudged_at as string), now)}`}
                  </Receipt>
                ) : blind ? (
                  // a push would not arrive: the task's own screen offers the call (`firstMoveOf`)
                  <Link href={`/tasks/${task.id}`} prefetch={false} className={`${kit.press} relative flex min-h-[44px] shrink-0 items-center rounded-[14px] bg-surface-2 px-3.5 text-[15px] font-semibold leading-5 text-text`} data-testid="head-nudge-open">
                    Открыть
                    <HapticSwitch />
                  </Link>
                ) : (
                  <ActionButton
                    size="md"
                    look="plain"
                    block={false}
                    className="!h-11 shrink-0 !rounded-[14px] !px-3 !text-[14px]"
                    testId="head-nudge-press"
                    onClick={() => {
                      onNudge(task);
                      setNudged((was) => new Set([...was, task.id]));
                    }}
                  >
                    Напомнить
                  </ActionButton>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ToneCard>
  );
});

/**
 * «Срок сегодня M» with «завтра ещё N» under it (D-264) — a row with its number, as the folded parts
 * are, but it opens the list «Ближайшие сроки» instead of unfolding, so its sign is «›», not «⌄»: the
 * nearer day leads. A deadline that falls today asks for an eye now, so the row always stands on the
 * screen.
 */
export const TeamBurning = memo(function TeamBurning({ burning, now }: { burning: BurningFigure<BoardTask>; now: Date }) {
  const [listOpen, setListOpen] = useState(false);
  const note = burningNote(burning);
  return (
    <div data-testid="head-tile-burning" data-value={burning.count}>
      {/* the large row of a folded part (the kit's `.fold`), leading to a sheet */}
      <button type="button" onClick={() => setListOpen(true)} className={`${kit.tone} ${kit.fold}`} data-tone="warn" data-count={burning.count} data-testid="head-burning">
        <span className="col-start-1 row-span-2 row-start-1 flex self-center">
          <Badge icon="flame" tone="warn" size={36} look="hollow" />
        </span>
        <span className="col-start-2 row-start-1 block min-w-0 truncate font-display text-[16px] font-semibold leading-[21px] text-text">{burningWords(burning)}</span>
        {/* the rolling number's own box is taller than the title's line: it is held to the line, so the row stays 60 px */}
        <span className="nums col-start-3 row-start-1 flex h-[21px] items-center self-end font-display text-[26px] font-bold leading-[21px] tracking-[-0.02em] text-text" data-testid="head-burning-count">
          <RollNumber value={burning.count} />
        </span>
        {note ? (
          <span className="nums col-span-2 col-start-2 row-start-2 block min-w-0 truncate text-[13px] leading-[18px] text-muted" data-testid="head-burning-hint">
            {note}
          </span>
        ) : null}
        <span aria-hidden className={`col-start-4 row-start-1 flex self-center text-muted ${note ? "row-span-2" : ""}`}>
          <HomeIcon name="arrow" size={18} />
        </span>
        <HapticSwitch />
      </button>
      <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Ближайшие сроки">
        <BurningList burning={burning} now={now} />
      </Sheet>
    </div>
  );
});

/** The list behind «Срок сегодня» — «Ближайшие сроки»: today's deadlines still ahead, then tomorrow's — a tap opens the task. */
function BurningList({ burning, now }: { burning: BurningFigure<BoardTask>; now: Date }) {
  const group = (title: string, tasks: readonly BoardTask[], tone: "warn" | "muted") =>
    tasks.length > 0 ? (
      <div className="flex flex-col gap-2">
        <Kicker className="nums px-1">
          {title} · {tasks.length}
        </Kicker>
        {tasks.map((task) => (
          <LineRow
            key={task.id}
            plate
            wrap
            linkTestId="head-burning-row"
            icon={tone === "warn" ? "flame" : "clock"}
            tone={tone}
            title={task.title}
            sub={`${shortName(task.assignee?.full_name) || "без исполнителя"} · ${task.deadline ? humanAqtobe(new Date(task.deadline), now) : ""}${task.status === "sent" ? " · не принята" : ""}`}
            href={`/tasks/${task.id}`}
          />
        ))}
      </div>
    ) : null;
  return (
    <div className="flex flex-col gap-4 pb-2" data-testid="head-burning-list">
      {group("Сегодня", burning.today, "warn")}
      {group("Завтра", burning.tomorrow, burning.today.length > 0 ? "muted" : "warn")}
    </div>
  );
}

/** What the reports of today are, for their row. */
export type ReportsSignal = {
  figure: ReportsFigure;
  /** who still owes today's report */
  waiting: readonly { full_name: string }[];
  /** how many of them «Напомнить» would ask now */
  askable: number;
  /** who owes a report and is not asked by the key, by the reason: «уже напомнили: 2 · не сдали: 3» */
  gap: string;
  onRemind: () => void;
  pending: boolean;
};

/**
 * «Отчёты за день» (D-264, D-238) — folded into a row: a small ring that closes as the reports come
 * in, «3 из 7» and whom they are waited from. Opened in place: the names, «Напомнить» to everybody
 * who still owes one and was not reminded today (`useRemindDailyReport`: one push a person a day) —
 * who is left out of the key's number, and why, is said beside it, so the numbers close — and the way
 * to «Отчёты отдела». With no read of the day the row is that way alone.
 */
export const TeamReports = memo(function TeamReports({ reports, href, i = 0 }: { reports: ReportsSignal | null; /** «Отчёты отдела» */ href: string; i?: number }) {
  const [told, setTold] = useState(false);
  // the last report of today has just come in: the small ring closes with the kit's celebration, once
  // (`Ring party`) — seen, not felt: it came from the other side (`kit/feel`). A day found closed, and
  // the first read of the day, are the baseline.
  const allIn = reports ? !reports.figure.off && reports.figure.done : null;
  const [seenIn, setSeenIn] = useState(allIn);
  const [closing, setClosing] = useState(0);
  if (seenIn !== allIn) {
    if (seenIn === false && allIn === true) setClosing((key) => key + 1);
    setSeenIn(allIn);
  }
  if (!reports) {
    return (
      <div className="rounded-[22px] bg-surface px-0.5 py-0.5 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--border)_80%,transparent)]" data-testid="head-reports">
        <LineRow icon="report" look="still" title="Отчёты отдела" href={href} linkTestId="head-reports-link" />
      </div>
    );
  }
  const { figure } = reports;
  const open = !figure.off && !figure.done;
  const said = figure.off ? "выходной — не ждём" : figure.done ? `сдали все ${figure.due}` : `сдали ${figure.submitted} из ${figure.due}`;
  // whom the reports are waited from
  const awaited = open && reports.waiting.length > 0 ? `ждём: ${namesOf(reports.waiting.map((row) => ({ name: row.full_name })))}` : "";
  // why the key asks fewer people than the row waits for
  const gap = open ? reports.gap : "";
  const count = `${figure.submitted} из ${figure.due}`;
  // the row's one line under its number: the first of those awaited and how many more; who is not at
  // work owes no report — said beside them, so «3 из 6» in a department of seven closes
  const hint = figure.off ? said : figure.done ? ["сдали все", awaitedHint([], figure.away)].filter(Boolean).join(" · ") : awaitedHint(reports.waiting, figure.away);
  return (
    <Fold
      id="head:reports"
      i={i}
      lead={<Ring share={figure.off ? 0 : figure.share} tone={figure.submitted > 0 && !figure.off ? "ok" : "muted"} size={36} stroke={5} label={figure.off ? "Выходной" : `Сдали ${figure.submitted} из ${figure.due}`} party={closing} />}
      title="Отчёты за день"
      count={figure.off ? undefined : count}
      hint={hint}
      testId="head-reports-fold"
      bodyTestId="head-reports"
    >
      <ToneCard tone="muted" weight="quiet" className="flex flex-col gap-2 px-4 pb-1.5 pt-3.5">
        {/* how many handed in is the row's own number right above: the body starts with the names */}
        <p className="nums text-[15px] leading-5 text-text">
          <span className="block" data-testid={awaited ? "head-reports-awaited" : "head-reports-said"}>
            {awaited || said}
          </span>
          {gap ? (
            <span className="mt-0.5 block text-[13px] leading-[18px] text-muted" data-testid="head-reports-gap">
              {gap}
            </span>
          ) : null}
        </p>
        {told ? (
          <Receipt tone="muted" className="min-h-[48px]" testId="head-reports-told">
            Напомнил
          </Receipt>
        ) : reports.askable > 0 ? (
          <ActionButton
            size="md"
            look="plain"
            className="nums"
            disabled={reports.pending}
            testId="head-reports-remind"
            onClick={() => {
              reports.onRemind();
              setTold(true);
            }}
          >
            {reports.askable > 1 ? `Напомнить · ${reports.askable}` : "Напомнить"}
          </ActionButton>
        ) : null}
        <Link href={href} prefetch={false} className={`${kit.press} relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="head-reports-link">
          Отчёты отдела
          <HomeIcon name="arrow" size={16} />
          <HapticSwitch />
        </Link>
      </ToneCard>
    </Fold>
  );
});

/** The podium's steps by place: the leader the tallest. */
const STEP = [52, 38, 28];

/**
 * «Неделя отдела» (D-264, S1 of D-245) — only when the company plays for points; good to know, never
 * urgent, so it is a folded row: the week's points and who leads, in one line — the number beside its
 * word. Opened in place — the three leaders
 * of the last seven days as a podium whose steps rise in turn, the head's own place under it; a tap
 * on the podium leads to the rating. Gold is the colour of a reward, nothing else here wears it.
 */
export const TeamWeek = memo(function TeamWeek({ figure, href, i = 0 }: { figure: RatingFigure; href: string; i?: number }) {
  // the podium's order: second, first, third — the leader in the middle
  const order = figure.top.length === 3 ? [figure.top[1], figure.top[0], figure.top[2]] : figure.top;
  return (
    <Fold id="head:week" i={i} icon="trophy" tone="gold" title="Неделя отдела" hint={weekHint(figure)} testId="head-week-fold">
      <Link href={href} prefetch={false} className={`${kit.press} relative block`} data-testid="head-rating">
        <ToneCard tone="gold" weight="quiet" className="p-4">
          {figure.top.length === 0 ? (
            <p className="text-[15px] leading-5 text-muted">Очков за неделю пока нет</p>
          ) : (
            <div className="flex items-end justify-center gap-2">
              {order.map((row) => {
                const place = figure.top.indexOf(row);
                return (
                  <div key={row.id} className="flex min-w-0 flex-1 flex-col items-center">
                    <span className={`block max-w-full truncate text-[13px] leading-[18px] ${row.me ? "font-semibold text-gold" : "text-text"}`}>{row.me ? "вы" : shortName(row.name)}</span>
                    <span className="nums text-[17px] font-bold leading-[22px] tracking-[-0.02em] text-text">{row.points}</span>
                    <span className={`${styles.podium} mt-1 flex w-full items-start justify-center`} data-me={row.me ? "" : undefined} style={{ height: STEP[place] ?? 28, "--p": place } as CSSProperties}>
                      <span className="nums mt-1 font-display text-[15px] font-extrabold leading-5">{place + 1}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {figure.mine && figure.mine.place > figure.top.length ? (
            <p className="nums mt-3 text-center text-[13px] leading-[18px] text-muted">
              вы — {figure.mine.place}-е место · {counted(figure.mine.points, POINTS_FORMS)}
            </p>
          ) : null}
        </ToneCard>
        <HapticSwitch />
      </Link>
    </Fold>
  );
});
