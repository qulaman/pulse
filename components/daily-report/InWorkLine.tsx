"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@/components/tasks/icons";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { inWorkLine, inWorkMeta, inWorkSplit } from "@/lib/daily-report/read";
import type { DailyReportWorkTask } from "@/lib/daily-report/types";
import type { Ymd } from "@/lib/datetime/calendar";

/** A ring half filled — work taken and not handed in yet; currentColor, the quiet grey of its line. */
const WorkIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden className="shrink-0">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
  </svg>
);

/**
 * D-270: the tasks in the person's hands folded to one quiet line under the day's closed tasks —
 * «В работе 4: Смета, Акт и ещё 2»; a tap opens the report with them as a list. Nothing in the
 * hands — no line.
 */
export function InWorkLine({ tasks, onOpen, className = "" }: { tasks: readonly DailyReportWorkTask[]; onOpen: () => void; className?: string }) {
  if (tasks.length === 0) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-h-[32px] min-w-0 items-center gap-1.5 text-left text-[13px] leading-[18px] text-muted ${className}`}
      data-testid="in-work-line"
    >
      <WorkIcon />
      <span className="min-w-0 truncate">{inWorkLine(tasks)}</span>
    </button>
  );
}

/** The open list shows this many before «Ещё K»: a person holding twenty tasks does not make a report a page long. */
const LIST_SHOWN = 5;

/**
 * D-270: the tasks in work as a list, under the day's closed tasks of an open report — the stage
 * ring, the title, «на доработке · срок 12 дек.» (the deadline as the report's day reads it); a tap
 * opens the task. Past five — «Ещё K» opens the rest in place.
 */
export function InWorkList({ tasks, reportDate }: { tasks: readonly DailyReportWorkTask[]; reportDate: Ymd }) {
  const [all, setAll] = useState(false);
  if (tasks.length === 0) return null;
  const { shown, more } = all ? { shown: tasks, more: 0 } : inWorkSplit(tasks, LIST_SHOWN);
  return (
    <section data-testid="in-work">
      <p className="mb-1.5 px-1 text-[13px] font-semibold leading-[18px] text-muted">
        В работе <span className="nums font-normal">· {tasks.length}</span>
      </p>
      <ul className="overflow-hidden rounded-[14px] bg-surface-2/50 [&>*+*]:border-t [&>*+*]:border-border/70">
        {shown.map((task) => {
          const meta = inWorkMeta(task, reportDate);
          return (
            <li key={task.id}>
              <Link
                href={`/tasks/${task.id}`}
                className="relative flex min-h-[56px] items-center gap-3 px-3.5 py-2.5 transition-colors duration-[120ms] active:bg-surface-2"
              >
                <StatusGlyph status={task.status} size={20} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5">{task.title}</span>
                  {meta ? <span className="nums block truncate text-[13px] leading-4 text-muted">{meta}</span> : null}
                </span>
                <span className="shrink-0 text-muted">
                  <Icon name="open" size={14} />
                </span>
                <HapticSwitch />
              </Link>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="-mb-1.5 mt-0.5 min-h-[30px] px-1 text-[14px] font-semibold leading-5 text-muted active:text-text"
          data-testid="in-work-more"
        >
          Ещё {more}
        </button>
      ) : null}
    </section>
  );
}
