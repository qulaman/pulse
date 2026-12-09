"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ReactNode } from "react";

import { useFlightTarget } from "@/components/feed/FlightTarget";
import { PeoplePicker } from "@/components/people/PeoplePicker";
import { AskSheet, CantSheet, ReportSheet } from "@/components/tasks/TaskSheets";
import { Icon } from "@/components/tasks/icons";
import { DateTimeField } from "@/components/ui/datetime/DateTimeField";
import { SHEET_CLOSE_MS } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { haptic } from "@/lib/haptics";
import { useSessionMe } from "@/lib/people/me";
import { shortName } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { useRoster } from "@/lib/people/roster";
import type { BoardTask } from "@/lib/pulse/board";
import { dropDraft, type DraftOf } from "@/lib/tasks/drafts";
import { delegateNoteOf, lastReworkWords } from "@/lib/tasks/head-view";
import { useKeptWords } from "@/lib/tasks/kept-moves";
import { bossText } from "@/lib/tasks/issued";
import { NOT_MINE, requestToast } from "@/lib/tasks/lifecycle";
import { sameInstant } from "@/lib/tasks/deadline-choices";
import { boundOwner, ceilingWords, type BoundOwner } from "@/lib/tasks/parent-deadline";
import { showHandedIn, type TaskActions } from "@/lib/tasks/mutations";
import { taskKeys, type Me, type TaskMessage, type TaskWithPeople } from "@/lib/tasks/queries";
import { TEXT } from "@/lib/tasks/status-text";
import { flyAway, flyInto } from "@/lib/ui/flyAway";
import { useHoldRoom } from "@/lib/ui/holdRoom";

import type { EmployeeAction } from "./EmployeeKeys";

/**
 * `timeOnly` — «Не могу» opened from the deadline capsule: only its «Нужно больше времени» (D-187).
 * `suggest` — «Это не ко мне» of an employee: a colleague suggested to whoever runs the task (D-128).
 * `delegate` — a head's «Делегировать» (D-223, D-226): the people of the branch, a word to them.
 * `pass` — a head's «Передать» (D-226): anybody of the team, a word to them; the task leaves the head.
 */
type SheetState = { name: "ask" | "cant" | "report" | "suggest" | "delegate" | "pass"; taskId: string; words?: string; timeOnly?: boolean } | null;

/** The statuses a holder may still hand the task on from (`pass_task`, `delegate_task`). */
const HANDABLE = new Set(["sent", "accepted", "rework"]);

/**
 * What the employee's three buttons do, wherever a task shows them — a card of «Мои дела»
 * or the task's own screen (D-83, D-87): «Принял» at once with a receipt, «Уточнить»,
 * «Не могу» and «Выполнено» through their sheets. «Не могу» is the sheet of D-128: more time
 * (the task stays in work), «это не ко мне» with a colleague's name, or a real refusal.
 * One hook, one meaning per button.
 *
 * On a screen with a flight target (Лента, D-167) a press that is given its card answers with
 * motion over data already written: «Принял» sends a copy of the card into the face's hands,
 * a report handed in sends one up to the director — there «Принято · в работе» and «Сдано на
 * проверку» are not toasted (tasks/032); failures and toasts with «Отменить» still are. The card
 * itself never hides — a write that fails leaves it where it was, and the flight was only ever a copy.
 */
