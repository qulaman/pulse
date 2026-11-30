"use client";

import { Check, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";

import { Dialog } from "@/components/desk/ui/Dialog";
import { Face } from "@/components/desk/ui/Face";
import { Select } from "@/components/desk/ui/Toolbar";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { shortName } from "@/lib/people/names";
import {
  deleteOutcome,
  departmentPath,
  headOptions,
  joinOptions,
  parentOptions,
  type Department,
  type DepartmentDraft,
} from "@/lib/people/org";
import { DepartmentRefusal, useDeleteDepartment, useJoinDepartment, useSaveDepartment, type SaveDepartment } from "@/lib/people/org-mutations";
import { textHas } from "@/lib/people/search";
import type { Person } from "@/lib/people/queries";

import { counted } from "./shared";

const NAME_MAX = 60;
const PEOPLE: [string, string, string] = ["человек", "человека", "человек"];

/**
 * What the structure's screen does to the company (D-221): the live screen hands it the mutations
 * (`useLiveStructure`), the sandbox its own made-up company — the same dialogs either way. Each
 * resolves when done and throws a `DepartmentRefusal` (its `code` names the field) when refused.
 */
export type StructureActions = {
  save: (input: SaveDepartment) => Promise<unknown>;
  remove: (input: { id: string; client_request_id: string }) => Promise<unknown>;
  join: (input: { ids: string[]; departmentId: string }) => Promise<unknown>;
};

/** The structure's moves on the company's real rows: `save_department`, `delete_department`, the cards' «Отдел». */
export function useLiveStructure(): StructureActions {
  const save = useSaveDepartment();
  const remove = useDeleteDepartment();
  const join = useJoinDepartment();
  return { save: save.mutateAsync, remove: remove.mutateAsync, join: join.mutateAsync };
}

/** Which question the department's dialog asks first: a new one, its name, its head, its place. */
export type DepartmentAsk = { kind: "new"; parentId: string | null } | { kind: "name" | "head" | "parent"; department: Department };

const TITLE: Record<DepartmentAsk["kind"], string> = {
  new: "Новый отдел",
  name: "Переименовать отдел",
  head: "Руководитель отдела",
  parent: "Перенести отдел",
};

/** Which field a refusal of `save_department` belongs to. */
function fieldOf(code: string): "name" | "head" | "parent" | null {
  if (code === "name_taken" || code === "invalid_name") return "name";
  if (code === "head_taken" || code === "head_role") return "head";
  if (code === "cycle") return "parent";
  return null;
}

/** The toast after a save, in the words of what changed. */
function savedWords(ask: DepartmentAsk, draft: DepartmentDraft, people: readonly Person[], departments: readonly Department[]): string {
  const name = draft.name.trim();
  if (ask.kind === "new") return `Отдел «${name}» создан`;
  if (ask.kind === "name") return `Отдел называется «${name}»`;
  if (ask.kind === "head") {
    const head = people.find((p) => p.id === draft.head_id);
    return head ? `Руководитель отдела «${name}» — ${shortName(head.full_name)}` : `Отдел «${name}» — без руководителя`;
  }
  const parent = departments.find((d) => d.id === draft.parent_id);
  return parent ? `Отдел «${name}» входит в «${parent.name}»` : `Отдел «${name}» подчиняется директору`;
}

/**
 * A department made or changed (D-221): the name, the head, where it stands — one form, written
 * whole by `save_department`; the field the question was about is the one the caret is in. An
 * employee chosen as the head becomes a manager in the same step, a person from another department
 * moves in — the form says both before «Сохранить». A refusal is said under its field.
 */
export function DepartmentDialog({
  ask,
  people,
  departments,
  actions,
  onClose,
}: {
  ask: DepartmentAsk;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
}) {
  const was = ask.kind === "new" ? null : ask.department;
  const [name, setName] = useState(was?.name ?? "");
  const [headId, setHeadId] = useState(was?.head_id ?? "");
  const [parentId, setParentId] = useState(ask.kind === "new" ? (ask.parentId ?? "") : (was?.parent_id ?? ""));
  const [error, setError] = useState<{ field: "name" | "head" | "parent" | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // one request for the dialog's life: a second press is the same save (principle 7)
  const [requestId] = useState(() => crypto.randomUUID());

  const heads = useMemo(() => headOptions(was?.id ?? null, people, departments), [was, people, departments]);
  const parents = useMemo(() => parentOptions(was?.id ?? null, departments), [was, departments]);
  const head = heads.find((option) => option.person.id === headId)?.person ?? null;
  const trimmed = name.trim();
  const tooLong = trimmed.length > NAME_MAX;
  const nameProblem = tooLong ? `Не длиннее ${NAME_MAX} знаков` : error?.field === "name" ? error.text : null;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    if (!trimmed) {
      setError({ field: "name", text: "Назовите отдел" });
      return;
    }
    if (tooLong) return;
    const draft: DepartmentDraft = { id: was?.id ?? null, name: trimmed, head_id: headId || null, parent_id: parentId || null };
    setBusy(true);
    setError(null);
    try {
      await actions.save({ ...draft, client_request_id: requestId });
      toast(savedWords(ask, draft, people, departments));
      onClose();
    } catch (refusal) {
      const code = refusal instanceof DepartmentRefusal ? refusal.code : "failed";
      setError({ field: fieldOf(code), text: refusal instanceof Error ? refusal.message : "Не получилось сохранить отдел" });
      setBusy(false);
    }
  };

  // what the save does to the person chosen, said before it: the SQL makes an employee a manager and moves them in
  const promote = head?.role === "employee";
  const movesIn = head ? (was ? head.department_id !== was.id : true) : false;
  const into = head?.department_id ? "перейдёт в этот отдел" : "войдёт в этот отдел";
  const headHint = !head
    ? "Руководитель выдаёт задачи людям отдела и принимает их работу"
    : promote && movesIn
      ? `Станет руководителем и ${into}`
      : promote
        ? "Станет руководителем: роль сменится сама"
        : movesIn
          ? into.replace(/^./, (first) => first.toUpperCase())
          : "Выдаёт задачи людям отдела и принимает их работу";

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title={was && ask.kind !== "new" ? `${TITLE[ask.kind]} «${was.name}»` : TITLE[ask.kind]} width="sm">
      <form className="org-form flex flex-col gap-4" onSubmit={(event) => void submit(event)} data-testid="department-dialog" data-ask={ask.kind} noValidate>
        <label className="flex flex-col gap-1.5">
          <span className="org-form-label">Название</span>
          <input
            className="field h-9 px-3 text-[14px] leading-5"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error?.field === "name") setError(null);
            }}
            placeholder="Например, Продажи"
            maxLength={NAME_MAX + 20}
            autoComplete="off"
            aria-invalid={Boolean(nameProblem)}
            data-autofocus={ask.kind === "new" || ask.kind === "name" ? "" : undefined}
            data-testid="department-name"
          />
          {nameProblem ? (
            <span role="alert" className="text-[12px] font-medium leading-4 text-danger" data-testid="form-error">
              {nameProblem}
            </span>
          ) : null}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="org-form-label">Руководитель</span>
          <Select
            value={headId}
            onChange={(event) => {
              setHeadId(event.target.value);
              if (error?.field === "head") setError(null);
            }}
            className="w-full"
            aria-label="Руководитель"
            data-autofocus={ask.kind === "head" ? "" : undefined}
            data-testid="department-head"
          >
            <option value="">Без руководителя</option>
            {heads.map(({ person, heads: other, inside }) => (
              <option key={person.id} value={person.id} disabled={Boolean(other)}>
                {person.full_name}
                {other ? ` · ведёт «${other.name}»` : inside || !person.department_id ? "" : ` · из «${departments.find((d) => d.id === person.department_id)?.name ?? "другого отдела"}»`}
              </option>
            ))}
          </Select>
          {error?.field === "head" ? (
            <span role="alert" className="text-[12px] font-medium leading-4 text-danger" data-testid="form-error">
              {error.text}
            </span>
          ) : (
            <span className="text-[12px] leading-4 text-muted">{headHint}</span>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="org-form-label">Входит в</span>
          <Select
            value={parentId}
            onChange={(event) => {
              setParentId(event.target.value);
              if (error?.field === "parent") setError(null);
            }}
            className="w-full"
            aria-label="Входит в"
            data-autofocus={ask.kind === "parent" ? "" : undefined}
            data-testid="department-parent"
          >
            <option value="">Ни в какой — подчиняется директору</option>
            {parents.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
          {error?.field === "parent" ? (
            <span role="alert" className="text-[12px] font-medium leading-4 text-danger" data-testid="form-error">
              {error.text}
            </span>
          ) : (
            <span className="text-[12px] leading-4 text-muted">Руководитель отдела выше видит и этот отдел</span>
          )}
        </label>

        {error && error.field === null ? (
          <p role="alert" className="text-[13px] font-medium leading-[18px] text-danger" data-testid="department-error">
            {error.text}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-testid="department-cancel">
            Отмена
          </Button>
          <Button size="sm" type="submit" loading={busy} data-testid="department-save">
            {ask.kind === "new" ? "Создать" : "Сохранить"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** «Имя, Имя, Имя и ещё 4». */
function namesLine(people: readonly Person[], shown = 4): string {
  const names = people.slice(0, shown).map((p) => shortName(p.full_name));
  return people.length > shown ? `${names.join(", ")} и ещё ${people.length - shown}` : names.join(", ");
}

/**
 * «Удалить отдел…» (D-221): the dialog says before the button what happens — its people stay
 * without a department and answer to the director, the departments under it go up a step. A
 * department with open work of its own is refused (`has_open_tasks`): the words say what to do.
 */
export function DeleteDepartmentDialog({
  department,
  people,
  departments,
  actions,
  onClose,
}: {
  department: Department;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
}) {
  const outcome = useMemo(() => deleteOutcome(department.id, people, departments), [department.id, people, departments]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DepartmentRefusal | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());
  const parent = outcome.parent ? `«${departmentPath(outcome.parent, departments)}»` : null;
  const children =
    outcome.children.length === 1
      ? `Вложенный отдел «${outcome.children[0].name}» ${parent ? `перейдёт в ${parent}` : "станет отделом верхнего уровня — под директором"}.`
      : `Вложенные отделы ${outcome.children.map((d) => `«${d.name}»`).join(", ")} ${parent ? `перейдут в ${parent}` : "станут отделами верхнего уровня — под директором"}.`;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await actions.remove({ id: department.id, client_request_id: requestId });
      toast(`Отдел «${department.name}» удалён`);
      onClose();
    } catch (refusal) {
      setError(refusal instanceof DepartmentRefusal ? refusal : new DepartmentRefusal("failed", "Не получилось удалить отдел"));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title="Удалить отдел" width="sm">
      <div className="flex flex-col gap-3" data-testid="department-delete">
        <p className="text-[14px] font-semibold leading-5" title={departmentPath(department, departments)}>
          «{department.name}»
        </p>
        <p className="text-[14px] leading-5 text-muted" data-testid="department-delete-people">
          {outcome.people.length > 0
            ? `${counted(outcome.people.length, PEOPLE)} останутся без отдела и будут подчиняться директору: ${namesLine(outcome.people)}.`
            : "В отделе никого нет."}
        </p>
        {outcome.children.length > 0 ? (
          <p className="text-[14px] leading-5 text-muted" data-testid="department-delete-children">
            {children}
          </p>
        ) : null}
        <p className="text-[13px] leading-[18px] text-muted">Задачи, очки и отчёты людей остаются как были.</p>
        {error ? (
          <p role="alert" className="text-[13px] font-medium leading-[18px] text-danger" data-testid="department-error">
            {error.message}
            {error.code === "has_open_tasks" ? (
              <>
                {" "}
                <Link href="/desk/tasks" className="underline underline-offset-2" onClick={onClose}>
                  Открыть «Задачи»
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-autofocus data-testid="department-cancel">
            Отмена
          </Button>
          <Button size="sm" variant="danger" loading={busy} onClick={() => void confirm()} data-testid="department-delete-confirm">
            Удалить
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * «Добавить людей…» of a department (D-221): the people outside it — without a department first,
 * then by the department they leave — picked by a tick, found by a name. A head stays with the
 * department they head: their row says so and is not picked. The cards' «Отдел» changes as one
 * update; whom they answer to follows.
 */
export function JoinDialog({
  department,
  people,
  departments,
  actions,
  onClose,
}: {
  department: Department;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
}) {
  const options = useMemo(() => joinOptions(department.id, people, departments), [department.id, people, departments]);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = options.filter((option) => textHas([option.person.full_name, option.person.position, ...option.person.aliases], query.trim()));
  // the rows under the department they come from — «Без отдела» first
  const groups: { key: string; title: string; rows: typeof shown }[] = [];
  for (const option of shown) {
    const key = option.from?.id ?? "";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(option);
    else groups.push({ key, title: option.from ? `Из «${departmentPath(option.from, departments)}»` : "Без отдела", rows: [option] });
  }
  const toggle = (id: string) =>
    setPicked((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirm = async () => {
    if (picked.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      await actions.join({ ids: [...picked], departmentId: department.id });
      toast(`В отдел «${department.name}»: ${counted(picked.size, PEOPLE)}`);
      onClose();
    } catch (refusal) {
      setError(refusal instanceof Error ? refusal.message : "Не получилось перевести");
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title={`Добавить людей в «${department.name}»`} width="md">
      <div className="flex flex-col gap-3" data-testid="department-join">
        {options.length === 0 ? (
          <p className="text-[14px] leading-5 text-muted">Все работающие люди уже в этом отделе.</p>
        ) : (
          <>
            <label className="org-search">
              <Search size={16} aria-hidden className="shrink-0 text-muted" />
              <input
                type="search"
                className="min-w-0 flex-1 bg-transparent text-[14px] leading-5 outline-none"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Имя или должность"
                aria-label="Найти человека"
                data-autofocus
                data-testid="department-join-search"
              />
            </label>
            <div className="org-pick-list" role="group" aria-label="Кого добавить">
              {groups.length === 0 ? <p className="px-2 py-3 text-[13px] leading-[18px] text-muted">Никого не нашлось</p> : null}
              {groups.map((group) => (
                <section key={group.key || "loose"} className="flex flex-col">
                  <p className="org-pick-title" title={group.title}>
                    {group.title}
                  </p>
                  {group.rows.map(({ person, locked }) => {
                    const on = picked.has(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={Boolean(locked)}
                        onClick={() => toggle(person.id)}
                        className="org-pick"
                        data-on={on ? "" : undefined}
                        title={locked ? `Ведёт отдел «${locked.name}» — сначала назначьте отделу другого руководителя` : person.full_name}
                        data-testid="department-join-person"
                      >
                        <span className="org-pick-box" aria-hidden>
                          {on ? <Check size={12} strokeWidth={2.5} /> : null}
                        </span>
                        <Face person={person} size={24} />
                        <span className="min-w-0 flex-1 truncate">{person.full_name}</span>
                        <span className="shrink-0 truncate text-[12px] leading-4 text-muted">{locked ? `ведёт «${locked.name}»` : (person.position ?? "")}</span>
                      </button>
                    );
                  })}
                </section>
              ))}
            </div>
          </>
        )}
        {error ? (
          <p role="alert" className="text-[13px] font-medium leading-[18px] text-danger" data-testid="department-error">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-testid="department-cancel">
            Отмена
          </Button>
          <Button size="sm" loading={busy} disabled={picked.size === 0} onClick={() => void confirm()} data-testid="department-join-confirm">
            {picked.size > 0 ? `Добавить ${picked.size}` : "Добавить"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
