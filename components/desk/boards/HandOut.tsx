"use client";

import { CornerDownRight, Flame, Send } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { WhenField } from "@/components/desk/confirm/WhenField";
import { Kbd } from "@/components/desk/ui/Kbd";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { Button } from "@/components/ui/Button";
import { formatWhen } from "@/lib/desk/when";
import { EMPTY_PICK, addresseeLabel, fillDown, foldedInto, foldedKids, handLines, sendSignature, sendsOf, taskCount, type Addressee, type HandLine, type LinePick } from "@/lib/mindboard/handout";
import { pointLabel } from "@/lib/mindboard/sketch";
import { useAssignNotes, type AssignInput } from "@/lib/notes/assign";
import { firstLine } from "@/lib/notes/list";
import type { Note } from "@/lib/notes/queries";
import { shortName } from "@/lib/people/names";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople, type Person } from "@/lib/people/queries";
import { requestKey } from "@/lib/request-key";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { pluralRu, SHORT_STATUS } from "@/lib/tasks/status-text";
import { useQuietHours } from "@/lib/voice/quietHours";

import { WhoField } from "./WhoField";

const NO_DEPARTMENTS: never[] = [];

/**
 * «Раздать поручения» on the desk (D-177, D-254): a mode over the board — every line with words and
 * no task yet gets «Кому», «Срок» and «срочно». «Кому» takes a name, several names (a task each) or
 * a department (its head gets the task); Enter there goes on to the next line, Tab to the deadline,
 * typed as it is said («пт», «завтра 15»). «Срок всем» gives every line without its own the same
 * deadline. A point with a «Кому» takes its sub-points that have none inside its task, as a list;
 * «каждому подпункту» gives the point's choice down instead — a task per sub-point. One «Отправить
 * N» sends them all through `useAssignNotes`. The `client_request_id` is kept per what is sent
 * (principle 7): a second press after a lost answer lands on the same tasks. After hours the people
 * get them in the morning unless «сразу» is pressed — the same choice as `AssignSheet`. Esc leaves
 * the mode; what was not sent keeps its pick until then.
 */
