"use client";

import { useState } from "react";

import { Icon } from "@/components/tasks/icons";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { inWorkFold, taskLineEnd } from "@/lib/daily-report/form";
import type { DailyReportWorkTask } from "@/lib/daily-report/types";
import { deadlineLabel } from "@/lib/tasks/status-text";
import { deadlineToneOf, TONE_VAR } from "@/lib/tasks/tone";

/**
 * «В работе» on the report form (D-270): the tasks in the person's hands right now — they go into
 * the report by themselves, so a day over a long task is a day of work even with nothing handed in.
 * A tap writes the task's title into «Что сделали» as a line to go on from (`withTaskLine`); a task
 * already written there wears a tick and a tap only takes the caret back to its line. The stage ring
 * and the deadline say what the task cards say. No tasks in hand — no block.
 *
 * Five and more fold to the first three and «Ещё N» (`inWorkFold`): the way «write → hand in» does
 * not wait for a scroll past a long list (principle 1). A task already written stays in sight, so
 * its tick is seen. A tap on «Ещё N» opens them all for as long as the screen is open.
 */
export function InWorkTasks({
  tasks,
  words,
  now,
  onPick,
}: {
  tasks: readonly DailyReportWorkTask[];
  /** The words in the field — what tells a written task. */
  words: string;
  now: Date;
  onPick: (task: DailyReportWorkTask) => void;
}) {
  // the rows «Ещё N» held when it was tapped — they come in; null — still folded
  const [revealed, setRevealed] = useState<ReadonlySet<string> | null>(null);
  if (tasks.length === 0) return null;
  // a line fitting two titles («Акт сверки», «Акт сверки: Кровля-Сервис») is the longer one's
  const titles = tasks.map((task) => task.title);
  const folded = inWorkFold(tasks, words);
  const shown = revealed ? tasks : folded.shown;
  const more = revealed ? 0 : folded.more;

  return (
    <>
      <h2 className="eyebrow mt-6 flex items-center gap-1.5 px-1">
        В работе
        <span className="nums text-muted">{tasks.length}</span>
        <span className="min-w-0 truncate font-normal normal-case tracking-normal text-muted">· нажмите — впишу в отчёт</span>
      </h2>
      <ul className="card mt-2 overflow-hidden [&>*+*]:border-t [&>*+*]:border-border/70" data-testid="in-work">
        {shown.map((task) => {
          const written = taskLineEnd(words, task.title, titles) !== null;
          const deadline = task.deadline ? deadlineLabel(task, now) : null;
          // the rows «Ещё N» held come in one after another, from the top
          const step = revealed ? [...revealed].indexOf(task.id) : -1;
          return (
            <li key={task.id} className={step >= 0 ? "card-in" : undefined} style={step >= 0 ? { animationDelay: `${step * 40}ms` } : undefined}>
              <button
                type="button"
                onClick={() => onPick(task)}
                className="relative flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2 text-left transition-colors duration-[120ms] active:bg-surface-2"
                data-testid="in-work-task"
                data-written={written ? "" : undefined}
              >
                <StatusGlyph status={task.status} overdue={deadline?.overdue} mine size={20} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5">{task.title}</span>
                  {deadline ? (
                    <span className="nums block truncate text-[13px] leading-4" style={{ color: TONE_VAR[deadlineToneOf(task, now)] }}>
                      срок {deadline.text}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-muted" aria-hidden>
                  <Icon name={written ? "check" : "plus"} size={16} />
                </span>
                {/* the iPhone's tick lies under the finger (D-147) */}
                <HapticSwitch />
              </button>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        // the fold of the project's lists: «Ещё N» quiet under them, the whole width a tap
        <button
          type="button"
          onClick={() => {
            const visible = new Set(folded.shown.map((task) => task.id));
            setRevealed(new Set(tasks.filter((task) => !visible.has(task.id)).map((task) => task.id)));
          }}
          aria-expanded={false}
          className="nums relative mt-0.5 flex min-h-[44px] w-full items-center justify-center gap-1 text-[14px] font-semibold leading-5 text-muted transition-colors duration-[120ms] active:text-text"
          data-testid="in-work-more"
        >
          Ещё {more}
          <span className="rotate-90" aria-hidden>
            <Icon name="open" size={14} />
          </span>
          <HapticSwitch />
        </button>
      ) : null}
    </>
  );
}
