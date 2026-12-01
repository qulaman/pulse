"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";

import { Dialog } from "@/components/desk/ui/Dialog";
import { Face } from "@/components/desk/ui/Face";
import { Select } from "@/components/desk/ui/Toolbar";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { useStanding } from "@/lib/people/card-queries";
import { takeOverOf, takeOverWords, tookOverWords } from "@/lib/people/handover";
import { useTeamWork } from "@/lib/people/loads";
import { shortName } from "@/lib/people/names";
import {
  deleteOutcome,
  departmentPath,
  headOptions,
  joinOptions,
  openTasksLink,
  parentOptions,
  workLeftBehind,
  type Department,
  type DepartmentOpen,
  type DepartmentDraft,
} from "@/lib/people/org";
import { DepartmentRefusal, useDeleteDepartment, useJoinDepartment, useSaveDepartment, type SaveDepartment } from "@/lib/people/org-mutations";
import { textHas } from "@/lib/people/search";
import type { Person } from "@/lib/people/queries";
import { useMe } from "@/lib/tasks/queries";

import type { HeadScope } from "./head";
import { counted, leftBehindWords } from "./shared";

const NAME_MAX = 60;
const PEOPLE: [string, string, string] = ["человек", "человека", "человек"];

/**
 * What the structure's screen does to the company (D-221): the live screen hands it the mutations
 * (`useLiveStructure`), the sandbox its own made-up company — the same dialogs either way. Each
 * resolves when done and throws a `DepartmentRefusal` (its `code` names the field) when refused.
 */
export type StructureActions = {
  save: (input: SaveDepartment) => Promise<unknown>;
  /** a department removed: the departments under it, and its people when it is a group, one step up (live finding 19) */
  remove: (input: { id: string; client_request_id: string }) => Promise<unknown>;
  join: (input: { ids: string[]; departmentId: string }) => Promise<unknown>;
};

/**
 * `forbidden` is no word about a field: the move is not this viewer's (a head outside his tree, a
 * key of somebody else's). Said once in a toast; the dialog goes, the structure is back as it was.
 */
function refusedOutright(refusal: unknown): boolean {
  return (refusal instanceof DepartmentRefusal && refusal.code === "forbidden") || (refusal instanceof Error && refusal.message === "Нет доступа");
}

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

/** A head's departments under his own are «группы» in his words (D-229); in the data — departments. */
const GROUP_TITLE: Record<DepartmentAsk["kind"], string> = {
  new: "Новая группа",
  name: "Переименовать группу",
  head: "Руководитель группы",
  parent: "Перенести группу",
};

/** Which field a refusal of `save_department` belongs to. */
function fieldOf(code: string): "name" | "head" | "parent" | null {
  if (code === "name_taken" || code === "invalid_name") return "name";
  if (code === "head_taken" || code === "head_role") return "head";
  if (code === "cycle") return "parent";
  return null;
}

