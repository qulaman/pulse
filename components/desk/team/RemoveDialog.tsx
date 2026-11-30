"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";

import { Dialog } from "@/components/desk/ui/Dialog";
import { SegmentTabs, Select } from "@/components/desk/ui/Toolbar";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { reassignTask, revokeTask, setWorking as writeWorking, useDeletePerson, useSetWorking, useStanding } from "@/lib/people/card-queries";
import { heirOf, passAll, passNotes, takeOverOf, takeOverWords, tookOverWords, type Failed, type OpenTask, type OpenWork, type PassNote, type TakeOver } from "@/lib/people/handover";
import { historyWords } from "@/lib/people/history";
import { shortName } from "@/lib/people/names";
import { headedBy, successorOptions, type Department } from "@/lib/people/org";
import { useSaveDepartment } from "@/lib/people/org-mutations";
import { useDepartments } from "@/lib/people/org-queries";
import { AVAILABILITY_LABEL, peopleKeys, type Person } from "@/lib/people/queries";
import { fromName } from "@/lib/tasks/issued";
import { taskKeys } from "@/lib/tasks/queries";
import { pluralRu } from "@/lib/tasks/status-text";

import { Face, counted, reviveWords, roleLine, workNote } from "./shared";

const TASK_FORMS: [string, string, string] = ["открытая задача", "открытые задачи", "открытых задач"];

/**
 * What the dialog does: `remove` — the one «Удалить…» of a person at work; `erase` — «Удалить
 * насовсем…» of a person who has left; `pass` — only hand over what a person who left still holds.
 */
export type RemoveMode = "remove" | "erase" | "pass";

