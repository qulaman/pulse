"use client";

import Link from "next/link";
import { memo, useState, type CSSProperties } from "react";

import { ActionButton, HomeIcon, Kicker, LineRow, Receipt, Ring, RollNumber, ToneCard } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import { burningNote, burningWords, reachNote, reachWords, type BurningFigure, type RatingFigure, type ReachFigure, type ReportsFigure } from "@/lib/home/team/signals";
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
  return rest > 0 ? `${shown.join(", ")} и ещё\u00A0${rest}` : shown.join(", ");
}

/** What the reports of today are, for the signals' row. */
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
 * What the department signals besides its numbers (D-264), one card of rows instead of a card each —
 * the screen stays short, the eye reads down one column:
 *
 *   «Не приняты давно» — the orders he runs that nobody has taken for long, one row a person, with
 *     «Напомнить» in one tap: the «Напомнить» of a card in «Отдел» (`useDirectorControls`), a push with
 *     the server's own limit; the key gives way to «Напомнил» at once;
 *   «Срок сегодня M · завтра ещё N» — the nearer day leads; a tap opens the list «Ближайшие сроки»;
 *   «Отчёты за день» — a small ring that closes as they come in (D-238) and «Напомнить» to everybody
 *     who still owes one and was not reminded today (`useRemindDailyReport`: one push a person a day);
 *     who is left out of the key's number, and why, is said under the names — the row's numbers close;
 *   the pushes — somebody they do not reach is a row, by name (S2 of D-245); «доходят всем» is a line.
 *
 * The card is amber only while something on it asks for him.
 */