/** The toast after a save, in the words of what changed. */
function savedWords(ask: DepartmentAsk, draft: DepartmentDraft, people: readonly Person[], departments: readonly Department[], group: boolean): string {
  const name = draft.name.trim();
  const what = group ? "Группа" : "Отдел";
  if (ask.kind === "new") return `${what} «${name}» ${group ? "создана" : "создан"}`;
  if (ask.kind === "name") return `${what} называется «${name}»`;
  if (ask.kind === "head") {
    const head = people.find((p) => p.id === draft.head_id);
    return head ? `Руководитель ${group ? "группы" : "отдела"} «${name}» — ${shortName(head.full_name)}` : `${what} «${name}» — без руководителя`;
  }
  const parent = departments.find((d) => d.id === draft.parent_id);
  return parent ? `${what} «${name}» входит в «${parent.name}»` : `${what} «${name}» подчиняется директору`;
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
  head: scope,
}: {
  ask: DepartmentAsk;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
  /** A head's group (D-229): its head from his people, its place inside his tree, «группа» in the words. */
  head?: HeadScope;
}) {
  const group = Boolean(scope);
  const was = ask.kind === "new" ? null : ask.department;
  const [name, setName] = useState(was?.name ?? "");
  const [headId, setHeadId] = useState(was?.head_id ?? "");
  const [parentId, setParentId] = useState(ask.kind === "new" ? (ask.parentId ?? "") : (was?.parent_id ?? ""));
  const [error, setError] = useState<{ field: "name" | "head" | "parent" | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // one request for the dialog's life: a second press is the same save (principle 7)
  const [requestId] = useState(() => crypto.randomUUID());

  // a head picks from his own people and places a group inside his own tree — the SQL says `forbidden` to the rest
  const heads = useMemo(() => headOptions(was?.id ?? null, scope ? people.filter((p) => scope.branch.has(p.id)) : people, departments), [was, people, departments, scope]);
  const parents = useMemo(() => parentOptions(was?.id ?? null, departments).filter((option) => !scope || scope.tree.has(option.id)), [was, departments, scope]);
  const head = heads.find((option) => option.person.id === headId)?.person ?? null;
  const trimmed = name.trim();
  const tooLong = trimmed.length > NAME_MAX;
  const nameProblem = tooLong ? `Не длиннее ${NAME_MAX} знаков` : error?.field === "name" ? error.text : null;
  // the head who stops being one (A-2, E-4): the SQL makes him an employee (`departments_head_left`)
  const former = was?.head_id && was.head_id !== (headId || null) ? (people.find((p) => p.id === was.head_id && p.is_active) ?? null) : null;
  // what he passed down to his people goes over to the new head (D-236) — counted for whoever reads cards (D-104);
  // a head changing his group's head has no such read: the line is not said
  // read as the dialog opens, for the head it has now (live finding 20): by the time another is
  // picked the count is in hand — asked only at the pick, it came after a quick «Сохранить»
  const current = was?.head_id ? (people.find((p) => p.id === was.head_id && p.is_active) ?? null) : null;
  const standing = useStanding(current?.id ?? "", Boolean(current) && !scope);
  const formerWork = former ? standing.data?.open : undefined;
  const takesOver = former ? takeOverWords(takeOverOf(formerWork), former.full_name, head?.full_name) : null;
  const counting = Boolean(former && head && standing.isPending && standing.fetchStatus !== "idle");

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    if (!trimmed) {
      setError({ field: "name", text: group ? "Назовите группу" : "Назовите отдел" });
      return;
    }
    if (tooLong) return;
    const draft: DepartmentDraft = { id: was?.id ?? null, name: trimmed, head_id: headId || null, parent_id: parentId || null };
    setBusy(true);
    setError(null);
    try {
      const saved = (await actions.save({ ...draft, client_request_id: requestId })) as { moved?: number } | null | undefined;
      // how many went over: the base's own count (D-236, `moved`) — absent before its migration: nothing said
      // said whenever the base moved something — a department that had no head, or whose head has left, too
      const moved = typeof saved?.moved === "number" ? { count: saved.moved, director: takeOverOf(formerWork).director } : null;
      toast([savedWords(ask, draft, people, departments, group), tookOverWords(moved, head?.full_name)].filter(Boolean).join(" · "));
      onClose();
    } catch (refusal) {
      if (refusedOutright(refusal)) {
        toast("Нет доступа");
        onClose();
        return;
      }
      const code = refusal instanceof DepartmentRefusal ? refusal.code : "failed";
      setError({ field: fieldOf(code), text: refusal instanceof Error ? refusal.message : "Не получилось сохранить отдел" });
      setBusy(false);
    }
  };

  // what the save does to the person chosen, said before it: the SQL makes an employee a manager and moves them in
  const promote = head?.role === "employee";
  const movesIn = head ? (was ? head.department_id !== was.id : true) : false;
  const unit = group ? "группу" : "отдел";
  const into = head?.department_id ? `перейдёт в эт${group ? "у" : "от"} ${unit}` : `войдёт в эт${group ? "у" : "от"} ${unit}`;
  const usual = `Выдаёт задачи людям ${group ? "группы" : "отдела"} и принимает их работу`;
  const headHint = !head
    ? group
      ? "Руководитель группы выдаёт задачи её людям и принимает их работу"
      : "Руководитель выдаёт задачи людям отдела и принимает их работу"
    : promote && movesIn
      ? `Станет руководителем и ${into}`
      : promote
        ? "Станет руководителем: роль сменится сама"
        : movesIn
          ? into.replace(/^./, (first) => first.toUpperCase())
          : usual;
  const titles = group ? GROUP_TITLE : TITLE;

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title={was && ask.kind !== "new" ? `${titles[ask.kind]} «${was.name}»` : titles[ask.kind]} width="sm">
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
            placeholder={group ? "Например, Розница" : "Например, Продажи"}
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
          {former ? (
            <span className="text-[12px] leading-4" style={{ color: "var(--warn)" }} data-testid="department-former-head">
              {shortName(former.full_name)} перестанет быть руководителем и станет сотрудником
            </span>
          ) : null}
          {takesOver ? (
            <span className="text-[12px] leading-4 text-muted" data-testid="department-takes-over">
              {takesOver}
            </span>
          ) : counting && former ? (
            <span className="text-[12px] leading-4 text-muted" data-testid="department-takes-over-wait">
              Считаю задачи, которые делегированы людям отдела…
            </span>
          ) : null}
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
            {/* a head's group stays inside his tree: no way out of it from here */}
            {group ? null : <option value="">Ни в какой — подчиняется директору</option>}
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
            <span className="text-[12px] leading-4 text-muted">{group ? "Группа остаётся в вашем отделе — вы видите её работу" : "Руководитель отдела выше видит и этот отдел"}</span>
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
 * Where the closed tasks of a deleted department go (R6, A-5): to the department above, which keeps
 * them as its history; a department at the top has none above — its closed tasks go to the
 * director's «Закрытые», without a department (as it is now; the owner's question, A-5).
 */
