"use client";

import { Flame, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { KIND_ICON, KIND_LABEL } from "@/components/desk/confirm/kinds";
import { PeopleField, PersonField, type PickPerson } from "@/components/desk/confirm/PersonField";
import { EventRepeatField, RecurrenceFields } from "@/components/desk/confirm/RepeatFields";
import { WhenField } from "@/components/desk/confirm/WhenField";
import { TileFace } from "@/components/desk/team/TeamGrid";
import { Kbd } from "@/components/desk/ui/Kbd";
import { Select } from "@/components/desk/ui/Toolbar";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import type { PostprocessedEntity } from "@/lib/ai/postprocess";
import { shortName } from "@/lib/people/names";
import { departmentStatus, headLabel, shortlistOf } from "@/lib/confirm/department";
import { chosenId, describeParticipants, hasAssignee, mainField } from "@/lib/confirm/entities";
import type { EntityPatch } from "@/lib/store/ingest";

/** One line of the editor: the field's name on the left, its control on the right. */
function Field({ label, children, align = "center" }: { label: string; children: ReactNode; align?: "center" | "start" }) {
  return (
    <div className={`tasks-entity-field grid grid-cols-[60px_minmax(0,1fr)] gap-x-3 ${align === "center" ? "items-center" : "items-start"}`}>
      <span className={`tasks-entity-label text-[13px] leading-5 text-muted ${align === "start" ? "pt-[7px]" : ""}`}>{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * «Что» — the words of the order, edited where they stand: grows with its text, Enter keeps
 * it one paragraph (Shift+Enter breaks a line where a text may have lines), Ctrl+Enter sends
 * the whole order (the editor's own key). An emptied field takes its words back on the way out.
 */
function TextField({ value, onChange, label, multiline = false, placeholder, testId }: { value: string; onChange: (value: string) => void; label: string; multiline?: boolean; placeholder?: string; testId?: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const kept = useRef(value);
  useLayoutEffect(() => {
    if (value.trim()) kept.current = value;
    const node = area.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={area}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !(multiline && event.shiftKey)) event.preventDefault();
      }}
      onBlur={() => {
        if (!value.trim() && kept.current.trim() && !placeholder) onChange(kept.current);
      }}
      aria-label={label}
      spellCheck
      data-testid={testId}
      className="desk-input block min-h-9 w-full resize-none overflow-hidden px-0 py-[7px] text-[14px] leading-5 outline-none"
    />
  );
}

/**
 * «Срочно» as what it is — a switch with a body (D-164, D-203): a flame and the word, lit in the
 * desk's «urgent» (warn) when on; never a box or a circle — a circle on the desk is a stage.
 * Space or a click turns it. `size` — «line» in an entity's head line, «field» beside a 36 px field.
 */
export function UrgentSwitch({ on, onChange, size = "line" }: { on: boolean; onChange: (on: boolean) => void; size?: "line" | "field" }) {
  return (
    <Tooltip label={on ? "Срочная — снять отметку" : "Отметить срочной"} side="bottom">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Срочно"
        onClick={() => onChange(!on)}
        data-testid="desk-entity-urgent"
        data-on={on ? "" : undefined}
        data-size={size}
        className="tasks-urgent desk-focus flex shrink-0 items-center gap-1.5 text-[13px] font-medium leading-none"
      >
        <Flame aria-hidden size={14} />
        Срочно
      </button>
    </Tooltip>
  );
}

export type EditorContext = {
  people: readonly PickPerson[];
  nameOf: (id: string) => string | undefined;
  pointsEnabled: boolean;
  /** The entity whose namesakes the digits 1–4 pick (the first that asks «кому из них»). */
  digitsFor: number | null;
  onPickAssignee: (index: number, person: PickPerson) => void;
};

/**
 * One parsed entity as a compact form (D-154 wave 3): its kind, what is wrong with it, and the
 * fields of its kind — «Кому», «Что», «Срок» for a task; «Когда», «Кто», «Где», «Повтор» for a
 * meeting; the rule for a repeating task; the points and why. Every field edits the ingest
 * store's copy (`editEntity`), «Убрать» drops the entity (`removeEntity`); nothing is kept here.
 */
export function EntityEditor({
  entity,
  index,
  ctx,
  onPatch,
  onRemove,
}: {
  entity: PostprocessedEntity;
  index: number;
  ctx: EditorContext;
  onPatch: (patch: EntityPatch) => void;
  onRemove: () => void;
}) {
  const field = mainField(entity);
  const muted = entity.kind === "query" || (entity.kind === "points" && !ctx.pointsEnabled);
  const assigneeId = hasAssignee(entity) ? chosenId(entity) : null;
  const ambiguous = hasAssignee(entity) && entity.assignee?.status === "ambiguous";
  const needsPerson = hasAssignee(entity) && !assigneeId;
  const checkPerson = hasAssignee(entity) && Boolean(assigneeId) && entity.assignee?.flag === "check";
  const candidates = entity.assignee?.candidates ?? [];
  const name = assigneeId ? (ctx.nameOf(assigneeId) ?? candidates.find((c) => c.user_id === assigneeId)?.full_name ?? null) : null;
  // the words named a department (D-225): the same words as the phone's card
  const headOf = hasAssignee(entity) ? headLabel(entity.assignee, assigneeId) : null;
  const askDepartment = hasAssignee(entity) ? departmentStatus(entity.assignee) : null;
  // the buttons under an ambiguous card: a department each when the words fit several — one head may
  // stand behind two of them (D-236) — else the matcher's people; keys 1–4 read the same list
  const shortlist = hasAssignee(entity) ? shortlistOf(entity.assignee) : [];
  const n = index + 1;
  // «Убрать» under the mouse or the caret: the row shows what the press will do
  const [removing, setRemoving] = useState(false);
  const hintId = useId();

  const Mark = KIND_ICON[entity.kind];
  const status = removing
    ? { text: "эта строка не уйдёт", tone: "var(--danger)" }
    : needsPerson
    ? { text: askDepartment ?? (ambiguous ? "кому из них?" : "нет исполнителя"), tone: ambiguous ? "var(--warn)" : "var(--danger)" }
    : entity.kind === "event" && !entity.starts_at_iso
      ? { text: "нет времени", tone: "var(--danger)" }
      : entity.blocked === "points_blocked"
        ? { text: "не начисляются", tone: "var(--text-muted)" }
        : entity.kind === "points" && !ctx.pointsEnabled
          ? { text: "очки выключены", tone: "var(--text-muted)" }
          : entity.kind === "query"
            ? { text: "отвечу после отправки", tone: "var(--text-muted)" }
            : null;

  return (
    <article
      aria-label={`${KIND_LABEL[entity.kind]} ${n}`}
      data-testid="desk-entity"
      data-kind={entity.kind}
      data-removing={removing ? "" : undefined}
      data-asks={status && !removing && status.tone !== "var(--text-muted)" ? "" : undefined}
      className="tasks-entity flex flex-col gap-1 pb-3 pt-2"
      style={{ opacity: muted ? 0.6 : 1, "--i": index, "--tone": status?.tone } as CSSProperties}
    >
      <header className="flex h-7 items-center gap-2">
        <span className="tasks-kind desk-label flex items-center gap-1.5 uppercase">
          <Mark aria-hidden size={14} strokeWidth={2.2} className="tasks-ico" />
          {KIND_LABEL[entity.kind]}
        </span>
        {status ? (
          <span
            id={removing ? hintId : undefined}
            className="tasks-entity-status min-w-0 truncate text-[13px] font-medium leading-4"
            style={{ color: status.tone }}
            data-testid={removing ? "desk-entity-remove-hint" : undefined}
          >
            {status.text}
          </span>
        ) : null}
        <span className="ml-auto" />
        {entity.kind === "task" ? <UrgentSwitch on={entity.priority === "high"} onChange={(on) => onPatch({ priority: on ? "high" : "normal" })} /> : null}
        {/* the hint is the row itself: under the mouse (or the caret) it fades and says it will not go —
            a tooltip at the panel's right edge would be cut by the window */}
        <button
          type="button"
          aria-label={`Убрать из поручения: ${field.value || KIND_LABEL[entity.kind]}`}
          aria-describedby={removing ? hintId : undefined}
          onClick={onRemove}
          onMouseEnter={() => setRemoving(true)}
          onMouseLeave={() => setRemoving(false)}
          onFocus={() => setRemoving(true)}
          onBlur={() => setRemoving(false)}
          data-testid="desk-entity-remove"
          className="tasks-remove desk-focus -mr-1.5 flex h-6 items-center gap-1 rounded-[2px] px-1.5 text-[13px] leading-none text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-danger"
        >
          <X aria-hidden size={14} className="tasks-ico" />
          Убрать
        </button>
      </header>

      <div className="tasks-entity-body flex flex-col gap-1 transition-opacity duration-[140ms]" style={{ opacity: removing ? 0.35 : 1 }}>
        {hasAssignee(entity) ? (
          <Field label="Кому" align={(ambiguous && candidates.length > 0) || headOf ? "start" : "center"}>
            <PersonField
              value={assigneeId}
              name={name}
              people={ctx.people}
              suggestedIds={candidates.map((c) => c.user_id)}
              tone={needsPerson ? (ambiguous ? "warn" : "danger") : checkPerson ? "warn" : undefined}
              placeholder={ambiguous ? "Кому из них?" : "Кому?"}
              label={`Кому: ${field.value || KIND_LABEL[entity.kind]}`}
              onPick={(person) => ctx.onPickAssignee(index, person)}
              testId="desk-entity-who"
            />
            {headOf ? (
              <p className="mt-1 truncate text-[12px] leading-4 text-muted" data-testid="desk-entity-head-of">
                {headOf}
              </p>
            ) : null}
            {ambiguous && shortlist.length > 0 ? (
              <div className="tasks-candidates mt-1.5 flex flex-wrap items-center gap-1">
                {shortlist.slice(0, 4).map((pick, at) => (
                  <button
                    key={pick.key}
                    type="button"
                    onClick={() => ctx.onPickAssignee(index, { id: pick.user_id, full_name: pick.full_name, department_id: pick.department_id })}
                    className="desk-focus flex h-7 items-center gap-1.5 rounded-[2px] border border-border px-2 text-[13px] font-medium leading-4 transition-colors duration-[140ms] hover:bg-surface-2"
                  >
                    {ctx.digitsFor === index ? <Kbd>{at + 1}</Kbd> : null}
                    <span aria-hidden className="tasks-ico tasks-candidate-face">
                      <TileFace person={{ id: pick.user_id, full_name: pick.full_name, avatar_url: null }} size={20} />
                    </span>
                    {/* several departments fit: the button is the department, its face is the head who gets it */}
                    {pick.label ?? shortName(pick.full_name)}
                  </button>
                ))}
              </div>
            ) : null}
          </Field>
        ) : null}

        <Field label={entity.kind === "points" ? "За что" : entity.kind === "query" ? "Вопрос" : "Что"} align="start">
          <TextField
            value={field.value}
            onChange={(text) => onPatch({ [field.key]: text } as EntityPatch)}
            label={`Что: ${KIND_LABEL[entity.kind]} ${n}`}
            multiline={entity.kind === "announcement" || entity.kind === "note"}
            placeholder={entity.kind === "points" ? "Можно не писать" : undefined}
            testId="desk-entity-what"
          />
        </Field>

        {entity.kind === "task" ? (
          <Field label="Срок">
            <WhenField
              value={entity.deadline_iso}
              label={`Срок: ${entity.title}`}
              tone={entity.deadline_iso && (entity.deadline_confidence ?? 1) < 0.8 ? "warn" : undefined}
              heard={entity.deadline_source_text}
              emptyText={entity.priority === "high" ? "срочно — задать срок" : "без срока"}
              onChange={(iso) => onPatch({ deadline_iso: iso, deadline_confidence: iso === null ? null : 1, deadline_source_text: null })}
              testId="desk-entity-when"
            />
          </Field>
        ) : null}

        {entity.kind === "recurrence" ? (
          <Field label="Повтор" align="start">
            <RecurrenceFields value={entity} onChange={(next) => onPatch(next as EntityPatch)} />
          </Field>
        ) : null}

        {entity.kind === "reminder" ? (
          <Field label="Когда">
            <WhenField value={entity.remind_at_iso} label={`Когда напомнить: ${entity.text}`} emptyText="без времени" onChange={(iso) => onPatch({ remind_at_iso: iso })} />
          </Field>
        ) : null}

        {entity.kind === "event" ? (
          <>
            <Field label="Когда">
              <WhenField
                value={entity.starts_at_iso}
                label={`Когда: ${entity.title}`}
                allowNone={false}
                emptyText="Когда? — например «завтра 10:00»"
                tone={!entity.starts_at_iso ? "danger" : (entity.time_confidence ?? 1) < 0.8 ? "warn" : undefined}
                heard={(entity.time_confidence ?? 1) < 0.8 ? entity.time_source_text : null}
                onChange={(iso) =>
                  onPatch({
                    starts_at_iso: iso,
                    time_confidence: 1,
                    time_source_text: null,
                    ...(entity.blocked === "time_missing" ? { blocked: undefined } : {}),
                  })
                }
                testId="desk-entity-when"
              />
            </Field>
            <Field label="Кто">
              <PeopleField
                everyone={entity.everyone}
                ids={entity.participant_ids}
                people={ctx.people}
                summary={describeParticipants(entity, (id) => {
                  const full = ctx.nameOf(id);
                  return full ? shortName(full) : undefined;
                })}
                label={`Кто участвует: ${entity.title}`}
                onChange={({ everyone, ids }) => onPatch({ everyone, participant_ids: ids })}
              />
              {(entity.participants ?? []).some((p) => p.match.status !== "matched") ? (
                <p className="mt-1 text-[12px] leading-4 text-warn">
                  Не нашёл в списке:{" "}
                  {(entity.participants ?? [])
                    .filter((p) => p.match.status !== "matched")
                    .map((p) => p.name ?? p.query)
                    .join(", ")}
                </p>
              ) : null}
            </Field>
            <Field label="До">
              <EventEndField start={entity.starts_at_iso} end={entity.ends_at_iso} title={entity.title} onChange={(iso) => onPatch({ ends_at_iso: iso })} />
            </Field>
            <Field label="Напомнить">
              <Select
                value={entity.remind_before_min ?? DEFAULT_REMIND}
                onChange={(change) => onPatch({ remind_before_min: Number(change.target.value) })}
                aria-label={`Напомнить: ${entity.title}`}
                className="w-full"
                data-testid="desk-entity-remind"
              >
                {EVENT_REMIND.map((option) => (
                  <option key={option.min} value={option.min}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Где">
              <input
                value={entity.location ?? ""}
                onChange={(event) => onPatch({ location: event.target.value || null })}
                placeholder="Место — можно не писать"
                aria-label={`Где: ${entity.title}`}
                className="desk-input h-9 w-full px-0 text-[14px] leading-5 outline-none placeholder:text-muted"
              />
            </Field>
            <Field label="Повтор">
              <EventRepeatField value={entity.repeat} onChange={(repeat) => onPatch({ repeat })} />
            </Field>
          </>
        ) : null}

        {entity.kind === "points" ? (
          <Field label="Очки">
            <input
              type="number"
              step={1}
              value={entity.amount}
              onChange={(event) => onPatch({ amount: Number(event.target.value) || 0 })}
              aria-label="Сколько очков"
              className="desk-input nums h-9 w-28 px-0 text-[14px] leading-5 outline-none"
            />
          </Field>
        ) : null}

        {entity.kind === "announcement" ? <p className="tasks-entity-note pl-[72px] pt-1 text-[12px] leading-4 text-muted">Уйдёт всем в Эфир</p> : null}
        {entity.kind === "note" ? <p className="tasks-entity-note pl-[72px] pt-1 text-[12px] leading-4 text-muted">Заметка — видите только вы</p> : null}
        {entity.kind === "reminder" ? <p className="tasks-entity-note pl-[72px] pt-1 text-[12px] leading-4 text-muted">Напоминание придёт вам</p> : null}
      </div>
    </article>
  );
}

/** The reminder of a meeting before it begins — the full form's choices (D-180); the database's default is 30. */
const EVENT_REMIND: readonly { min: number; label: string }[] = [
  { min: 10, label: "за 10 минут" },
  { min: 30, label: "за 30 минут" },
  { min: 60, label: "за час" },
  { min: 1440, label: "за день" },
];
const DEFAULT_REMIND = 30;

/** How long a meeting said without its end lasts: the one rule of the calendar (D-180). */
const NO_END_MIN = 60;
const LENGTHS = [30, 45, 60, 90, 120, 180] as const;
const AQTOBE_HM = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Aqtobe" });

function lengthWords(min: number): string {
  if (min < 60) return `${min} мин`;
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

/**
 * «До» of a meeting in the confirm (D-180): a phrase rarely says its end, and the parser leaves it
 * empty — then the meeting lasts an hour, as everywhere in the calendar. The choice is a length from
 * the start, shown as the clock it ends at; a length the phrase did say stays among the choices.
 */
function EventEndField({ start, end, title, onChange }: { start: string | null; end: string | null; title: string; onChange: (iso: string | null) => void }) {
  if (!start) return <span className="text-[14px] leading-5 text-muted">сначала — когда</span>;
  const from = new Date(start).getTime();
  const said = end ? Math.round((new Date(end).getTime() - from) / 60_000) : null;
  const current = said !== null && said > 0 ? said : NO_END_MIN;
  const options = LENGTHS.includes(current as (typeof LENGTHS)[number]) ? [...LENGTHS] : [...LENGTHS, current].sort((a, b) => a - b);
  return (
    <Select
      value={current}
      onChange={(change) => onChange(new Date(from + Number(change.target.value) * 60_000).toISOString())}
      aria-label={`До: ${title}`}
      className="nums w-full"
      data-testid="desk-entity-end"
    >
      {options.map((min) => (
        <option key={min} value={min}>
          {`до ${AQTOBE_HM.format(new Date(from + min * 60_000))} · ${lengthWords(min)}${min === NO_END_MIN && said === null ? " (обычно)" : ""}`}
        </option>
      ))}
    </Select>
  );
}
