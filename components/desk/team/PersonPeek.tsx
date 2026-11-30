"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { SectionLabel } from "@/components/desk/ui/SectionLabel";
import { TONE_VAR, type Tone } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { humanAqtobe } from "@/lib/ai/time";
import { todayYmd } from "@/lib/datetime/calendar";
import { timeOf } from "@/lib/daily-report/format";
import type { TeamDayRow } from "@/lib/daily-report/types";
import { formatNum } from "@/lib/desk/format";
import { usePhones } from "@/lib/people/card-queries";
import { inHand, type Load, type WorkRow } from "@/lib/people/loads";
import { hasDepartment } from "@/lib/people/org";
import { phoneHref } from "@/lib/people/phone";
import { AVAILABILITY_LABEL, ROLE_LABEL, type Person } from "@/lib/people/queries";
import type { Health } from "@/lib/push/health";
import { personFeedHref } from "@/lib/desk/reports-address";
import { isOverdue } from "@/lib/tasks/status-text";

import type { HeroFact } from "./Hero";
import { PeriodPeek } from "./PeriodBlock";
import { AVAILABILITY_TONE, Face, StateWord, roleLine } from "./shared";

/**
 * The director's three numbers of a person (R17, A-7, E-2): «в работе» — all the work at hand,
 * leading to «Задачи → Все»; «просрочено» and «на проверке» — his own tasks only, leading to «Ждут
 * вас», where they stand. `load` is read through `alarmLoad`.
 */
export function personFacts(personId: string, load: Load | undefined): HeroFact[] {
  const tasksOf = `/desk/tasks?who=${personId}`;
  return [
    // in hand: all the work less all that is handed in, whoever accepts it
    { key: "work", value: inHand(load), label: "в работе", href: `${tasksOf}&whose=all&tab=working`, title: "Открыть в «Задачах»" },
    { key: "overdue", value: load?.overdue ?? 0, label: "просрочено", tone: "danger", href: `${tasksOf}&tab=yours`, title: "Открыть в «Задачах»" },
    { key: "review", value: load?.review ?? 0, label: "на проверке", tone: "warn", href: `${tasksOf}&tab=yours`, title: "Открыть в «Задачах»" },
  ];
}

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[34px] items-baseline gap-3 py-[6px]">
      <dt className="w-[116px] shrink-0 text-[13px] leading-5 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-[14px] leading-5">{children}</dd>
    </div>
  );
}

/**
 * A person's open work for a card (R17): all of it, whoever gave it; `href` — the list in «Задачи»
 * that holds it all; `noteOf` — whose a department's task is («Продажи · от Марата»); `owns` — the
 * viewer's own tasks: only theirs say a late deadline in red.
 */
export type OpenList = {
  tasks: WorkRow[];
  href: string;
  noteOf: (task: WorkRow) => string | null;
  owns: (task: WorkRow) => boolean;
};