function historyWords(parent: string | null, viewer: "director" | "secretary" | "manager", group: boolean): string {
  // a department under another one: the people's line says its closed tasks go up with them
  if (parent) return "Очки и отчёты людей — как были.";
  const tasks = group ? "Закрытые задачи группы" : "Закрытые задачи отдела";
  return `${tasks} перейдут в ${viewer === "director" ? "ваши «Закрытые»" : "«Закрытые» директора"} — без отдела. Очки и отчёты людей — как были.`;
}

/** What keeps a department from going, asked as its dialog opens (live finding 8): the counts and the refusal's words. */
type OpenAnswer = { open: DepartmentOpen | null; words: string | null };

function useDepartmentOpen(departmentId: string) {
  return useQuery({
    queryKey: ["department-open", departmentId],
    staleTime: 0,
    retry: false,
    queryFn: async (): Promise<OpenAnswer> => {
      const res = await fetch(`/api/departments/${departmentId}`, { credentials: "include" });
      if (!res.ok) throw new Error("department open read failed");
      return (await res.json()) as OpenAnswer;
    },
  });
}

/**
 * «Удалить отдел…» (D-221): the dialog says before the button what happens — the departments under
 * it go up a step; its people and its closed tasks go to the department above when it has one (a
 * group: one step up, whoever deletes it), else the people stay without a department and answer to
 * the director (live finding 19); its head stops being one (A-5, E-4). A department with open work
 * of its own cannot go (`has_open_tasks`): asked as the dialog opens, said before the press and the
 * button held back (live finding 8) — the words, how many and what to do, are the server's by the
 * viewer's role; the director is led to the department's tasks, a head to his «Отдел», the
 * secretary nowhere — she neither sees nor runs them (principle 3). Nothing is drawn gone before
 * the server says yes.
 */