export function useEmployeeControls({
  actions,
  companyId,
  tasks,
  branch = null,
  me = null,
  reworkOf,
}: {
  actions: TaskActions;
  companyId: string;
  tasks: readonly TaskWithPeople[];
  /** The director's words with a return for rework, as the screen holds them (the board row, the thread); absent — the phone's caches. */
  reworkOf?: (taskId: string) => string | null | undefined;
  /** The people under the reader, when the reader heads a department: whom «Делегировать» offers (D-223). */
  branch?: ReadonlySet<string> | null;
  /** The reader: a manager holding a task may «Передать» it to anybody of the team (D-226). */
  me?: Pick<Me, "userId" | "role"> | null;
}): { press: (action: EmployeeAction, task: TaskWithPeople, card?: HTMLElement | null) => void; sheets: ReactNode; canPass: (task: TaskWithPeople) => boolean } {
  const queryClient = useQueryClient();
  const flight = useFlightTarget();
  const [sheet, setSheet] = useState<SheetState>(null);
  // the head's word to the person a task is delegated or passed to, kept while the picker is up
  const [handNote, setHandNote] = useState("");
  // «Делегировать»: an earlier date than the order's (D-242); null — the subtask is due when the order is
  const [handDue, setHandDue] = useState<string | null>(null);
  // «Передать» offers the whole team but the reader: the director and the screen are not in it (D-226)
  const roster = useRoster();
  const notTeam = useMemo(
    () => [...(me ? [me.userId] : []), ...(roster.data ?? []).filter((person) => person.role === "director").map((person) => person.id)],
    [me, roster.data],
  );
  // a task of the head's own tree is his to delegate, never to pass on: the copy would stay with
  // his department and he would accept it himself — `pass_task` refuses it, so the key is not offered
  const { reach } = useMyBranch(me?.userId, me?.role === "manager");
  const canPass = (task: TaskWithPeople) =>
    Boolean(actions.pass) &&
    me?.role === "manager" &&
    reach.departments.size > 0 &&
    task.assignee_id === me.userId &&
    HANDABLE.has(task.status) &&
    !(task.department_id && reach.departments.has(task.department_id));
  // the director's words with a return for rework (D-173): on the board row Лента and «Дела» read, or
  // in the thread the task's own screen holds
  const reworkWordsOf = (task: TaskWithPeople) =>
    reworkOf?.(task.id) ??
    (task as Partial<BoardTask>).rework_comment ??
    queryClient.getQueryData<BoardTask[]>(taskKeys.board())?.find((row) => row.id === task.id)?.rework_comment ??
    lastReworkWords(queryClient.getQueryData<TaskMessage[]>(taskKeys.thread(task.id)));
  // the card «Выполнено» was pressed on: its copy goes up from there once the report is handed in
  const reportCard = useRef<{ taskId: string; node: HTMLElement } | null>(null);
  // the task the sheets were last opened for: they stay mounted while they slide away
  const [heldId, setHeldId] = useState<string | null>(null);
  const sheetTask = tasks.find((task) => task.id === (sheet?.taskId ?? heldId)) ?? null;
  // what a hand-in or a refusal the server failed carried (D-130): the sheets open with it
  const keptReport = useKeptWords(sheetTask?.id, "pending_review");
  const keptReason = useKeptWords(sheetTask?.id, "declined");
  // the words typed into the sheets wait on the phone for the person signed in, and for nobody else
  // (D-266): the profile the screen was seeded with — only read from the cache here, never fetched
  const signedIn = useSessionMe(false).data?.userId ?? null;
  const draft: DraftOf | null = sheetTask && signedIn ? { owner: signedIn, taskId: sheetTask.id } : null;

  // …and the shape it was opened in: a «Не могу» from the capsule keeps its one group while it leaves
  const [heldTimeOnly, setHeldTimeOnly] = useState(false);

  const open = (next: NonNullable<SheetState>) => {
    setHeldId(next.taskId);
    setHeldTimeOnly(Boolean(next.timeOnly));
    setSheet(next);
  };

  /** The report went (or is kept for the network): a copy of the card rises to the director. */
  const handedIn = (taskId: string) => {
    const card = reportCard.current;
    reportCard.current = null;
    if (!flight || !card || card.taskId !== taskId || !card.node.isConnected) return;
    // measured now, as the sheet leaves: the copy rises from the card's place under the sheet's
    // dim (z 50) while it slides away, and is clear of the card by the time the dim is gone
    flyAway([card.node], { keep: true, z: 49, windUp: false, duration: 480 });
  };

  const press = (action: EmployeeAction, task: TaskWithPeople, card?: HTMLElement | null) => {
    if (action === "accept") {
      haptic(15);
      // where cards fly the flight and the face are the answer: a toast up top would lie over the face's
      // words; elsewhere the receipt is said once the server has the move (D-266)
      actions.transition({ taskId: task.id, toStatus: "accepted", receipt: flight ? undefined : "Принято · в работе" });
      // written first; the copy is taken before React redraws the card in its new state
      const face = flight?.getTarget();
      if (card && face) flyInto(card, face, { onLand: flight?.onLand });
      return;
    }
    if (action === "time") {
      open({ name: "cant", taskId: task.id, timeOnly: true });
      return;
    }
    if (action === "delegate" || action === "pass") {
      // a task back from the director for rework: his words go down with it, the head may clear them (D-223)
      setHandNote(action === "delegate" ? delegateNoteOf(task, reworkWordsOf(task)) : "");
      setHandDue(null);
      open({ name: action, taskId: task.id });
      return;
    }
    reportCard.current = action === "complete" && card ? { taskId: task.id, node: card } : null;
    open({ name: action === "complete" ? "report" : action === "decline" ? "cant" : action, taskId: task.id });
  };

  const sheets = (
    <>
      <AskSheet
        open={sheet?.name === "ask"}
        task={sheetTask}
        onClose={() => setSheet(null)}
        onSubmit={(text) => {
          if (!sheetTask) return;
          // «спросил» once the question is on the server; until then its row has the clock (D-266)
          actions.sendMessage({ taskId: sheetTask.id, companyId, text, meta: { is_question: true }, receipt: bossText(TEXT.askedToast, sheetTask) });
        }}
      />
      {sheetTask && branch && actions.delegate ? (
        // «Делегировать» (D-223, D-226): the one people picker (D-108), the branch only; a tap on a name delegates
        <PeoplePicker
          open={sheet?.name === "delegate"}
          onClose={() => setSheet((was) => (was?.name === "delegate" ? null : was))}
          title="Кому делегировать?"
          subject={sheetTask.title}
          hint="Задача останется на вас, человек получит её с вашими словами и голосом"
          onlyIds={branch}
          hideIds={[sheetTask.assignee_id]}
          footer={
            <>
              <NoteField value={handNote} onChange={setHandNote} label="Слова тому, кому делегируете" testId="delegate-note" />
              <DueField orderIso={sheetTask.deadline} owner={boundOwner(sheetTask)} value={handDue} onChange={setHandDue} />
            </>
          }
          onPick={(person) => {
            // the tap on the name has ticked already — the picker's own answer (`PeoplePicker`);
            // the date field keeps only a date within the order's (D-242, `DueField`), so a tap on a name
            // always delegates — the picker closes on it and nothing typed is lost. The order's own date is not
            // sent: the subtask takes it anyway, and a database without the rule answers as before; a date
            // gone by while the sheet stood open falls back to the order's
            const due = handDue && !sameInstant(handDue, sheetTask.deadline) && Date.parse(handDue) > Date.now() ? handDue : undefined;
            actions.delegate?.({ taskId: sheetTask.id, assigneeId: person.id, assigneeName: person.full_name, note: handNote.trim() || undefined, deadlineIso: due });
            setHandDue(null);
            setHandNote("");
          }}
        />
      ) : null}
      {sheetTask && canPass(sheetTask) ? (
        // «Передать» (D-226): the whole team but the reader — the task leaves the head for good
        <PeoplePicker
          open={sheet?.name === "pass"}
          onClose={() => setSheet((was) => (was?.name === "pass" ? null : was))}
          title="Кому передать?"
          subject={sheetTask.title}
          hint="Задача уйдёт от вас совсем"
          hideIds={notTeam}
          footer={<NoteField value={handNote} onChange={setHandNote} label="Слова тому, кому передаёте" testId="pass-note" />}
          onPick={(person) => {
            actions.pass?.({ taskId: sheetTask.id, assigneeId: person.id, assigneeName: person.full_name, note: handNote.trim() || undefined });
            setHandNote("");
          }}
        />
      ) : null}
      {sheetTask ? (
        <CantSheet
          open={sheet?.name === "cant"}
          onClose={() => setSheet((was) => (was?.name === "cant" ? null : was))}
          status={sheetTask.status}
          deadline={sheetTask.deadline}
          boss={sheetTask}
          timeOnly={sheet?.name === "cant" ? Boolean(sheet.timeOnly) : heldTimeOnly}
          initialWords={keptReason}
          draft={draft}
          onTime={(iso, words) => {
            haptic(12);
            actions.requestTime({
              taskId: sheetTask.id,
              fromStatus: sheetTask.status,
              proposedIso: iso,
              words: words || undefined,
              receipt: bossText(requestToast(sheetTask.status, iso), sheetTask),
            });
          }}
          onDecline={(reason) => {
            // said once the server has the refusal: until then the card says «Отправляю…» (D-266)
            actions.transition({
              taskId: sheetTask.id,
              toStatus: "declined",
              reason,
              receipt: bossText(reason.startsWith(NOT_MINE) ? "Вернул директору" : "Сообщил директору", sheetTask),
            });
          }}
          onPass={(words) => {
            // the sheet leaves first, the picker slides in after it (as «Все действия» does); a head
            // hands it on himself — «Кому передать?» and the task is gone, no hint to anybody (D-226)
            const taskId = sheetTask.id;
            const head = canPass(sheetTask);
            setSheet(null);
            if (head) setHandNote(words);
            setTimeout(() => open({ name: head ? "pass" : "suggest", taskId, words }), SHEET_CLOSE_MS);
          }}
        />
      ) : null}
      {sheetTask ? (
        <PeoplePicker
          open={sheet?.name === "suggest"}
          onClose={() => setSheet((was) => (was?.name === "suggest" ? null : was))}
          title={TEXT.passTitle}
          subject={sheetTask.title}
          hint={bossText(TEXT.passHint, sheetTask)}
          hideIds={[sheetTask.assignee_id, sheetTask.author_id]}
          onPick={(person) => {
            const words = sheet?.words?.trim();
            actions.transition({
              taskId: sheetTask.id,
              toStatus: "declined",
              reason: words ? `${NOT_MINE}. ${words}` : NOT_MINE,
              suggestAssigneeId: person.id,
              receipt: bossText(`Вернул директору · предложил: ${shortName(person.full_name)}`, sheetTask),
            });
          }}
        />
      ) : null}
      <ReportSheet
        open={sheet?.name === "report"}
        initialText={keptReport}
        draft={draft}
        onClose={() => setSheet(null)}
        keep={
          sheetTask?.assignee_id
            ? {
                taskId: sheetTask.id,
                companyId,
                userId: sheetTask.assignee_id,
                onKept: (partial) => {
                  // the report is the replay's now, its words with it (D-130): the phone's copy goes
                  dropDraft(draft, "report");
                  showHandedIn(queryClient, sheetTask.id);
                  handedIn(sheetTask.id);
                  haptic(15);
                  toast(partial ? "Нет связи. Сдам с фото, как появится · не всё" : "Нет связи. Сдам с фото, как появится");
                },
              }
            : undefined
        }
        onSubmit={(text, filePath, partial) => {
          if (!sheetTask) return;
          // one call: the words, the photo and the handover are one transaction (D-64 §3). On Лента
          // the copy rising to the director says it (D-167); elsewhere the receipt does, once the
          // server has the report — until then the screen says «Отправляю…» (D-266)
          actions.complete({
            taskId: sheetTask.id,
            fromStatus: sheetTask.status,
            report:
              text || filePath || partial
                ? { text: text || undefined, file_path: filePath ?? undefined, partial: partial || undefined }
                : undefined,
            receipt: flight ? undefined : partial ? "Сдано на проверку · не всё" : bossText("Сдано на проверку директору", sheetTask),
          });
          handedIn(sheetTask.id);
          haptic(15);
        }}
      />
    </>
  );

  return { press, sheets, canPass };
}

