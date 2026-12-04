"use client";

import Link from "next/link";

import { SectionLabel } from "@/components/desk/ui/SectionLabel";
import { When } from "@/components/desk/ui/When";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { humanAqtobe } from "@/lib/ai/time";
import { inHand, type Load, type WorkRow } from "@/lib/people/loads";
import { isOverdue } from "@/lib/tasks/status-text";

import type { HeroFact } from "./Hero";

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