export function DeleteDepartmentDialog({
  department,
  people,
  departments,
  actions,
  onClose,
  head: scope,
}: {
  department: Department;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
  /** A head's group (D-229): its people go one step up with it, still his — the SQL does so for him. */
  head?: HeadScope;
}) {
  const group = Boolean(scope);
  const role = useMe().data?.role;
  // whose words: a head (his group), the secretary, else the director's — also while `me` is on its way
  const viewer = scope || role === "manager" ? "manager" : role === "secretary" ? "secretary" : "director";
  const outcome = useMemo(() => deleteOutcome(department.id, people, departments), [department.id, people, departments]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DepartmentRefusal | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());
  const parent = outcome.parent ? `«${departmentPath(outcome.parent, departments)}»` : null;
  // the head stops being one: the SQL makes him an employee (`departments_head_left`, D-229)
  const head = department.head_id ? (people.find((p) => p.id === department.head_id && p.is_active) ?? null) : null;
  // what keeps it, asked before the press (live finding 8); a count that did not come holds nothing back
  const ahead = useDepartmentOpen(department.id).data;
  const blocked = Boolean(ahead?.open && ahead.open.total > 0);
  // where the refusal leads: the list that holds what keeps the department (E-4), by the counts it carries
  const refusedOpen = error?.code === "has_open_tasks" ? ((error.extra.open as DepartmentOpen | undefined) ?? null) : null;
  const openTasks = error?.code === "has_open_tasks" || blocked ? openTasksLink(viewer, refusedOpen ?? ahead?.open ?? null, department.name) : null;
  const refusal = error ? error.message : blocked ? ahead?.words : null;
  const children = group
    ? outcome.children.length === 1
      ? `Вложенная группа «${outcome.children[0].name}» перейдёт в ${parent ?? "ваш отдел"}.`
      : `Вложенные группы ${outcome.children.map((d) => `«${d.name}»`).join(", ")} перейдут в ${parent ?? "ваш отдел"}.`
    : outcome.children.length === 1
      ? `Вложенный отдел «${outcome.children[0].name}» ${parent ? `перейдёт в ${parent}` : "станет отделом верхнего уровня — под директором"}.`
      : `Вложенные отделы ${outcome.children.map((d) => `«${d.name}»`).join(", ")} ${parent ? `перейдут в ${parent}` : "станут отделами верхнего уровня — под директором"}.`;
  // the same words whoever deletes (live finding 19): a department under another one sends its
  // people and its closed tasks up; a top one leaves its people without a department
  const peopleWords = parent
    ? outcome.people.length === 0
      ? `${group ? "В группе" : "В отделе"} никого нет. Закрытые задачи перейдут в ${parent}.`
      : `${counted(outcome.people.length, PEOPLE)} ${outcome.people.length % 10 === 1 && outcome.people.length % 100 !== 11 ? "перейдёт" : "перейдут"} в ${parent}, закрытые задачи — тоже: ${namesLine(outcome.people)}.`
    : outcome.people.length === 0
      ? `${group ? "В группе" : "В отделе"} никого нет.`
      : `${counted(outcome.people.length, PEOPLE)} останутся без отдела и будут подчиняться директору: ${namesLine(outcome.people)}.`;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await actions.remove({ id: department.id, client_request_id: requestId });
      toast(`${group ? "Группа" : "Отдел"} «${department.name}» ${group ? "удалена" : "удалён"}`);
      onClose();
    } catch (refusal) {
      if (refusedOutright(refusal)) {
        toast("Нет доступа");
        onClose();
        return;
      }
      setError(refusal instanceof DepartmentRefusal ? refusal : new DepartmentRefusal("failed", group ? "Не получилось удалить группу" : "Не получилось удалить отдел"));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title={group ? "Удалить группу" : "Удалить отдел"} width="sm">
      <div className="flex flex-col gap-3" data-testid="department-delete">
        <p className="text-[14px] font-semibold leading-5" title={departmentPath(department, departments)}>
          «{department.name}»
        </p>
        <p className="text-[14px] leading-5 text-muted" data-testid="department-delete-people">
          {peopleWords}
        </p>
        {outcome.children.length > 0 ? (
          <p className="text-[14px] leading-5 text-muted" data-testid="department-delete-children">
            {children}
          </p>
        ) : null}
        {head ? (
          <p className="text-[14px] leading-5 text-muted" data-testid="department-delete-head">
            {shortName(head.full_name)} перестанет быть руководителем и станет сотрудником.
          </p>
        ) : null}
        <p className="text-[13px] leading-[18px] text-muted" data-testid="department-delete-history">
          {historyWords(parent, viewer, group)}
        </p>
        {refusal ? (
          <p role="alert" className="text-[13px] font-medium leading-[18px] text-danger" data-testid="department-error">
            {refusal}
            {openTasks ? (
              <>
                {" "}
                <Link href={openTasks.href} className="underline underline-offset-2" onClick={onClose} data-testid="department-open-tasks">
                  {openTasks.label}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-autofocus data-testid="department-cancel">
            Отмена
          </Button>
          <Button size="sm" variant="danger" loading={busy} disabled={blocked && !busy} onClick={() => void confirm()} data-testid="department-delete-confirm">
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
  head: scope,
}: {
  department: Department;
  people: Person[];
  departments: Department[];
  actions: StructureActions;
  onClose: () => void;
  /** A head moves his own people between his groups only (D-229): nobody from outside his branch. */
  head?: HeadScope;
}) {
  const options = useMemo(
    () => joinOptions(department.id, scope ? people.filter((p) => scope.branch.has(p.id)) : people, departments),
    [department.id, people, departments, scope],
  );
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the open work of other departments the picked people keep (A-12): said before «Добавить»; the
  // secretary reads no tasks — for her there is nothing to say
  const work = useTeamWork().data?.rows;
  const behind = useMemo(() => (work ? workLeftBehind([...picked], work, department.id, people, departments) : []), [work, picked, department.id, people, departments]);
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
      toast(`В ${scope ? "группу" : "отдел"} «${department.name}»: ${counted(picked.size, PEOPLE)}`);
      onClose();
    } catch (refusal) {
      if (refusedOutright(refusal)) {
        toast("Нет доступа");
        onClose();
        return;
      }
      setError(refusal instanceof Error ? refusal.message : "Не получилось перевести");
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} title={`Добавить людей в «${department.name}»`} width="md">
      <div className="flex flex-col gap-3" data-testid="department-join">
        {options.length === 0 ? (
          <p className="text-[14px] leading-5 text-muted">{scope ? "Все ваши люди уже в этой группе." : "Все работающие люди уже в этом отделе."}</p>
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
        {behind.length > 0 ? (
          <div className="flex flex-col gap-0.5" data-testid="department-join-behind">
            {behind.map((item) => (
              <p key={item.department.id} className="text-[13px] leading-[18px] text-muted">
                {leftBehindWords(item)}
              </p>
            ))}
          </div>
        ) : null}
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