/** The person's open work, the most urgent first: the stage ring, the title, whose it is, the deadline (red when late and the viewer's). */
export function OpenTasks({ list, now }: { list: OpenList; now: Date }) {
  const { tasks } = list;
  const shown = tasks.slice(0, 8);
  return (
    <section className="flex flex-col gap-1" data-testid="person-peek-tasks">
      <SectionLabel
        count={tasks.length}
        action={
          tasks.length > 0 ? (
            <Link href={list.href} className="text-[12px] font-medium leading-4 text-muted transition-colors hover:text-text">
              Все в «Задачах» →
            </Link>
          ) : null
        }
      >
        Открытые задачи
      </SectionLabel>
      {shown.length === 0 ? (
        <p className="text-[13px] leading-5 text-muted">Открытых задач нет</p>
      ) : (
        <ul className="desk-list">
          {shown.map((task) => {
            const late = list.owns(task) && isOverdue(task, now);
            const note = list.noteOf(task);
            return (
              <li key={task.id}>
                <Link
                  href={`/desk/tasks?id=${task.id}`}
                  className="flex min-h-[34px] items-center gap-2.5 py-1 hover:bg-surface-2/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40"
                  title={note ? `${task.title} · ${note}` : task.title}
                  data-testid="person-open-task"
                >
                  <StatusGlyph status={task.status} overdue={late} size={16} />
                  <span className="min-w-0 flex-1 truncate text-[14px] leading-5">
                    {task.title}
                    {note ? <span className="text-[13px] text-muted"> · {note}</span> : null}
                  </span>
                  {task.deadline ? (
                    <When overdue={late} className="shrink-0 text-[13px] leading-5 text-muted">
                      {humanAqtobe(new Date(task.deadline), now).replace(/^сегодня /, "")}
                    </When>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.length > shown.length ? <p className="text-[12px] leading-4 text-muted">и ещё {tasks.length - shown.length}</p> : null}
    </section>
  );
}

/** Today's report in a word, leading to «Отчёты». */
function reportWord(row: TeamDayRow): { text: string; tone?: Tone } | null {
  if (row.state === "off") return null;
  if (row.state === "submitted") return { text: `сдан в ${timeOf(row.report?.submitted_at)}`, tone: "ok" };
  if (row.state === "missed") return { text: "не сдан", tone: "danger" };
  if (row.state === "pending") return { text: "ещё не сдан" };
  return { text: row.availability === "sick" ? "на больничном" : "в отпуске" };
}

/**
 * A person at a glance in the right-hand panel (D-154 wave 3, D-158): a click on a row of
 * «Команда» peeks here, the table stays in sight — who they are, how loaded, what they are on,
 * today's report, whether their phone hears; the person's moves, as on every desk card. The card's
 * page is one Enter away. The secretary sees the roster only (D-104): no tasks, no points, no report.
 */
export function PersonPeek({
  person,
  boss,
  department,
  loose = false,
  director,
  load,
  tasks,
  report,
  balance,
  push,
  now,
  moves,
}: {
  person: Person;
  /** Whom the person answers to (D-221, `bossOf`): null — the director. */
  boss: Person | null;
  /** «Продажи › Опт», or «ведёт «Продажи»» for a head; null — no department. */
  department: string | null;
  /** A manager who heads no department (`looseManager`, A-4): the role holds nothing, said beside it. */
  loose?: boolean;
  director: boolean;
  /** The load as the viewer's alarm reads it (`alarmLoad`, R17). */
  load: Load | undefined;
  /** The person's open work (the director's look); null — not shown. */
  tasks: OpenList | null;
  report: TeamDayRow | undefined;
  /** Points when the game is on and the person plays; null — no figure. */
  balance: number | null;
  push: Health | undefined;
  now: Date;
  /** The person's moves — the screen's `PersonMovesBar`: the same set and order as every desk card (D-194). */
  moves: ReactNode;
}) {
  const works = person.is_active && person.role !== "tv";
  const phone = usePhones().data?.[person.id];
  const facts: HeroFact[] = [];
  if (director && works && (person.role !== "director" || (load?.active ?? 0) > 0)) {
    facts.push(...personFacts(person.id, load));
    if (balance !== null) facts.push({ key: "points", value: balance, label: "очков", tone: balance > 0 ? "gold" : "muted" });
  }
  const word = report ? reportWord(report) : null;

  return (
    <div className="flex flex-col gap-4 pr-8" data-testid="person-peek">
      <div className="flex items-center gap-3">
        <span className={`empty:hidden ${person.is_active ? "" : "opacity-55"}`}>
          <Face person={person} size={48} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="desk-figure truncate text-[20px] leading-7" title={person.full_name}>
            {person.full_name}
          </p>
          <p className="truncate text-[13px] leading-[18px] text-muted">
            {roleLine(person)}
            {/* a manager who heads nothing (D-221, A-4) */}
            {loose ? " · не ведёт отдел" : ""}
            {!person.is_active ? " · не в команде" : works && person.availability !== "active" ? ` · ${AVAILABILITY_LABEL[person.availability].toLowerCase()}` : ""}
          </p>
        </div>
      </div>

      {moves}

      {facts.length > 0 ? (
        <dl className="flex divide-x divide-border" data-testid="person-peek-facts">
          {facts.map((fact) => {
            const quiet = fact.value === 0;
            const body = (
              <>
                <dd className={`nums desk-figure whitespace-nowrap text-[20px] leading-[26px] ${quiet ? "text-muted/50" : ""}`} style={!quiet && fact.tone ? { color: TONE_VAR[fact.tone] } : undefined}>
                  {formatNum(fact.value)}
                </dd>
                <dt className="truncate text-[12px] leading-4 text-muted">{fact.label}</dt>
              </>
            );
            return fact.href ? (
              <Link key={fact.key} href={fact.href} className="flex min-w-0 flex-1 basis-0 flex-col px-2.5 py-0.5 first:pl-0 hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40" title="Открыть в «Задачах»">
                {body}
              </Link>
            ) : (
              <div key={fact.key} className={`flex flex-col px-2.5 py-0.5 first:pl-0 ${fact.key === "points" ? "shrink-0" : "min-w-0 flex-1 basis-0"}`}>
                {body}
              </div>
            );
          })}
        </dl>
      ) : null}

      {director && works && person.role !== "director" && tasks ? <OpenTasks list={tasks} now={now} /> : null}
      {/* a person who left still has their last 30 days */}
      {director && person.role !== "director" && person.role !== "tv" ? <PeriodPeek personId={person.id} now={now} /> : null}

      <section className="flex flex-col gap-1">
        <SectionLabel>Карточка</SectionLabel>
        <dl className="desk-list">
          {person.position ? <FactRow label="Должность">{person.position}</FactRow> : null}
          {phone ? (
            <FactRow label="Телефон">
              <a href={phoneHref(phone)} className="nums hover:underline" data-testid="person-peek-phone">
                {phone}
              </a>
            </FactRow>
          ) : null}
          {person.role !== "tv" ? <FactRow label="В речи">{person.aliases.length ? person.aliases.join(", ") : <span className="text-muted">—</span>}</FactRow> : null}
          <FactRow label="Роль">{ROLE_LABEL[person.role]}</FactRow>
          {/* the director, the secretary and the wall stand outside the departments (D-236) */}
          {hasDepartment(person.role) ? (
            <>
              <FactRow label="Отдел">{department ?? <span className="text-muted">без отдела</span>}</FactRow>
              <FactRow label="Подчиняется">{boss?.full_name ?? <span className="text-muted">директору</span>}</FactRow>
            </>
          ) : null}
          {works ? (
            <FactRow label="Доступность">
              <StateWord tone={AVAILABILITY_TONE[person.availability]}>{AVAILABILITY_LABEL[person.availability]}</StateWord>
            </FactRow>
          ) : null}
          {director && word ? (
            <FactRow label="Отчёт сегодня">
              <Link href={personFeedHref(person.id, todayYmd(now))} className="hover:underline" style={word.tone ? { color: TONE_VAR[word.tone] } : undefined} data-testid="person-peek-report">
                {word.text} →
              </Link>
            </FactRow>
          ) : null}
          {works ? (
            <FactRow label="Уведомления">
              {push ? (
                <StateWord tone={push.state === "broken" ? "danger" : push.state === "idle" ? "muted" : "ok"}>{push.text}</StateWord>
              ) : (
                <span className="text-muted">…</span>
              )}
            </FactRow>
          ) : null}
        </dl>
      </section>
    </div>
  );
}
