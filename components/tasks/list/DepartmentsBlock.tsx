"use client";

import type { ReactNode } from "react";

import type { DepartmentLine } from "@/lib/tasks/department-lines";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { Icon } from "../icons";
import { SectionHead, TaskColumn } from "./TaskList";
import type { DirectorDepartments } from "./useDirectorDepartments";

/**
 * «Отделы» under the director's own tasks in «У команды» (D-224): a folded row a department —
 * «Продажи», «Марат · 7 в работе · 1 просрочена» — the one late past the company's threshold first and
 * in the colour of attention, a department without a head says so in it. A tap unfolds the
 * department in place: its open tasks as the director's own cards («Марат → Ерлан»), and «Закрытые»
 * by a tap. Nothing here counts, alarms or colours the screen above it — the director came to look.
 * The block stands at the foot of the tab, so figures arriving later push nothing on the screen.
 */
export function DepartmentsBlock({
  departments,
  renderCard,
}: {
  departments: DirectorDepartments;
  /** a card of the unfolded department; `line` — its row, whose head the card need not repeat */
  renderCard: (task: TaskWithPeople, line: DepartmentLine) => ReactNode;
}) {
  const { lines, openId, onOpen, tasks, closedShown, onShowClosed, closed, offline = false } = departments;
  if (lines.length === 0) return null;
  // nothing kept on the phone for this department and no network: said, not a placeholder for ever
  const waiting = offline ? <p className="px-1 py-2 text-[14px] leading-[19px] text-muted">Нет связи — задачи отдела придут, как появится сеть</p> : <CardPlaceholder />;
  return (
    <section className="mt-5" data-testid="departments" aria-label="Отделы">
      <SectionHead title="Отделы" tone="muted" count={lines.length} />
      <div className="mt-1 flex flex-col gap-2">
        {lines.map((line) => {
          const open = openId === line.id;
          return (
            <div key={line.id} data-testid="department" data-department-id={line.id} data-open={open || undefined}>
              <DepartmentRow line={line} open={open} onToggle={() => onOpen(open ? null : line.id)} />
              {open ? (
                <div className="mt-2 border-l border-border/70 pl-2.5" data-testid="department-tasks">
                  {tasks === undefined ? (
                    waiting
                  ) : (
                    <TaskColumn
                      sections={[{ key: `dept-${line.id}`, title: "", tone: "muted", tasks: [...tasks] }]}
                      renderCard={(task) => renderCard(task, line)}
                      empty={<p className="px-1 py-2 text-[14px] leading-[19px] text-muted">Открытых задач нет</p>}
                    />
                  )}
                  {closedShown ? (
                    <div className="mt-3" data-testid="department-closed">
                      <SectionHead title="Закрытые" tone="muted" count={closed?.length ?? 0} />
                      <div className="mt-1">
                        {closed === undefined ? (
                          waiting
                        ) : (
                          <TaskColumn
                            sections={[{ key: `dept-closed-${line.id}`, title: "", tone: "muted", tasks: [...closed] }]}
                            renderCard={(task) => renderCard(task, line)}
                            empty={<p className="px-1 py-2 text-[14px] leading-[19px] text-muted">Закрытых пока нет</p>}
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={onShowClosed}
                      className="mt-1 flex min-h-[44px] items-center gap-1 rounded-[10px] px-1.5 text-[14px] font-semibold text-accent transition-colors duration-[120ms] active:bg-accent/10"
                      data-testid="department-closed-open"
                    >
                      Закрытые
                      <Icon name="open" size={13} />
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** One department, folded: the name over its head and figures, whatever has come yet. */
function DepartmentRow({ line, open, onToggle }: { line: DepartmentLine; open: boolean; onToggle: () => void }) {
  const stale = line.stale > 0;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      data-stale={stale || undefined}
      className="task-card flex w-full items-center gap-3 px-3.5 py-3 text-left transition-transform duration-[120ms] active:scale-[0.99]"
      style={{ borderRadius: 18, ...(stale ? { boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--warn) 45%, transparent)" } : {}) }}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          {stale ? <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" /> : null}
          <span className="min-w-0 truncate font-display text-[16px] font-semibold leading-[21px]" style={stale ? { color: "var(--warn)" } : undefined}>
            {line.name}
          </span>
        </span>
        {/* two lines at most: «1 в работе · 2 ждут решения · 1 просрочена» must not lose its last fact on a phone */}
        <span className="mt-0.5 line-clamp-2 min-h-[18px] text-[13px] leading-[18px] text-muted" data-testid="department-figures">
          {line.head ? <span style={line.vacant ? { color: "var(--warn)" } : undefined}>{line.head}</span> : null}
          {line.head && line.figures ? " · " : null}
          {line.figures ? <span style={stale ? { color: "var(--warn)" } : undefined}>{line.figures}</span> : null}
        </span>
      </span>
      <span aria-hidden className="shrink-0 text-muted/70 transition-transform duration-[200ms] ease-out" style={{ transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}>
        <Icon name="open" size={14} />
      </span>
    </button>
  );
}

/** A card's place while the department's tasks come: the height of one closed card, nothing jumps. */
function CardPlaceholder() {
  return <div aria-hidden className="h-[74px] rounded-[18px] bg-surface/60" />;
}