/** «3 можно передать · 1 на проверке · 1 отложена · 1 делегирована». */
function workLine(open: OpenWork): string {
  const delegated = open.delegated ?? 0;
  return [
    open.movable > 0 ? `${open.movable} можно передать` : null,
    open.review > 0 ? `${open.review} на проверке` : null,
    open.scheduled > 0 ? `${open.scheduled} ${open.scheduled === 1 ? "отложена" : "отложено"}` : null,
    delegated > 0 ? `${delegated} ${pluralRu(delegated, ["делегирована", "делегированы", "делегировано"])}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const NO_TASKS: OpenTask[] = [];
const NO_DEPARTMENTS: Department[] = [];

/** Where a department's tasks go with the person chosen (R1), in words under «Кому передать». */
function passWords(note: PassNote, department: string, receiver: string): string {
  const tasks = `${counted(note.count, ["задача", "задачи", "задач"])} отдела «${department}»`;
  if (note.stays) return `${tasks} ${pluralRu(note.count, ["останется", "останутся", "останутся"])} в отделе`;
  return `${tasks} ${pluralRu(note.count, ["станет вашей", "станут вашими", "станут вашими"])}: ${shortName(receiver)} не в этом отделе`;
}

/** «Айгуль Сапарова больше не в команде · передано 2 из 3». */
function goneWords(person: Person, done: number, total: number, how: "pass" | "revoke"): string {
  if (person.role === "tv") return `Экран «${person.full_name}» выключен`;
  const tail = total > 0 ? ` · ${how === "pass" ? "передано" : "отозвано"} ${done} из ${total}` : "";
  return `${person.full_name} больше не в команде${tail}`;
}

/**
 * «Удалить…» (D-160, the owner: «я как директор должен свободно мочь удалить сотрудника»): one
 * word for every person, from every menu, the row's Delete key included. What it does depends on
 * what stands behind the card, and the dialog says it before the button:
 * - nothing (a duplicate, a typo, a test): the card is erased with its login, for good;
 * - a history: the person leaves the team — the login closes on every device, the lists, the
 *   parser's names and the rating forget them, «Ушедшие» in «Команда» keep them; their tasks,
 *   points and reports stay theirs (принцип 4), «Вернуть в команду» brings them back.
 * Open work is handed to one person or taken back — nothing is left hanging on someone who left;
 * each task says whose it is (a department's: «Продажи · от Марата») and, handed to the person
 * chosen, where it goes (R1: a department's task stays in its department for a person of that
 * department, a subtask stays its head's task's; anybody else — it becomes the director's). A task
 * somebody else does in a subtask is not offered: «делает Айгуль — останется в работе» (A-1). A
 * head's leaving says what waits for him — the department's work handed in or refused, who decides
 * it now — and the tasks he gave for the morning, which leaving takes away (A-6, R7). A department
 * the person headed gets another head in the same dialog, or stands without one (D-221: the database
 * takes the leaver off the head's place by itself). Each task goes with its own `client_request_id`,
 * kept for the life of the dialog: a retry cannot give anybody a task twice; a task that did not go
 * stops the removal and is named, the choice is the director's. The secretary sees the numbers (she
 * reads nobody's tasks, D-104) and may still remove — the handover is the director's, from the row
 * of the person who left (`pass`). The wall is switched off the same way, with nothing to hand over.
 */
export function RemoveDialog({
  person,
  roster,
  director,
  mode = "remove",
  onClose,
  onDone,
}: {
  person: Person;
  roster: Person[];
  director: boolean;
  mode?: RemoveMode;
  onClose: () => void;
  /** After the person is out of the team or erased: the card's screen leaves for «Команда». */
  onDone?: (result: "removed" | "erased") => void;
}) {
  const kiosk = person.role === "tv";
  const queryClient = useQueryClient();
  // the history by kind: the dialog says why a card is not erased
  const standing = useStanding(person.id, !kiosk || mode === "erase", true);
  const setWorking = useSetWorking();
  const saveDepartment = useSaveDepartment();
  const erase = useDeletePerson();
  const [how, setHow] = useState<"pass" | "revoke">("pass");
  const [to, setTo] = useState("");
  // the department the person heads, and who may take it over (D-221)
  const departments = useDepartments().data;
  const led = departments && mode === "remove" ? headedBy(person.id, departments) : null;
  const successors = led && departments ? successorOptions(led, person.id, roster, departments) : [];
  const [nextHead, setNextHead] = useState("");
  // one request for the dialog's life: a second press gives the department its head once (principle 7)
  const [headRequest] = useState(() => crypto.randomUUID());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<{ failed: Failed<OpenTask>[]; done: number; total: number } | null>(null);
  const done = useRef(0);
  // fixed when the handover starts: the list behind it may refresh while the dialog stands
  const total = useRef(0);
  const requestIds = useRef(new Map<string, string>());

  const data = standing.data;
  const open = data?.open;
  const erasable = data?.deletable === true;
  const history = data?.history ?? null;
  const reading = (!kiosk || mode === "erase") && standing.isPending;
  const movable = director ? (open?.tasks ?? NO_TASKS) : NO_TASKS;
  // the tasks somebody else does in a subtask (D-223): not his to pass — they stay in work (A-1)
  const doing = director ? (open?.doing ?? NO_TASKS) : NO_TASKS;
  // erasing takes nothing over: a card with open work has a history and is not erased
  const handing = mode !== "erase" && !erasable && movable.length > 0;
  const missing = handing && how === "pass" && !to;
  const receivers = roster
    .filter((p) => p.is_active && p.role !== "tv" && p.id !== person.id)
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
  const known = departments ?? NO_DEPARTMENTS;
  const departmentName = (id: string | null | undefined) => (id ? known.find((d) => d.id === id)?.name : undefined);
  // «Продажи · от Марата» — whose a department's task is (R17, A-1)
  const noteOf = (task: OpenTask) => workNote(departmentName(task.department_id), task.author_name);
  const receiver = to ? (roster.find((p) => p.id === to) ?? null) : null;
  // where the department's tasks go with the person chosen (R1), said before «Передать»
  const notes = handing && how === "pass" && receiver ? passNotes(movable, receiver.department_id, known) : [];
  // what the person passed down goes over to the new head chosen (D-236)
  const takesOver = led && nextHead ? takeOverWords(takeOverOf(open), person.full_name, roster.find((p) => p.id === nextHead)?.full_name) : null;
  // who decides the department's waiting work once the head is gone (A-6)
  const heir = led && departments ? heirOf(led, person.id, nextHead || null, roster, departments) : null;

  const requestId = (taskId: string) => {
    const known = requestIds.current.get(taskId);
    if (known) return known;
    const fresh = crypto.randomUUID();
    requestIds.current.set(taskId, fresh);
    return fresh;
  };

  // from the toast, after the dialog is gone: a plain write and the shared cache, no hook of this dialog
  const revive = () =>
    void writeWorking(person.id, true).then(
      () => {
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all });
        void queryClient.invalidateQueries({ queryKey: ["roster"] });
        toast(reviveWords(person, departments));
      },
      (error: unknown) => toast(error instanceof Error ? error.message : "Не получилось вернуть"),
    );

  /**
   * The department the person headed gets its new head — after the person is out: leaving took them
   * off the head's place already (the trigger on profiles, D-221), so the new one is never «занят»;
   * what they passed down goes over to the new head in the same call (D-236, `save_department`).
   * What went over — the base's own count (`moved`; absent before its migration: nothing is said);
   * null — no new head.
   */
  const handDepartment = async (): Promise<TakeOver | null> => {
    if (!led || !nextHead) return null;
    return saveDepartment.mutateAsync({ id: led.id, name: led.name, head_id: nextHead, parent_id: led.parent_id, client_request_id: headRequest }).then(
      (saved) => ({ count: typeof saved?.moved === "number" ? saved.moved : 0, director: takeOverOf(open).director }),
      (error: unknown) => {
        toast(error instanceof Error ? `${error.message}. Руководителя отдела «${led.name}» назначьте в «Структуре»` : `Руководителя отдела «${led.name}» назначьте в «Структуре»`);
        return null;
      },
    );
  };

  /** Out of the team: the login closes by itself (`trg_profiles_deactivated`), then the department gets its head (D-236). */
  const takeOut = async () => {
    if (mode === "pass") {
      toast(`${how === "pass" ? "Передано" : "Отозвано"} ${done.current} из ${total.current}`);
      onClose();
      return;
    }
    setBusy(true);
    try {
      await setWorking.mutateAsync({ id: person.id, working: false });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Не получилось удалить — можно ещё раз");
      setBusy(false);
      return;
    }
    const handed = await handDepartment();
    const tookOver = handed ? tookOverWords(handed, roster.find((p) => p.id === nextHead)?.full_name) : null;
    toast([goneWords(person, done.current, total.current, how), tookOver].filter(Boolean).join(" · "), {
      lifetimeMs: 10_000,
      action: { label: kiosk ? "Включить" : "Вернуть", onClick: revive },
    });
    onClose();
    onDone?.("removed");
  };

  const eraseNow = () => {
    setBusy(true);
    erase.mutate(person.id, {
      onSuccess: async () => {
        // the card is gone, its place at the head of the department with it (`on delete set null`)
        await handDepartment();
        toast(`Карточка «${person.full_name}» удалена`);
        onClose();
        onDone?.("erased");
      },
      onError: (error) => {
        toast(error instanceof Error ? error.message : "Не получилось удалить");
        setBusy(false);
      },
    });
  };

  const hand = async (tasks: OpenTask[]) => {
    setBusy(true);
    setLeft(null);
    const result = await passAll(tasks, (task) => (how === "pass" ? reassignTask(task.id, to, requestId(task.id)) : revokeTask(task.id, requestId(task.id))));
    done.current += result.passed.length;
    if (result.passed.length > 0) void queryClient.invalidateQueries({ queryKey: taskKeys.root });
    if (result.failed.length > 0) {
      setLeft({ failed: result.failed, done: done.current, total: total.current });
      setBusy(false);
      return;
    }
    await takeOut();
  };

  const confirm = () => {
    if (mode === "erase") {
      if (erasable) eraseNow();
      else onClose();
      return;
    }
    if (erasable && mode === "remove") {
      eraseNow();
      return;
    }
    if (missing) {
      setTried(true);
      return;
    }
    total.current = handing ? movable.length : 0;
    void (handing ? hand(movable) : takeOut());
  };

  const close = () => {
    if (!busy) onClose();
  };

  const title = mode === "pass" ? "Передать задачи" : kiosk && mode === "remove" ? "Выключить экран" : mode === "erase" ? "Удалить насовсем" : "Удалить сотрудника";
  const action =
    mode === "pass" ? (how === "pass" ? "Передать" : "Отозвать") : mode === "erase" ? (erasable || reading ? "Удалить насовсем" : "Понятно") : kiosk && !erasable ? "Выключить" : "Удалить";
  const danger = mode !== "pass" && !(mode === "erase" && !erasable && !reading);

  /* ---- what stands behind the card ---- */
  const about = (() => {
    if (kiosk && mode === "remove") {
      return <p className="text-[14px] leading-5 text-muted">Экран выйдет из системы. Включить его снова можно из «Ушедших» в «Команде».</p>;
    }
    if (reading) {
      return (
        <p className="text-[14px] leading-5 text-muted" data-testid="remove-reading">
          {mode === "pass" ? "Считаю открытые задачи…" : "Смотрю, что стоит за карточкой…"}
        </p>
      );
    }
    if (mode === "pass") return null;
    if (!data) {
      return (
        <p className="flex flex-wrap items-center gap-2 text-[14px] leading-5 text-muted" data-testid="remove-unknown">
          {mode === "erase"
            ? "Не смог узнать, что стоит за карточкой."
            : "Не смог узнать, что стоит за карточкой. Удалить можно и так: человек уйдёт из команды, его задачи и история останутся."}
          <button type="button" onClick={() => void standing.refetch()} className="font-medium text-text underline-offset-2 hover:underline">
            Повторить
          </button>
        </p>
      );
    }
    if (erasable) {
      return (
        <p className="text-[14px] leading-5 text-muted" data-testid="remove-erase">
          За карточкой нет истории: ни задач, ни сообщений, ни очков. Она исчезнет насовсем вместе со входом, вернуть её будет нельзя.
        </p>
      );
    }
    // the old `manager_id` rows are no past of the person's (deprecated by departments, D-221)
    const kept = (history ?? []).filter((line) => line.label !== "подчинённые");
    const past = kept.length > 0 ? historyWords(kept) : null;
    if (mode === "erase") {
      return (
        <p className="text-[14px] leading-5 text-muted" data-testid="remove-kept">
          Насовсем не стирается: {past ? <>за карточкой история — {past}. </> : "за карточкой есть история. "}
          Без неё не сойдутся отчёты, очки и рейтинг. В команде человека уже нет: в списках, подсказках и рейтинге он не показывается.
        </p>
      );
    }
    return (
      <p className="text-[14px] leading-5 text-muted" data-testid="remove-leave">
        Человек уйдёт из команды: вход закроется на всех устройствах, из списков, подсказок и рейтинга он пропадёт.{" "}
        {past ? <>Его прошлое — {past} — останется под его именем. </> : "Его прошлое останется под его именем. "}
        Вернуть можно из «Ушедших» в «Команде».
      </p>
    );
  })();

  const work =
    mode === "erase" || erasable || kiosk || reading || !open ? null : open.total === 0 ? null : (
      <div className="flex flex-col gap-2.5">
        <div>
          <p className="text-[14px] font-semibold leading-5" data-testid="remove-open">
            {counted(open.total, TASK_FORMS)}
          </p>
          {director ? <p className="text-[13px] leading-[18px] text-muted">{workLine(open)}</p> : null}
        </div>
        {!director ? (
          <p className="text-[14px] leading-5 text-muted" data-testid="remove-secretary">
            Передать или отозвать их может только директор. Удалить можно и сейчас: задачи останутся за человеком, директор увидит их с пометкой «ушёл».
          </p>
        ) : movable.length > 0 ? (
          <>
            <ul className="desk-list max-h-[132px] overflow-y-auto" data-testid="remove-tasks">
              {movable.map((task) => {
                const note = noteOf(task);
                return (
                  <li key={task.id} className="truncate py-1 text-[13px] leading-5" title={note ? `${task.title} · ${note}` : task.title}>
                    {task.title}
                    {note ? <span className="text-muted"> · {note}</span> : null}
                  </li>
                );
              })}
            </ul>
            <div className="self-start">
              <SegmentTabs<"pass" | "revoke">
                aria-label="Что с задачами"
                value={how}
                onChange={setHow}
                items={[
                  { value: "pass", label: "Передать одному" },
                  { value: "revoke", label: "Отозвать" },
                ]}
              />
            </div>
            {how === "pass" ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium leading-5 text-muted">Кому передать</span>
                <Select value={to} onChange={(event) => setTo(event.target.value)} className="w-full" aria-invalid={tried && missing} data-autofocus data-testid="remove-to">
                  <option value="">Выберите человека</option>
                  {receivers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                      {p.availability === "active" ? "" : ` · ${AVAILABILITY_LABEL[p.availability].toLowerCase()}`}
                    </option>
                  ))}
                </Select>
                {tried && missing ? (
                  <span role="alert" className="text-[12px] font-medium leading-4 text-danger" data-testid="form-error">
                    Выберите, кому передать
                  </span>
                ) : null}
                {notes.map((note) => (
                  <span key={`${note.departmentId}:${note.stays}`} className="text-[12px] leading-4 text-muted" data-testid="remove-pass-note">
                    {passWords(note, departmentName(note.departmentId) ?? "отдела", receiver?.full_name ?? "")}
                  </span>
                ))}
              </label>
            ) : (
              <p className="text-[13px] leading-[18px] text-muted" data-testid="remove-revoke-hint">
                Задачи закроются как отозванные и останутся в «Закрытых».
              </p>
            )}
            {open.review + open.scheduled > 0 ? <p className="text-[13px] leading-[18px] text-muted">Задачи на проверке и отложенные остаются в «Задачах»: примите их или отзовите там.</p> : null}
          </>
        ) : doing.length > 0 && open.review + open.scheduled === 0 ? null : (
          <p className="text-[13px] leading-[18px] text-muted">Передавать нечего: задачи на проверке и отложенные остаются в «Задачах» — примите их или отзовите там.</p>
        )}
        {doing.length > 0 ? (
          // the work somebody does in a subtask: not offered, it goes on (A-1)
          <ul className="desk-list max-h-[112px] overflow-y-auto" data-testid="remove-doing">
            {doing.map((task) => (
              <li key={task.id} className="flex flex-col py-1" title={`${task.title} · делает ${task.doer ?? ""}`}>
                <span className="truncate text-[13px] leading-5">{task.title}</span>
                <span className="truncate text-[12px] leading-4 text-muted">делает {shortName(task.doer)} — останется в работе</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );

  // what the leaving head leaves besides his own tasks (A-6, R7): the department's decisions and the morning's orders
  const decisions = open?.decisions ?? 0;
  const morning = open?.morning ?? 0;
  const leaving =
    mode === "remove" && !erasable && !kiosk && !reading && open && (decisions > 0 || morning > 0) ? (
      <div className="flex flex-col gap-1.5" data-testid="remove-head-work">
        {decisions > 0 ? (
          <p className="text-[13px] leading-[18px] text-muted" data-testid="remove-decisions">
            {counted(decisions, ["задача", "задачи", "задач"])} {led ? `отдела «${led.name}»` : "отдела"} {pluralRu(decisions, ["ждёт", "ждут", "ждут"])} решения —{" "}
            {heir ? `${pluralRu(decisions, ["её", "их", "их"])} решит ${shortName(heir.full_name)}` : director ? `${pluralRu(decisions, ["будет", "будут", "будут"])} ждать вас` : `${pluralRu(decisions, ["будет", "будут", "будут"])} ждать директора`}.
          </p>
        ) : null}
        {morning > 0 ? (
          <p className="text-[13px] leading-[18px] text-muted" data-testid="remove-morning">
            {counted(morning, ["задача", "задачи", "задач"])} на утро {fromName(person.full_name)} не {pluralRu(morning, ["уйдёт", "уйдут", "уйдут"])}: отложенные задачи ушедшего удаляются.
          </p>
        ) : null}
      </div>
    ) : null;

  // the department the person heads: another head from its people, or none (D-221)
  const team =
    led && !reading ? (
      <label className="flex flex-col gap-1.5" data-testid="remove-department">
        <span className="text-[13px] font-medium leading-5 text-muted">
          Отдел «{led.name}» остаётся без руководителя. Руководитель теперь
        </span>
        <Select value={nextHead} onChange={(event) => setNextHead(event.target.value)} className="w-full" data-testid="remove-next-head">
          <option value="">Без руководителя</option>
          {successors.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name}
              {p.department_id === led.id ? "" : " · без отдела"}
            </option>
          ))}
        </Select>
        {nextHead && roster.find((p) => p.id === nextHead)?.role === "employee" ? (
          <span className="text-[12px] leading-4 text-muted">Станет руководителем: роль сменится сама</span>
        ) : null}
        {takesOver ? (
          <span className="text-[12px] leading-4 text-muted" data-testid="remove-takes-over">
            {takesOver}
          </span>
        ) : null}
      </label>
    ) : null;

  return (
    <Dialog open onClose={close} title={title} width="sm">
      <div className="flex flex-col gap-4" data-testid="remove-dialog" data-mode={mode}>
        <div className="flex items-center gap-3">
          <Face person={person} size={44} />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold leading-5" data-testid="remove-name">
              {person.full_name}
            </p>
            {kiosk ? null : <p className="truncate text-[13px] leading-[18px] text-muted">{roleLine(person)}</p>}
          </div>
        </div>

        {left ? (
          <div className="flex flex-col gap-2" data-testid="remove-partial">
            <p className="text-[14px] font-semibold leading-5">
              {how === "pass" ? "Передано" : "Отозвано"} {left.done} из {left.total}
            </p>
            <ul className="desk-list max-h-[180px] overflow-y-auto">
              {left.failed.map(({ task, reason }) => (
                <li key={task.id} className="py-1.5">
                  <span className="block truncate text-[13px] leading-5" title={task.title}>
                    {task.title}
                  </span>
                  <span className="block text-[12px] leading-4 text-muted">{reason}</span>
                </li>
              ))}
            </ul>
            <Link href={`/desk/tasks?who=${person.id}&whose=all`} className="self-start text-[13px] font-medium leading-4 text-muted hover:text-text" onClick={onClose}>
              Открыть в «Задачах»
            </Link>
          </div>
        ) : (
          <>
            {about}
            {work}
            {leaving}
            {team}
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {left ? (
            <>
              <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-testid="remove-stop">
                Закрыть
              </Button>
              {mode === "remove" ? (
                <Button size="sm" variant="danger" disabled={busy} onClick={() => void takeOut()} data-testid="remove-anyway">
                  Удалить, оставив их
                </Button>
              ) : null}
              <Button size="sm" loading={busy} onClick={() => void hand(left.failed.map((item) => item.task))} data-testid="remove-retry">
                Повторить
              </Button>
            </>
          ) : (
            <>
              {mode === "erase" && !erasable && !reading ? null : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={onClose} data-testid="remove-cancel">
                  Отмена
                </Button>
              )}
              <Button
                size="sm"
                variant={danger ? "danger" : "primary"}
                loading={busy}
                disabled={reading || (mode === "pass" && movable.length === 0)}
                onClick={confirm}
                data-testid="remove-confirm"
              >
                {action}
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
