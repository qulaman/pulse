import { describe, expect, it } from "vitest";

import { delegatesByParent } from "@/lib/tasks/department";
import type { TaskRow, TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";
import {
  applyMessage,
  applyRead,
  applySubtaskChange,
  applyTaskChange,
  wantsNames,
  hasMessage,
  hasUnread,
  messageOf,
  countsOf,
  describeChange,
  describeChanges,
  laneOf,
  lanesOf,
  openingLine,
  toBoardTask,
  withoutTask,
  workRowLabel,
  type BoardTask,
} from "./board";

// 2026-09-11 09:30 Aqtobe (UTC+5)
const NOW = new Date("2026-09-11T04:30:00Z");
/** Who reads the board in these tests: the director, author of every fixture row. */
const ME = "d";

let seq = 0;

function row(
  id: string,
  title: string,
  who: string | null,
  status: TaskStatus,
  extra: Partial<BoardTask> = {},
): BoardTask {
  seq += 1;
  const base: TaskWithPeople = {
    id,
    company_id: "c",
    author_id: "d",
    assignee_id: who ? `u-${who}` : "u-none",
    body: null,
    closed_at: null,
    completed_at: null,
    accepted_at: null,
    created_at: `2026-09-10T0${seq % 10}:00:00Z`,
    deadline: null,
    group_id: null,
    parent_task_id: null,
    delegated_from: null,
    department_id: null,
    passed_by: null,
    late_fine: null,
    above_status: null,
    above_lane: null,
    passed_to: null,
    priority: "normal",
    recurrence_rule_id: null,
    recurrence_on: null,
    scheduled_send_at: null,
    source: null,
    source_audio_path: null,
    source_transcript: null,
    status,
    title,
    updated_at: "2026-09-10T00:00:00Z",
    assignee: who ? { full_name: `${who} Тестов` } : null,
    author: { full_name: "Директор" },
  };
  return { ...base, question: null, question_id: null, question_at: null, decline_reason: null, last_message: null, seen_seq: 0, ...extra };
}

describe("laneOf", () => {
  it("sorts by what the task needs, in D-05 order", () => {
    expect(laneOf(row("a", "Отчёт", "Марат", "accepted", { deadline: "2026-09-10T13:00:00Z" }), NOW, ME)).toBe("overdue");
    expect(laneOf(row("b", "Смета", "Ерлан", "declined"), NOW, ME)).toBe("declined");
    expect(laneOf(row("c", "КП", "Динара", "accepted", { question: "Когда?", question_id: "m1" }), NOW, ME)).toBe("question");
    expect(laneOf(row("d", "КП", "Марат", "pending_review"), NOW, ME)).toBe("review");
    expect(laneOf(row("e", "КП", "Марат", "sent"), NOW, ME)).toBe("work");
    expect(laneOf(row("f", "КП", "Марат", "done"), NOW, ME)).toBeNull();
  });

  it("an overdue task with a question is overdue first", () => {
    const task = row("a", "Отчёт", "Марат", "accepted", { deadline: "2026-09-10T13:00:00Z", question: "Что?", question_id: "m" });
    expect(laneOf(task, NOW, ME)).toBe("overdue");
  });

  it("a task on review is never overdue", () => {
    expect(laneOf(row("a", "Отчёт", "Марат", "pending_review", { deadline: "2026-09-10T13:00:00Z" }), NOW, ME)).toBe("review");
  });
});

describe("lanesOf / countsOf", () => {
  it("orders a lane by urgency: nearest deadline first, undated last", () => {
    const lanes = lanesOf(
      [
        row("late", "Позже", "Марат", "accepted", { deadline: "2026-09-12T13:00:00Z" }),
        row("none", "Без срока", "Марат", "accepted"),
        row("soon", "Скоро", "Марат", "accepted", { deadline: "2026-09-11T13:00:00Z" }),
      ],
      NOW,
      ME,
    );
    expect(lanes.work.map((t) => t.id)).toEqual(["soon", "late", "none"]);
    expect(countsOf(lanes)).toEqual({ overdue: 0, declined: 0, question: 0, review: 0, work: 3, attention: 0 });
  });
});

describe("toBoardTask", () => {
  it("takes the newest open question and the newest reason from the notes", () => {
    const base = row("a", "КП", "Марат", "declined");
    const task = toBoardTask(base, [
      { id: "old", content: "Старый вопрос?", meta: { is_question: true }, created_at: "2026-09-10T01:00:00Z" },
      { id: "answered", content: "Отвечено?", meta: { is_question: true, answered_at: "x" }, created_at: "2026-09-10T03:00:00Z" },
      { id: "new", content: "Новый вопрос?", meta: { is_question: true }, created_at: "2026-09-10T02:00:00Z" },
      { id: "r1", content: "Занят срочным", meta: { decline_reason: true }, created_at: "2026-09-10T02:30:00Z" },
    ]);
    expect(task.question).toBe("Новый вопрос?");
    expect(task.question_id).toBe("new");
    expect(task.decline_reason).toBe("Занят срочным");
  });

  it("a task back for rework carries the director's newest words with the return (D-173)", () => {
    const notes = [
      { id: "w1", content: "Нет доставки", meta: { rework_comment: true }, created_at: "2026-09-10T01:00:00Z" },
      { id: "w2", content: " Добавь разгрузку ", meta: { rework_comment: true }, created_at: "2026-09-10T02:00:00Z" },
    ];
    expect(toBoardTask(row("a", "Смета", "Марат", "rework"), notes).rework_comment).toBe("Добавь разгрузку");
    // once it is back in work the old words are not the card's to say
    expect(toBoardTask(row("a", "Смета", "Марат", "accepted"), notes).rework_comment).toBeNull();
  });
});

describe("applyTaskChange", () => {
  const board = [row("a", "КП", "Марат", "sent"), row("b", "Смета", "Ерлан", "accepted")];

  it("patches a known row in place and keeps the rest by reference", () => {
    const next = applyTaskChange(board, { id: "a", status: "accepted", accepted_at: "2026-09-11T04:00:00Z" });
    expect(next).not.toBe("refetch");
    const rows = next as BoardTask[];
    expect(rows[0]!.status).toBe("accepted");
    expect(rows[0]!.accepted_at).toBe("2026-09-11T04:00:00Z");
    expect(rows[1]).toBe(board[1]);
  });

  it("a closed status stays on the row (the tile says goodbye), then the row is pruned", () => {
    const rows = applyTaskChange(board, { id: "a", status: "done" }) as BoardTask[];
    expect(rows[0]!.status).toBe("done");
    expect(withoutTask(rows, "a").map((t) => t.id)).toEqual(["b"]);
  });

  it("asks for a refetch when the row or its assignee's name is unknown", () => {
    expect(applyTaskChange(board, { id: "new", status: "sent" })).toBe("refetch");
    expect(applyTaskChange(board, { id: "a", assignee_id: "u-Другой" })).toBe("refetch");
  });

  it("ignores an unknown row that is already closed, and a payload with nothing new", () => {
    expect(applyTaskChange(board, { id: "gone", status: "done" })).toBeNull();
    expect(applyTaskChange(board, { id: "a", status: "sent" })).toBeNull();
  });

  it("a declined task sent again («Настоять») drops its old reason", () => {
    const declined = [row("a", "КП", "Марат", "declined", { decline_reason: "Занят срочным" })];
    const rows = applyTaskChange(declined, { id: "a", status: "sent" }) as BoardTask[];
    expect(rows[0]!.decline_reason).toBeNull();
  });

  it("the doer's board keeps work their head accepted while the order above is open (D-269)", () => {
    const handed = [row("a", "КП", "Марат", "pending_review")];
    // the head accepts: the status and where the order above stands come in one write
    const accepted = applyTaskChange(handed, { id: "a", status: "done", above_status: "pending_review", above_lane: "director" }, { doer: true }) as BoardTask[];
    expect(accepted[0]).toMatchObject({ status: "done", above_status: "pending_review", above_lane: "director" });
    // the chain closes above: the row says so and is pruned after its goodbye
    const closed = applyTaskChange(accepted, { id: "a", status: "done", above_status: null }, { doer: true }) as BoardTask[];
    expect(closed[0]!.above_status).toBeNull();
    // an unknown row: read when it belongs on the doer's board, left alone when its chain is closed
    expect(applyTaskChange([], { id: "x", status: "done", above_status: "rework", above_lane: "head" }, { doer: true })).toBe("refetch");
    expect(applyTaskChange([], { id: "x", status: "done", above_status: null }, { doer: true })).toBeNull();
    // the director's board never takes such a row
    expect(applyTaskChange([], { id: "x", status: "done", above_status: "pending_review" })).toBeNull();
    // a payload from before the columns existed reads as nothing above
    expect(applyTaskChange([], { id: "x", status: "done" }, { doer: true })).toBeNull();
  });
});

/** A row as the socket brings it: the columns, none of the joined names. */
function bare(task: BoardTask): Partial<TaskRow> & { id: string } {
  const columns: Record<string, unknown> = { ...task };
  delete columns.assignee;
  delete columns.author;
  return columns as Partial<TaskRow> & { id: string };
}

describe("a passed-down order on the director's board (D-223): the subtask stands at once", () => {
  // the director's order with the head Марат; he passes it down to Айгуль
  const order = row("o", "Смета", "Марат", "sent", { assignee_id: "u-marat" });
  const payload = () => bare(row("s", "Смета", "Айгуль", "sent", { author_id: "u-marat", assignee_id: "u-aigul", delegated_from: "o", department_id: "dep" }));
  const people = (id: string) => (id === "u-aigul" ? "Айгуль Сеитова" : null);

  it("an INSERT of a subtask of an order on the board is put in from the payload, no read", () => {
    const next = applyTaskChange([order], payload(), { held: true, nameOf: people }) as BoardTask[];
    expect(next).not.toBe("refetch");
    expect(next.map((task) => task.id)).toEqual(["o", "s"]);
    // the doer's name from the people the phone holds, the head's from the order's own row
    expect(next[1]).toMatchObject({ status: "sent", delegated_from: "o", assignee: { full_name: "Айгуль Сеитова" }, author: { full_name: "Марат Тестов" } });
    expect(wantsNames(next, "s")).toBe(false);
    // the order now reads by its doer: «не принята» until Айгуль takes it
    expect(delegatesByParent(next).get("o")?.id).toBe("s");
  });

  it("a name nobody here knows: the row stands all the same, and asks for its names", () => {
    const next = applyTaskChange([order], payload(), { held: true }) as BoardTask[];
    expect(next[1]!.assignee).toBeNull();
    expect(wantsNames(next, "s")).toBe(true);
  });

  it("a subtask of an order not on the board, or a payload that is not a whole row, is read as before", () => {
    expect(applyTaskChange([], payload(), { held: true, nameOf: people })).toBe("refetch");
    expect(applyTaskChange([order], { id: "s", status: "sent", delegated_from: "o" }, { held: true, nameOf: people })).toBe("refetch");
    // the doer's own board: the order is not there, the new task is read with its names
    expect(applyTaskChange([], payload(), { doer: true, nameOf: people })).toBe("refetch");
  });

  it("the order taken in work by passing it down is news of «делегирована», with the doer when known", () => {
    const sent = row("o", "Смета", "Марат", "sent");
    const taken = { ...sent, status: "accepted" as const };
    const subtask = row("s", "Смета", "Айгуль", "sent", { delegated_from: "o" });
    expect(describeChange(sent, taken, NOW, ME, subtask)?.text).toBe("Марат: задача «Смета» делегирована, делает Айгуль");
    expect(describeChange(sent, taken, NOW, ME, { assignee: null })?.text).toBe("Марат: задача «Смета» делегирована");
    expect(describeChange(sent, taken, NOW, ME)?.text).toBe("Марат: задача «Смета» принята в работу");
    // the board's own rows tell it; a screen speaking of a part of the board hands the subtasks in
    expect(describeChanges([sent], [taken, subtask], NOW, ME).map((p) => p.text)).toContain("Марат: задача «Смета» делегирована, делает Айгуль");
    expect(describeChanges([sent], [taken], NOW, ME, undefined, new Map([["o", subtask]])).map((p) => p.text)).toEqual([
      "Марат: задача «Смета» делегирована, делает Айгуль",
    ]);
  });
});

describe("applySubtaskChange — the subtasks of one order on the task's screen (D-223)", () => {
  const older = row("s1", "Смета", "Ерлан", "revoked", { delegated_from: "o", created_at: "2026-09-10T05:00:00Z" });
  const people = (id: string) => (id === "u-aigul" ? "Айгуль Сеитова" : null);
  const fresh = () => {
    return bare(row("s2", "Смета", "Айгуль", "sent", { assignee_id: "u-aigul", delegated_from: "o", created_at: "2026-09-11T04:00:00Z" }));
  };

  it("a new subtask stands first at once, with the names known", () => {
    const next = applySubtaskChange([older], fresh(), people) as TaskWithPeople[];
    expect(next.map((task) => task.id)).toEqual(["s2", "s1"]);
    expect(next[0]).toMatchObject({ assignee: { full_name: "Айгуль Сеитова" }, author: { full_name: "Директор" } });
    expect(wantsNames(next, "s2")).toBe(false);
    expect(wantsNames(applySubtaskChange([older], fresh(), () => null) as TaskWithPeople[], "s2")).toBe(true);
  });

  it("a known one takes the payload's columns and keeps its names; nothing new — no change; an unknown assignee — read", () => {
    const list = applySubtaskChange([older], fresh(), people) as TaskWithPeople[];
    const taken = applySubtaskChange(list, { id: "s2", status: "accepted" }, people) as TaskWithPeople[];
    expect(taken[0]).toMatchObject({ status: "accepted", assignee: { full_name: "Айгуль Сеитова" } });
    expect(taken[1]).toBe(list[1]);
    expect(applySubtaskChange(taken, { id: "s2", status: "accepted" }, people)).toBeNull();
    expect(applySubtaskChange(taken, { id: "s2", assignee_id: "u-кто" }, people)).toBe("refetch");
    expect(applySubtaskChange(taken, { id: "s3", status: "sent" }, people)).toBe("refetch");
  });
});

describe("applyMessage", () => {
  const board = [row("a", "КП", "Марат", "accepted")];

  it("a request for time opens, puts the task in the director's lane and closes on its answer (D-128)", () => {
    const meta = { time_request: true, proposed_deadline: "2026-09-12T05:00:00Z", words: "жду поставку" };
    const opened = applyMessage(board, { id: "t1", task_id: "a", content: "Прошу срок до 12.09 10:00", meta, created_at: "2026-09-11T04:00:00Z", sender_id: "u-Марат" }, ME) as BoardTask[];
    expect(opened[0]!.time_request).toMatchObject({ id: "t1", proposed: "2026-09-12T05:00:00Z", words: "жду поставку", senderId: "u-Марат" });
    expect(laneOf(opened[0]!, new Date("2026-09-11T05:00:00Z"), ME)).toBe("question");
    const answered = applyMessage(opened, { id: "t1", task_id: "a", content: "", meta: { ...meta, answered_at: "x", answer: "approved" }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(answered[0]!.time_request).toBeNull();
  });

  it("the director's words with a return land on the row live (D-173)", () => {
    const back = [row("a", "КП", "Марат", "rework")];
    const said = applyMessage(back, { id: "w1", task_id: "a", content: "Нет цены за доставку", meta: { rework_comment: true }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(said[0]!.rework_comment).toBe("Нет цены за доставку");
    expect(applyMessage(said, { id: "w1", task_id: "a", content: "Нет цены за доставку", meta: { rework_comment: true }, created_at: "2026-09-11T04:00:00Z" }, ME)).toBeNull();
  });

  it("the employee's own request is not a message to them (D-128)", () => {
    const mine = [row("a", "КП", "Марат", "accepted", { time_request: { id: "t1", proposed: "2026-09-12T05:00:00Z", words: null, at: "x", senderId: "u-Марат" } })];
    expect(hasMessage(mine[0]!, "u-Марат")).toBe(false);
    expect(hasMessage(mine[0]!, ME)).toBe(true);
  });

  it("a request leaves the row when the work leaves the hands (D-128)", () => {
    const asked = [row("a", "КП", "Марат", "accepted", { time_request: { id: "t1", proposed: "2026-09-12T05:00:00Z", words: null, at: "x", senderId: "u-Марат" } })];
    const handed = applyTaskChange(asked, { id: "a", status: "pending_review" }) as BoardTask[];
    expect(handed[0]!.time_request).toBeNull();
  });

  it("a refusal lands its suggested colleague, a reminder its time (D-128)", () => {
    const declined = [row("a", "КП", "Марат", "declined")];
    const withName = applyMessage(
      declined,
      { id: "r1", task_id: "a", content: "Это не ко мне", meta: { decline_reason: true, suggest_assignee_id: "p-1", suggest_name: "Ерлан Бекмуханов" }, created_at: "2026-09-11T04:00:00Z" },
      ME,
    ) as BoardTask[];
    expect(withName[0]!.suggestion).toEqual({ id: "p-1", name: "Ерлан Бекмуханов" });
    const nudged = applyMessage(board, { id: "n1", task_id: "a", content: "Директор напомнил", meta: { nudge: true }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(nudged[0]!.nudged_at).toBe("2026-09-11T04:00:00Z");
  });

  it("opens a question, then closes it on its answered update", () => {
    const opened = applyMessage(board, { id: "m1", task_id: "a", content: "Какой формат?", meta: { is_question: true }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(opened[0]!.question).toBe("Какой формат?");
    expect(opened[0]!.question_id).toBe("m1");
    // the same insert echoed by the settle snapshot is not a change
    expect(applyMessage(opened, { id: "m1", task_id: "a", content: "Какой формат?", meta: { is_question: true }, created_at: "2026-09-11T04:00:00Z" }, ME)).toBeNull();
    const closed = applyMessage(opened, { id: "m1", task_id: "a", content: "Какой формат?", meta: { is_question: true, answered_at: "2026-09-11T04:05:00Z" }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(closed[0]!.question).toBeNull();
  });

  it("an older question never replaces a newer one", () => {
    const withNew = [row("a", "КП", "Марат", "accepted", { question: "Новый?", question_id: "m2", question_at: "2026-09-11T04:10:00Z" })];
    expect(applyMessage(withNew, { id: "m1", task_id: "a", content: "Старый?", meta: { is_question: true }, created_at: "2026-09-11T04:00:00Z" }, ME)).toBeNull();
  });

  it("lands a decline reason and ignores messages of tasks off the board", () => {
    const rows = applyMessage(board, { id: "r1", task_id: "a", content: "Занят срочным", meta: { decline_reason: true }, created_at: "2026-09-11T04:00:00Z" }, ME) as BoardTask[];
    expect(rows[0]!.decline_reason).toBe("Занят срочным");
    expect(applyMessage(board, { id: "x", task_id: "zzz", content: "?", meta: { is_question: true }, created_at: "2026-09-11T04:00:00Z" }, ME)).toBeNull();
    // plain chat is not a board fact
    expect(applyMessage(board, { id: "c", task_id: "a", content: "Ок", meta: {}, created_at: "2026-09-11T04:00:00Z" }, ME)).toBeNull();
  });
});

describe("describeChange", () => {
  const sent = row("a", "КП по Казхрому", "Марат", "sent");

  it("agrees the verb with «задача», never with the person", () => {
    expect(describeChange(sent, { ...sent, status: "accepted" }, NOW, ME)?.text).toBe("Марат: задача «КП по Казхрому» принята в работу");
    expect(describeChange(sent, { ...sent, status: "pending_review" }, NOW, ME)?.text).toBe("Марат: задача «КП по Казхрому» сдана, на проверке");
    expect(describeChange(sent, { ...sent, status: "rework" }, NOW, ME)?.text).toBe("Марат: задача «КП по Казхрому» на доработке");
  });

  it("a refusal carries its reason in running text, also when the reason lands later", () => {
    const declined = { ...sent, status: "declined" as const };
    expect(describeChange(sent, declined, NOW, ME)).toEqual({ text: "Марат не может «КП по Казхрому»", tone: "warn", kind: "declined" });
    const reasoned = { ...declined, decline_reason: "Занят срочным" };
    expect(describeChange(declined, reasoned, NOW, ME)?.text).toBe("Марат не может «КП по Казхрому»: занят срочным");
    expect(describeChange(sent, reasoned, NOW, ME)?.text).toBe("Марат не может «КП по Казхрому»: занят срочным");
  });

  it("a question quotes the words, its answer closes it", () => {
    const asked = { ...sent, question: "Какой формат?", question_id: "m1", question_at: "x" };
    expect(describeChange(sent, asked, NOW, ME)?.text).toBe("Марат спрашивает по «КП по Казхрому»: «Какой формат?»");
    expect(describeChange(asked, sent, NOW, ME)?.text).toBe("Марат: вопрос по «КП по Казхрому» закрыт");
  });

  it("the director's own steps read as done deeds", () => {
    const review = { ...sent, status: "pending_review" as const };
    expect(describeChange(review, { ...review, status: "done" }, NOW, ME)).toEqual({ text: "Принято: «КП по Казхрому»", tone: "ok", kind: "done" });
    expect(describeChange(sent, { ...sent, status: "revoked" }, NOW, ME)?.text).toBe("Задача «КП по Казхрому» отозвана");
    expect(describeChange({ ...sent, status: "declined" }, sent, NOW, ME)?.text).toBe("Марат: задача «КП по Казхрому» отправлена снова");
    expect(describeChange(sent, { ...sent, deadline: "2026-09-12T08:00:00Z" }, NOW, ME)?.text).toBe("Марат: задача «КП по Казхрому» до завтра 13:00");
  });

  it("a new task on the board, nothing for a pruned row or an untouched one", () => {
    expect(describeChange(undefined, sent, NOW, ME)?.text).toBe("Марат: новая задача «КП по Казхрому»");
    expect(describeChange(undefined, { ...sent, status: "done" }, NOW, ME)).toBeNull();
    expect(describeChange(sent, undefined, NOW, ME)).toBeNull();
    expect(describeChange(sent, { ...sent }, NOW, ME)).toBeNull();
  });

  it("a row that comes in handed in or refused says that, not «новая» — a vacant branch's task reaching the director (D-224)", () => {
    expect(describeChange(undefined, { ...sent, status: "pending_review" }, NOW, ME)).toMatchObject({ text: "Марат: задача «КП по Казхрому» сдана, на проверке", kind: "handed" });
    expect(describeChange(undefined, { ...sent, status: "declined", decline_reason: "Нет нивелира" }, NOW, ME)).toMatchObject({
      text: "Марат не может «КП по Казхрому»: нет нивелира",
      kind: "declined",
    });
  });

  it("every change says what kind it is — the director's face plays it (tasks/020)", () => {
    const kind = (prev: BoardTask | undefined, next: BoardTask) => describeChange(prev, next, NOW, ME)?.kind;
    const review = { ...sent, status: "pending_review" as const };
    const declined = { ...sent, status: "declined" as const };
    const asked = { ...sent, question: "Какой формат?", question_id: "m1", question_at: "x" };
    const word = { id: "w1", content: "Готово", type: "text", sender_id: "u-Марат", seq: 3, created_at: "2026-09-11T04:03:00Z" } as NonNullable<BoardTask["last_message"]>;
    expect(kind(undefined, sent)).toBe("new");
    expect(kind(sent, { ...sent, status: "accepted" })).toBe("accepted");
    expect(kind(sent, review)).toBe("handed");
    expect(kind(sent, declined)).toBe("declined");
    expect(kind(declined, { ...declined, decline_reason: "Занят срочным" })).toBe("declined");
    expect(kind(review, { ...review, status: "done" })).toBe("done");
    expect(kind(review, { ...review, status: "rework" })).toBe("rework");
    expect(kind(sent, { ...sent, status: "revoked" })).toBe("revoked");
    expect(kind(declined, sent)).toBe("resent");
    expect(kind({ ...sent, status: "scheduled" }, sent)).toBe("new");
    expect(kind(sent, asked)).toBe("question");
    expect(kind(asked, sent)).toBe("answered");
    expect(kind({ ...sent, seen_seq: 2 }, { ...sent, seen_seq: 2, last_message: word })).toBe("message");
    expect(kind(sent, { ...sent, deadline: "2026-09-12T08:00:00Z" })).toBe("moved");
    expect(kind({ ...sent, deadline: "2026-09-12T08:00:00Z" }, sent)).toBe("moved");
    expect(kind(sent, { ...sent, assignee_id: "u-Ерлан", assignee: { full_name: "Ерлан Тестов" } })).toBe("passed");
  });

  it("describeChanges walks the whole board in order", () => {
    const before = [sent, row("b", "Смета", "Ерлан", "accepted")];
    const after = [{ ...before[0]!, status: "accepted" as const }, { ...before[1]!, status: "pending_review" as const }];
    expect(describeChanges(before, after, NOW, ME).map((p) => p.text)).toEqual([
      "Марат: задача «КП по Казхрому» принята в работу",
      "Ерлан: задача «Смета» сдана, на проверке",
    ]);
  });
});

describe("openingLine", () => {
  it("greets and gives the verdict when something needs the director", () => {
    const lanes = lanesOf(
      [
        row("o", "Отчёт", "Тимур", "accepted", { deadline: "2026-09-10T13:00:00Z" }),
        row("r1", "КП", "Марат", "pending_review"),
        row("r2", "Смета", "Марат", "pending_review"),
      ],
      NOW,
      ME,
    );
    expect(openingLine(lanes, NOW, "Асхат")).toEqual({ text: "Доброе утро, Асхат. 1 просрочка, 2 на проверке.", tone: "danger" });
  });

  it("a refusal makes the line red, as its ball on the board", () => {
    const lanes = lanesOf([row("d", "Смета", "Ерлан", "declined"), row("r", "КП", "Марат", "pending_review")], NOW, ME);
    expect(openingLine(lanes, NOW, "Асхат")).toEqual({ text: "Доброе утро, Асхат. 1 отказ, 1 на проверке.", tone: "danger" });
  });

  it("greets and says it is quiet otherwise, with the nearest deadline", () => {
    const lanes = lanesOf([row("a", "Отчёт", "Марат", "accepted", { deadline: "2026-09-11T13:00:00Z" })], NOW, ME);
    expect(openingLine(lanes, NOW, "Асхат")).toEqual({
      text: "Доброе утро, Асхат. Пока тихо. 1 задача в работе, ближайший срок сегодня 18:00 (Марат, «Отчёт»).",
      tone: "ok",
    });
  });

  it("D-194: an order untaken since yesterday is not «пока тихо» — the one verdict says it", () => {
    const lanes = lanesOf([row("s", "Тест", "Марат", "sent", { created_at: "2026-09-10T12:40:00Z" })], NOW, ME);
    expect(openingLine(lanes, NOW, "Асхат")).toEqual({ text: "Доброе утро, Асхат. Тест · не принята с вчера 17:40.", tone: "warn" });
  });

  it("D-194: an order to someone whose pushes do not reach is said at once", () => {
    const lanes = lanesOf([row("s", "Тест", "Марат", "sent", { created_at: "2026-09-11T04:25:00Z" })], NOW, ME);
    expect(openingLine(lanes, NOW, "Асхат", new Set(["u-Марат"]))).toEqual({ text: "Доброе утро, Асхат. Марат · уведомления не доходят.", tone: "warn" });
  });

  it("D-194: the quiet line never calls an untaken order «в работе»", () => {
    const lanes = lanesOf(
      [row("a", "Отчёт", "Марат", "accepted"), row("s", "Смета", "Ерлан", "sent", { created_at: "2026-09-11T04:20:00Z" })],
      NOW,
      ME,
    );
    expect(openingLine(lanes, NOW, "Асхат").text).toBe("Доброе утро, Асхат. Пока тихо. 1 задача в работе, 1 ещё не принята, все без срока.");
  });

  it("labels the collapsed work row", () => {
    expect(workRowLabel(1)).toBe("В работе · 1 задача");
    expect(workRowLabel(6)).toBe("В работе · 6 задач");
  });
});

describe("messages of the thread (D-61)", () => {
  const marat = "u-Марат";
  const director = "d";
  const said = (id: string, sender: string, seq: number, content = "Готово, отчёт в папке"): NonNullable<BoardTask["last_message"]> => ({
    id,
    content,
    type: "text",
    sender_id: sender,
    seq,
    created_at: `2026-09-11T04:0${seq}:00Z`,
  });

  it("an employee's last word above the cursor is unread; the director's last word is not", () => {
    const task = row("a", "Отчёт", "Марат", "accepted", { last_message: said("m1", marat, 3), seen_seq: 2 });
    expect(hasUnread(task, ME)).toBe(true);
    expect(laneOf(task, NOW, ME)).toBe("question");
    expect(messageOf(task, ME)).toBe("Готово, отчёт в папке");
    expect(hasUnread({ ...task, seen_seq: 3 }, ME)).toBe(false);
    expect(hasUnread({ ...task, last_message: said("m2", director, 4) }, ME)).toBe(false);
  });

  it("a manager's word counts too; my own never does", () => {
    const dinara = "u-Динара";
    const task = row("a", "Отчёт", "Марат", "accepted", { last_message: said("m1", dinara, 3, "Сроки сдвинулись"), seen_seq: 2 });
    // the sender is neither me nor the assignee — a manager writes in the thread as well (§0 п.6)
    expect(hasUnread(task, ME)).toBe(true);
    expect(messageOf(task, ME)).toBe("Сроки сдвинулись");
    expect(hasUnread({ ...task, last_message: said("m2", ME, 4, "Понял") }, ME)).toBe(false);
    // and the employee reading the same row sees the manager's word as unread too
    expect(hasUnread(task, marat)).toBe(true);
  });

  it("my own message moves my cursor, somebody else's does not", () => {
    const board = [row("a", "Отчёт", "Марат", "accepted", { seen_seq: 1 })];
    const mine = applyMessage(board, { id: "m1", task_id: "a", content: "Жду отчёт", meta: {}, created_at: "2026-09-11T04:02:00Z", type: "text", sender_id: ME, seq: 2 }, ME) as BoardTask[];
    expect(mine[0]!.seen_seq).toBe(2);
    const theirs = applyMessage(mine, { id: "m2", task_id: "a", content: "Готово", meta: {}, created_at: "2026-09-11T04:03:00Z", type: "text", sender_id: marat, seq: 3 }, ME) as BoardTask[];
    expect(theirs[0]!.seen_seq).toBe(2);
    expect(hasUnread(theirs[0]!, ME)).toBe(true);
  });

  it("a plain message over the socket becomes the last word; the director's reply moves the cursor", () => {
    const board = [row("a", "Отчёт", "Марат", "accepted", { seen_seq: 1 })];
    const heard = applyMessage(board, { id: "m1", task_id: "a", content: "Сделал", meta: {}, created_at: "2026-09-11T04:02:00Z", type: "text", sender_id: marat, seq: 2 }, ME) as BoardTask[];
    expect(heard[0]!.last_message?.id).toBe("m1");
    expect(hasUnread(heard[0]!, ME)).toBe(true);
    const replied = applyMessage(heard, { id: "m2", task_id: "a", content: "Ок", meta: {}, created_at: "2026-09-11T04:03:00Z", type: "text", sender_id: director, seq: 3 }, ME) as BoardTask[];
    expect(replied[0]!.last_message?.id).toBe("m2");
    expect(replied[0]!.seen_seq).toBe(3);
    expect(hasUnread(replied[0]!, ME)).toBe(false);
    // a status line is not a word of the thread
    expect(applyMessage(replied, { id: "s", task_id: "a", content: null, meta: { new_status: "done" }, created_at: "2026-09-11T04:04:00Z", type: "status_change", sender_id: marat, seq: 4 }, ME)).toBeNull();
  });

  it("«Прочитал» moves the cursor and nothing else", () => {
    const board = [row("a", "Отчёт", "Марат", "accepted", { last_message: said("m1", marat, 3), seen_seq: 0 })];
    const read = applyRead(board, "a", 3) as BoardTask[];
    expect(read[0]!.seen_seq).toBe(3);
    expect(hasUnread(read[0]!, ME)).toBe(false);
    expect(applyRead(read, "a", 2)).toBeNull();
  });

  it("the assistant quotes an unread message, but not the question twice", () => {
    const before = row("a", "Отчёт", "Марат", "accepted");
    const after = { ...before, last_message: said("m1", marat, 3, "Готово, отчёт в папке на диске") };
    expect(describeChange(before, after, NOW, ME)?.text).toBe("Марат пишет по «Отчёт»: «Готово, отчёт в папке на диске»");
    const asked = { ...before, question: "Какой формат?", question_id: "m9", question_at: "x", last_message: said("m9", marat, 4, "Какой формат?") };
    expect(describeChange(before, asked, NOW, ME)?.text).toBe("Марат спрашивает по «Отчёт»: «Какой формат?»");
  });
});

describe("Пульс manages tasks (D-139)", () => {
  const marat = "u-Марат";
  const report = { id: "m9", content: "Готово, фото в чате", type: "text", sender_id: marat, seq: 5, created_at: "2026-09-11T04:20:00Z" };

  it("work handed in with a report is «на приёмке» — only an open question goes before it", () => {
    const withReport = row("a", "Смета", "Марат", "pending_review", { last_message: report, seen_seq: 2 });
    expect(hasUnread(withReport, ME)).toBe(true);
    expect(laneOf(withReport, NOW, ME)).toBe("review");
    // still a message to the director: the «Сообщения» ball counts it too
    expect(hasMessage(withReport, ME)).toBe(true);
    const asked = row("b", "КП", "Марат", "pending_review", { question: "А печать нужна?", question_id: "m1" });
    expect(laneOf(asked, NOW, ME)).toBe("question");
  });

  it("the greeting tells a question from a message, and counts a report as приёмка", () => {
    const lanes = lanesOf(
      [
        row("q", "КП", "Марат", "accepted", { question: "Когда?", question_id: "m1" }),
        row("w", "Отчёт", "Ерлан", "accepted", { last_message: { ...report, id: "m2", sender_id: "u-Ерлан" }, seen_seq: 0 }),
        row("r", "Смета", "Марат", "pending_review", { last_message: report, seen_seq: 0 }),
      ],
      NOW,
      ME,
    );
    expect(openingLine(lanes, NOW, "Асхат").text).toBe("Доброе утро, Асхат. 1 вопрос, 1 сообщение, 1 на проверке.");
  });

  it("the director's board takes a task held for the morning; anybody else's never does", () => {
    const board = [row("a", "Отчёт", "Марат", "sent")];
    expect(applyTaskChange(board, { id: "night", status: "scheduled" })).toBeNull();
    expect(applyTaskChange(board, { id: "night", status: "scheduled" }, { held: true })).toBe("refetch");
    // held or not, it sits in no lane: nobody has it yet
    expect(laneOf(row("n", "Утром", "Марат", "scheduled"), NOW, ME)).toBeNull();
  });

  it("a tap taken back is said as «Отменено», not as news", () => {
    const handed = row("a", "Смета", "Марат", "pending_review");
    const accepted = { ...handed, status: "done" as const };
    const undone = (id: string) => id === "a";
    expect(describeChanges([accepted], [handed], NOW, ME, undone).map((p) => [p.text, p.kind])).toEqual([["Отменено: «Смета»", "undone"]]);
    // a delete taken back: the row is back — not «новая задача»
    expect(describeChanges([], [handed], NOW, ME, undone).map((p) => p.text)).toEqual(["Отменено: «Смета»"]);
    // without the mark it is what it looks like
    expect(describeChanges([accepted], [handed], NOW, ME).map((p) => p.kind)).toEqual(["handed"]);
  });
});