export const TeamSignals = memo(function TeamSignals({
  untaken,
  onNudge,
  noPush,
  burning,
  reports,
  reportsHref,
  reach,
  now,
}: {
  /** `nudgeTargets`: the stale untaken orders he runs */
  untaken: readonly BoardTask[];
  onNudge: (task: BoardTask) => void;
  noPush?: ReadonlySet<string>;
  burning: BurningFigure<BoardTask> | null;
  reports: ReportsSignal | null;
  /** «Отчёты отдела» */
  reportsHref: string;
  reach: ReachFigure | null;
  now: Date;
}) {
  const [nudged, setNudged] = useState<ReadonlySet<string>>(() => new Set());
  const [told, setTold] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const asks = untaken.length > 0 || Boolean(reach && !reach.ok);
  const figure = reports?.figure ?? null;
  const reportsSaid = figure
    ? figure.off
      ? "выходной — не ждём"
      : figure.done
        ? `сдали все ${figure.due}`
        : `сдали ${figure.submitted} из ${figure.due}`
    : "";
  // whom the reports are waited from: a line of its own under the row, at the card's whole width — beside
  // «Напомнить» the names would be cut
  const reportsAwaited = figure && !figure.off && !figure.done && reports && reports.waiting.length > 0 ? `ждём: ${namesOf(reports.waiting.map((row) => ({ name: row.full_name })))}` : "";

  // why the key asks fewer people than the row waits for
  const reportsGap = figure && !figure.off && !figure.done && reports ? reports.gap : "";

  return (
    <ToneCard tone={asks ? "warn" : "muted"} weight="quiet" className="flex flex-col p-1.5" testId="head-signals">
      {untaken.length > 0 ? (
        <div data-testid="head-nudge">
          {/* the verdict's own words, said once over the rows */}
          <Kicker tone="warn" className="nums px-2.5 pb-0.5 pt-2.5">
            Не приняты давно · {untaken.length}
          </Kicker>
          {untaken.map((task) => {
            const blind = Boolean(noPush?.has(task.assignee_id));
            const done = nudged.has(task.id);
            return (
              <LineRow
                key={task.id}
                testId="head-nudge-row"
                wrap
                icon={blind ? "bellOff" : "inbox"}
                tone="warn"
                title={task.title}
                // since when it waits — when the order went out (a held one — at its send), as the list of «Не приняты» says it;
                // beside the key the line wraps, and «выдана сегодня 00:02» goes to the next line whole
                sub={`${shortName(task.assignee?.full_name) || "Сотрудник"} · ${blind ? "без уведомлений" : `выдана ${humanAqtobe(new Date(sentAtOf(task)), now)}`.replace(/ /g, "\u00A0")}`}
                href={`/tasks/${task.id}`}
                arrow={false}
                aside={
                  done || task.nudged_at ? (
                    <Receipt tone="muted" className="nums shrink-0" testId="head-nudged">
                      {done ? "Напомнил" : `напомнили ${humanAqtobe(new Date(task.nudged_at as string), now)}`}
                    </Receipt>
                  ) : blind ? (
                    // a push would not arrive: the task's own screen offers the call (`firstMoveOf`)
                    <Link href={`/tasks/${task.id}`} prefetch={false} className={`${kit.press} relative flex min-h-[48px] shrink-0 items-center rounded-[16px] bg-surface-2 px-3.5 text-[15px] font-semibold leading-5 text-text`} data-testid="head-nudge-open">
                      Открыть
                      <HapticSwitch />
                    </Link>
                  ) : (
                    <ActionButton
                      size="md"
                      variant="secondary"
                      block={false}
                      className="shrink-0 !px-3.5"
                      testId="head-nudge-press"
                      onClick={() => {
                        onNudge(task);
                        setNudged((was) => new Set([...was, task.id]));
                      }}
                    >
                      Напомнить
                    </ActionButton>
                  )
                }
              />
            );
          })}
        </div>
      ) : null}

      {burning ? (
        <LineRow
          testId="head-tile-burning"
          attrs={{ "data-value": burning.count }}
          icon="flame"
          tone="warn"
          title={burningWords(burning)}
          sub={burningNote(burning)}
          onPress={() => setListOpen(true)}
          arrow
          tail={
            <span className="shrink-0 text-[26px] font-bold leading-7 tracking-[-0.03em] text-text">
              <RollNumber value={burning.count} />
            </span>
          }
        />
      ) : null}

      {figure && reports ? (
        <LineRow
          testId="head-reports"
          wrap
          lead={<Ring share={figure.off ? 0 : figure.share} tone={figure.submitted > 0 && !figure.off ? "ok" : "muted"} size={36} stroke={5} label={figure.off ? "Выходной" : `Сдали ${figure.submitted} из ${figure.due}`} />}
          title="Отчёты за день"
          sub={reportsSaid}
          href={reportsHref}
          linkTestId="head-reports-link"
          arrow={!told && reports.askable === 0}
          aside={
            told ? (
              <Receipt tone="muted" className="shrink-0" testId="head-reports-told">
                Напомнил
              </Receipt>
            ) : reports.askable > 0 ? (
              <ActionButton
                size="md"
                variant="secondary"
                block={false}
                className="nums shrink-0 !px-3.5"
                disabled={reports.pending}
                testId="head-reports-remind"
                onClick={() => {
                  reports.onRemind();
                  setTold(true);
                }}
              >
                {reports.askable > 1 ? `Напомнить · ${reports.askable}` : "Напомнить"}
              </ActionButton>
            ) : null
          }
        />
      ) : (
        <LineRow icon="report" look="still" title="Отчёты отдела" href={reportsHref} linkTestId="head-reports-link" />
      )}
      {reportsAwaited || reportsGap ? (
        <p className="nums -mt-3 pb-2 pl-[58px] pr-2.5 text-[13px] leading-[18px] text-muted">
          {reportsAwaited ? (
            <span className="line-clamp-2" data-testid="head-reports-awaited">
              {reportsAwaited}
            </span>
          ) : null}
          {reportsGap ? (
            <span className="block" data-testid="head-reports-gap">
              {reportsGap}
            </span>
          ) : null}
        </p>
      ) : null}

      {reach && !reach.ok ? (
        <LineRow testId="head-reach" wrap icon="bellOff" tone="warn" title={`${reachWords(reach)}: ${namesOf(reach.missing)}`} sub={reachNote(reach)} />
      ) : reach ? (
        <p className="flex min-h-[40px] items-center gap-3 px-2.5 text-[13px] leading-[18px] text-muted" data-testid="head-reach" data-ok="">
          <span className="flex w-9 justify-center text-ok">
            <HomeIcon name="checks" size={18} />
          </span>
          Уведомления доходят всем
        </p>
      ) : null}

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Ближайшие сроки">
        {burning ? <BurningList burning={burning} now={now} /> : null}
      </Sheet>
    </ToneCard>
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

/** The podium's steps by place: the leader the tallest. */
const STEP = [52, 38, 28];

/**
 * «Неделя отдела» (D-264, S1 of D-245) — only when the company plays for points: the three leaders
 * of the last seven days as a podium whose steps rise in turn, the head's own place under it. Gold
 * is the colour of a reward, nothing else here wears it.
 */
export const RatingCard = memo(function RatingCard({ figure, href }: { figure: RatingFigure; href: string }) {
  // the podium's order: second, first, third — the leader in the middle
  const order = figure.top.length === 3 ? [figure.top[1], figure.top[0], figure.top[2]] : figure.top;
  return (
    <Link href={href} prefetch={false} className={`${kit.press} relative block`} data-testid="head-rating">
      <ToneCard tone="gold" weight="quiet" className="p-4">
        <div className="flex items-center gap-2">
          <span className="text-gold">
            <HomeIcon name="trophy" size={18} />
          </span>
          <Kicker>Неделя отдела</Kicker>
          <span className="nums ml-auto text-[13px] leading-[18px] text-muted">{figure.total > 0 ? counted(figure.total, POINTS_FORMS) : ""}</span>
        </div>
        {figure.top.length === 0 ? (
          <p className="mt-2 text-[15px] leading-5 text-muted">Очков за неделю пока нет</p>
        ) : (
          <div className="mt-3 flex items-end justify-center gap-2">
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
  );
});
