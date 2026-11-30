"use client";

import { motion } from "motion/react";
import Link from "next/link";
import type { Ref } from "react";

import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { isLate, wordOf } from "@/lib/idle/look";
import type { Member, Seat } from "@/lib/idle/people";
import { untilWords } from "@/lib/tasks/lifecycle";

/** `--ease-out` of DESIGN §2. */
const EASE_OUT = [0.2, 0, 0, 1] as const;

/**
 * The card of a person at work (D-118, replaces the read-only star card of D-73 §3): who he is
 * and what he is on, each task a tap away from its own screen — with the same stage mark the
 * task has on «Задачи», so the circle, the card and the screen speak one language. A refusal
 * says why, a question is quoted, an unread word is flagged. «Все дела» opens his card. «⋯» on
 * a row is everything the task allows, right here — revoke, delete, another deadline — without
 * the trip to its screen (D-139). «+» in the corner gives him one more task: the card goes, the
 * face turns to him and asks, as it does for somebody with nothing to do (D-84, D-216).
 *
 * It stands next to him — under him when he is high up, above him when not — and never runs
 * off the screen. `reach` — how far out of his seat the card starts (his ring and a gap).
 * It comes up next to him and, closed or given way to another person's card, fades back the same
 * way in 150 ms (the field keeps it in an AnimatePresence, keyed by person).
 */
export function CrewCard({
  ref,
  member,
  seat,
  box,
  reach,
  allHref,
  onMore,
  onAdd,
  onClose,
}: {
  ref?: Ref<HTMLDivElement>;
  member: Member;
  seat: Seat;
  /** the play area the card has to stay inside, px */
  box: { w: number; h: number };
  reach: number;
  /** where «Все дела» goes — his card on «Команда» (a sandbox points it elsewhere) */
  allHref?: string;
  /** «⋯» on a row: the task's «Действия» (D-139); without it the row only leads to the task */
  onMore?: (taskId: string) => void;
  /** «+»: one more task for him; without it the card only shows what he has */
  onAdd?: () => void;
  onClose: () => void;
}) {
  const width = Math.min(box.w - 24, 304);
  const left = Math.max(-box.w / 2 + 12, Math.min(box.w / 2 - 12 - width, seat.x - width / 2));
  const below = seat.y < -box.h / 6;
  const tasks = member.tasks.filter((t) => t.status !== "done");
  const shown = tasks.slice(0, 3);
  const rest = tasks.length - shown.length;
  const count = tasks.length;
  return (
    <div
      ref={ref}
      className="pointer-events-auto absolute left-1/2 top-1/2 z-30"
      style={{ width, transform: below ? `translate(${left}px, ${seat.y + reach}px)` : `translate(${left}px, calc(${seat.y - reach}px - 100%))` }}
    >
      <motion.div
        className="rounded-[20px] border border-border bg-surface p-3"
        style={{ boxShadow: "var(--shadow-raised)", transformOrigin: below ? "50% 0" : "50% 100%" }}
        // the old `crew-card` keyframes, and their way back
        initial={{ opacity: 0, y: 6, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT } }}
        exit={{ opacity: 0, y: 4, scale: 0.97, transition: { duration: 0.15, ease: EASE_OUT } }}
        data-testid="crew-card"
      >
        <div className="flex items-center gap-2 pl-1">
          <p className="min-w-0 truncate font-display text-[17px] font-semibold leading-6">{member.fullName}</p>
          {onAdd ? (
            <button
              type="button"
              aria-label={`Ещё задача: ${member.fullName}`}
              onClick={onAdd}
              className="-my-1 ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-accent transition-colors duration-[120ms] active:bg-surface-2"
              style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
              data-testid="crew-add"
            >
              <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Закрыть"
            onClick={onClose}
            className={`-my-1 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[18px] text-muted${onAdd ? "" : " ml-auto"}`}
          >
            ×
          </button>
        </div>
        <p className="pl-1 text-[13px] leading-4 text-muted">
          {count} {count % 10 === 1 && count % 100 !== 11 ? "задача" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "задачи" : "задач"}
        </p>
        <ul className="mt-1.5 flex flex-col">
          {shown.map((task) => {
            // a department's task (D-224): under the director's, quieter, with who gave it — and no
            // decision of the director's on this layer: he opens the task and decides there
            const quiet = Boolean(task.department);
            const more = onMore && !quiet ? onMore : null;
            return (
            <li key={task.id} className="flex items-start" data-department={quiet ? "1" : undefined}>
              <Link href={task.href} prefetch={false} className="flex min-w-0 flex-1 items-start gap-2.5 rounded-[14px] px-1 py-2 active:bg-surface-2" data-testid="crew-task">
                <span className="pt-px" style={quiet ? { opacity: 0.6 } : undefined}>
                  <StatusGlyph status={task.status} overdue={!quiet && isLate(task)} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] leading-5${quiet ? " text-text/70" : ""}`}>{task.title}</span>
                  <span
                    className="block truncate text-[12px] leading-4"
                    style={{ color: !quiet && (task.status === "declined" || isLate(task)) ? "var(--danger)" : "var(--text-muted)" }}
                  >
                    {quiet && task.from ? `${task.from} · ${wordOf(task)}` : wordOf(task)}
                  </span>
                  {quiet ? null : task.question ? (
                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-warn">вопрос: «{task.question}»</span>
                  ) : task.request ? (
                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-warn">просит срок {untilWords(task.request)}</span>
                  ) : task.unread ? (
                    <span className="mt-0.5 block text-[12px] leading-4 text-accent">новое сообщение</span>
                  ) : null}
                </span>
                {more ? null : (
                  <span aria-hidden className="pt-0.5 text-[18px] leading-5 text-muted">
                    ›
                  </span>
                )}
              </Link>
              {more ? (
                <button
                  type="button"
                  aria-label={`Действия: ${task.title}`}
                  onClick={() => more(task.id)}
                  className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] leading-none text-muted transition-colors duration-[120ms] active:bg-surface-2"
                  data-testid="crew-task-more"
                >
                  ⋯
                </button>
              ) : null}
            </li>
            );
          })}
        </ul>
        <div className="mt-0.5 flex items-center justify-between px-1">
          <span className="text-[12px] leading-4 text-muted">{rest > 0 ? `и ещё ${rest}` : ""}</span>
          <Link href={allHref ?? `/people/${member.id}`} className="text-[13px] font-semibold leading-5 text-accent" data-testid="crew-all">
            Все дела ›
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