export function HandOut({
  rows,
  numbers,
  me,
  tasksOf,
  onClose,
}: {
  rows: Note[];
  numbers: Map<string, number>;
  me: { userId: string };
  /** Every task a handed line became: one, or one per person of a line given to several. */
  tasksOf: (row: Note) => TaskWithPeople[];
  onClose: () => void;
}) {
  const people = usePeople();
  const departments = useDepartments();
  const assign = useAssignNotes(me);
  // tasks handed out after hours wait for the morning (D-38) — unless «сразу»
  const { quiet, opensAt } = useQuietHours();
  const [now, setNow] = useState(false);
  const [picks, setPicks] = useState<Map<string, LinePick>>(() => new Map());
  const [common, setCommon] = useState<string | null>(null);
  const [today] = useState(() => new Date());
  const box = useRef<HTMLDivElement>(null);

  const team = useMemo(() => (people.data ?? []).filter((person: Person) => person.is_active && person.role !== "tv" && person.id !== me.userId), [people.data, me.userId]);
  // the lines in the order of the board: points, each with its sub-points
  const lines = useMemo(() => handLines(rows), [rows]);
  const open = lines.filter(({ row }) => row.converted_task_id === null);
  const sends = sendsOf(lines, picks, common);
  const count = taskCount(sends);

  const focusField = (index: number) => {
    const fields = box.current?.querySelectorAll<HTMLInputElement>("input[data-handout]");
    fields?.[index]?.focus();
  };

  const change = (row: Note, patch: Partial<LinePick>) =>
    setPicks((was) => {
      const next = new Map(was);
      const pick = { ...(was.get(row.id) ?? EMPTY_PICK), ...patch };
      // a line with nothing said about it is no pick at all
      if (pick.people.length === 0 && pick.deadlineIso === undefined && !pick.urgent) next.delete(row.id);
      else next.set(row.id, pick);
      return next;
    });

  const send = () => {
    if (sends.length === 0 || assign.isPending) return;
    const inputs: AssignInput[] = sends.map((item) => {
      // the key of a request lives as long as the request is the same (principle 7) — past this
      // panel too: leaving the hand-out and coming back must not send the same line under a new key
      const key = requestKey(`handout:${sendSignature(item)}`);
      return { note: item.row, person: item.people[0], people: item.people, forceNow: now, client_request_id: key, deadlineIso: item.deadlineIso, urgent: item.urgent, kids: item.kids };
    });
    assign.mutate(inputs, {
      onSuccess: ({ sent, failed }) => {
        setPicks((was) => {
          const next = new Map(was);
          for (const input of sent) next.delete(input.note.id);
          return next;
        });
        if (failed.length === 0) onClose();
      },
    });
  };

  return (
    <section className="board-handout" aria-label="Раздать поручения" data-testid="board-handout">
      <div className="board-handout-head flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-5">Раздать поручения</p>
          <p className="text-[13px] leading-5 text-muted">Кому — две буквы имени или отдела и Enter · запятая — ещё один человек · Tab — срок</p>
        </div>
        {quiet ? (
          <button type="button" aria-pressed={now} onClick={() => setNow((was) => !was)} className="board-quiet desk-focus" data-testid="board-handout-now">
            {now ? "Уйдут сразу, несмотря на тихие часы" : `Тихие часы — получат утром в ${opensAt}`}
            <b>{now ? "утром" : "сразу"}</b>
          </button>
        ) : null}
        <label className="board-handout-all">
          <span>Срок всем</span>
          <WhenField value={common} onChange={setCommon} label="Срок всем пунктам без своего срока" emptyText="без срока" testId="board-handout-common" />
        </label>
        <Button size="sm" icon={<Send aria-hidden size={16} />} disabled={count === 0 || assign.isPending} onClick={send} data-testid="board-handout-send">
          {count > 0 ? `Отправить ${count}` : "Отправить"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} data-testid="board-handout-close">
          Готово <Kbd>Esc</Kbd>
        </Button>
      </div>
      <div ref={box} className="board-handout-list" role="list">
        {lines.length === 0 ? <p className="px-3 py-4 text-[13px] leading-5 text-muted">На доске нет пунктов со словами — раздавать нечего.</p> : null}
        {lines.map((line) => {
          const { row, sub } = line;
          const index = open.findIndex((other) => other.row.id === row.id);
          const pick = picks.get(row.id);
          const inside = foldedInto(line, lines, picks);
          const taken = foldedKids(line, picks);
          const down = () => {
            const next = fillDown(line, picks);
            if (next) setPicks(next);
          };
          return (
            <div key={row.id} role="listitem" className="board-handout-row" data-sub={sub ? "" : undefined} data-testid="board-handout-row">
              <span className="board-handout-n nums">{sub ? "·" : (numbers.get(row.id) ?? "")}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] leading-5" title={row.text}>
                  {firstLine(pointLabel(row.text, row.sketch))}
                </span>
                {taken.length > 0 ? (
                  <span className="board-handout-note" data-testid="board-handout-whole">
                    одной задачей с {taken.length} {pluralRu(taken.length, ["подпунктом", "подпунктами", "подпунктами"])} ·{" "}
                    <Tooltip label="Каждый подпункт — отдельной задачей тем же людям и с тем же сроком" side="bottom">
                      <button type="button" onClick={down} className="board-handout-down desk-focus" data-testid="board-handout-down">
                        <CornerDownRight aria-hidden size={12} />
                        каждому подпункту
                      </button>
                    </Tooltip>
                  </span>
                ) : null}
              </span>
              {row.converted_task_id ? (
                <span className="board-handout-done">{handedWords(line, lines, tasksOf)}</span>
              ) : (
                <>
                  <WhoField
                    handout
                    team={team}
                    departments={departments.data ?? NO_DEPARTMENTS}
                    selfId={me.userId}
                    chosen={pick?.people ?? []}
                    placeholder={inside ? `в задаче: ${inside.map(addresseeLabel).join(", ")}` : "Кому"}
                    onChange={(list: Addressee[]) => change(row, { people: list })}
                    onNext={() => focusField(index + 1)}
                    onStep={(to) => focusField(index + to)}
                  />
                  <span className="board-handout-when" data-off={inside ? "" : undefined}>
                    {inside ? null : (
                      <WhenField
                        value={pick?.deadlineIso ?? null}
                        onChange={(iso) => change(row, { deadlineIso: iso })}
                        onApplied={() => focusField(index + 1)}
                        label="Срок"
                        emptyText={pick?.deadlineIso === undefined && common ? formatWhen(common, today) : "без срока"}
                        testId="board-handout-when"
                      />
                    )}
                  </span>
                  <Tooltip label={pick?.urgent ? "Срочно — снять отметку" : "Отметить срочным"} side="bottom">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pick?.urgent ?? false}
                      aria-label="Срочно"
                      disabled={inside !== null}
                      onClick={() => change(row, { urgent: !(pick?.urgent ?? false) })}
                      className="board-handout-urgent desk-focus"
                      data-testid="board-handout-urgent"
                    >
                      <Flame aria-hidden size={15} />
                    </button>
                  </Tooltip>
                </>
              )}
            </div>
          );
        })}
      </div>
      {assign.isPending ? (
        <p className="mt-2 text-[13px] leading-5 text-muted" aria-live="polite">
          Отправляю {count} {pluralRu(count, ["поручение", "поручения", "поручений"])}…
        </p>
      ) : null}
    </section>
  );
}

/** «Ерлан · в работе», «Ерлан · принята, Марат · отправлена», «в задаче пункта» — what a handed line became. */
function handedWords(line: HandLine, lines: readonly HandLine[], tasksOf: (row: Note) => TaskWithPeople[]): string {
  const parent = line.parentId ? lines.find((other) => other.row.id === line.parentId) : undefined;
  if (parent && parent.row.converted_task_id !== null && parent.row.converted_task_id === line.row.converted_task_id) return "в задаче пункта";
  const tasks = tasksOf(line.row);
  if (tasks.length === 0) return "поручено";
  return tasks.map((task) => `${shortName(task.assignee?.full_name) || "Исполнитель"} · ${SHORT_STATUS[task.status]}`).join(", ");
}