/**
 * The subtask's date in «Делегировать» (D-242): the order's own by default — no tap on the main path;
 * «Раньше…» opens a date and time, never later than the order's, the bound said under it. An order with
 * no date: «Без срока», and «Назначить…» gives one.
 */
function DueField({ orderIso, owner, value, onChange }: { orderIso: string | null; owner: BoundOwner; value: string | null; onChange: (iso: string | null) => void }) {
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  // what the field shows; the subtask's date (`value`) is only ever one that may go: a later date is cut
  // to the order's (said so), a gone one is not taken (said so) — a tap on a name then never fails
  const [draft, setDraft] = useState<string | null>(value);
  const [note, setNote] = useState<string | null>(null);
  const pick = (iso: string | null) => {
    const problem = iso ? dueProblem(iso, orderIso, now, owner) : null;
    if (!iso || !problem) {
      setDraft(iso);
      setNote(null);
      onChange(iso);
    } else if (Date.parse(iso) <= now.getTime()) {
      setDraft(iso);
      setNote(problem);
      onChange(null);
    } else {
      // past the order's date: the order's own, said why
      setDraft(orderIso);
      setNote(problem);
      onChange(null);
    }
  };
  // the panel folds on any tap outside it (`useDismiss`) — a tap on a name above too: its room stays
  // until that tap is over, so the name under the finger stays under it and the one tap delegates.
  // On the window, in capture: before the panel's own listener on the document folds it
  const room = useHoldRoom(open);
  const whose = owner === "head" ? "руководителя" : "директора";
  const shown = value ?? orderIso;
  return (
    <div className="mt-2" data-testid="delegate-due">
      <div className="flex min-h-[40px] items-center gap-2 px-1 text-[14px] leading-[19px]">
        <Icon name="clock" size={14} />
        <span className="min-w-0 flex-1 text-muted">
          {shown ? (
            <>
              Срок: <span className="nums text-text">{humanAqtobe(new Date(shown), now)}</span>
              {value ? null : orderIso ? ` — как у ${whose}` : null}
            </>
          ) : (
            "Без срока"
          )}
        </span>
        {open || value ? (
          <button type="button" className="font-semibold text-accent" onClick={() => (onChange(null), setDraft(null), setNote(null), setOpen(false))} data-testid="delegate-due-reset">
            {orderIso ? `Как у ${whose}` : "Без срока"}
          </button>
        ) : (
          <button type="button" className="font-semibold text-accent" onClick={() => setOpen(true)} data-testid="delegate-due-open">
            {orderIso ? "Раньше…" : "Назначить…"}
          </button>
        )}
      </div>
      {open ? (
        <div className="mt-1" ref={room}>
          {/* a date past the order's is dimmed, not cut silently (D-242) */}
          <DateTimeField value={draft} onChange={pick} now={now} max={orderIso} />
          <p className={`mt-1 px-1 text-[13px] leading-4 ${note ? "text-warn" : "text-muted"}`} data-testid="delegate-due-bound">
            {note ?? (orderIso ? ceilingWords(orderIso, now, owner) : "Можно без срока")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Why a date the head picked cannot go (D-242), or null: gone already, or past the order's date. */
function dueProblem(iso: string, orderIso: string | null, now: Date, owner: BoundOwner): string | null {
  if (Date.parse(iso) <= now.getTime()) return "Это время уже прошло — выберите позже";
  if (orderIso && Date.parse(iso) > Date.parse(orderIso)) return ceilingWords(orderIso, now, owner);
  return null;
}

/** The word that rides with a hand-on — the subtask's or the new task's first line, and its push. */
function NoteField({ value, onChange, label, testId }: { value: string; onChange: (value: string) => void; label: string; testId: string }) {
  return (
    <input
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      maxLength={500}
      placeholder="Пару слов — по желанию"
      aria-label={label}
      data-testid={testId}
      className="field min-h-[44px] w-full px-3 text-[16px] outline-none placeholder:text-muted focus:border-accent"
    />
  );
}
