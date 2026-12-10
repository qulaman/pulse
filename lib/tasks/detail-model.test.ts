import { describe, expect, it } from "vitest";

import { taskDetailModel } from "./detail-model";
import type { TaskMessage, TaskWithPeople } from "./query-core";

const NOW = new Date("2026-11-20T06:00:00Z");
const DIRECTOR = { role: "director", userId: "u-dir" };
const EMPLOYEE = { role: "employee", userId: "u-emp" };

function task(change: Partial<TaskWithPeople> = {}): TaskWithPeople {
  return {
    id: "t1",
    company_id: "c1",
    author_id: "u-dir",
    assignee_id: "u-emp",
    title: "Забрать арматуру",
    body: null,
    status: "accepted",
    priority: "normal",
    deadline: "2026-11-20T12:00:00Z",
    created_at: "2026-11-19T06:00:00Z",
    updated_at: "2026-11-19T07:00:00Z",
    accepted_at: "2026-11-19T07:00:00Z",
    completed_at: null,
    closed_at: null,
    scheduled_send_at: null,
    source: "typed",
    source_audio_path: null,
    source_transcript: null,
    passed_to: null,
    recurrence_rule_id: null,
    assignee: { full_name: "Ерлан Сапаров" },
    author: { full_name: "Тимур Директоров" },
    ...change,
  } as TaskWithPeople;
}

let seq = 0;
function message(change: Partial<TaskMessage>): TaskMessage {
  seq += 1;
  return {
    id: `m${seq}`,
    task_id: "t1",
    company_id: "c1",
    sender_id: "u-emp",
    seq,
    type: "text",
    content: null,
    file_path: null,
    meta: {},
    created_at: `2026-11-20T0${Math.min(seq, 5)}:00:00Z`,
    sender: { full_name: "Ерлан Сапаров" },
    ...change,
  } as TaskMessage;
}

describe("the task's own screen, derived (D-87)", () => {
  it("the director sees the employee's open question as his move", () => {
    const messages = [message({ content: "Брать 12-ю или 14-ю?", meta: { is_question: true } })];
    const model = taskDetailModel(task(), messages, DIRECTOR, NOW, undefined);
    expect(model.isDirector).toBe(true);
    expect(model.mine).toBe(false);
    expect(model.question).toBe("Брать 12-ю или 14-ю?");
    expect(model.reason).toBe("question");
    // a question keeps the stage: the word is the state, not the queue's
    expect(model.word).not.toBe("");
    // his own order: only who does it, no «Поручил» to himself (D-187)
    expect(model.from).toBeNull();
    expect(model.to).toBe("Ерлан Сапаров");
    expect(model.talk).toBe(1);
  });

  it("the assignee reads their own order: who gave it, their own question waits", () => {
    const messages = [message({ content: "Брать 12-ю?", meta: { is_question: true } })];
    const model = taskDetailModel(task(), messages, EMPLOYEE, NOW, 0);
    expect(model.mine).toBe(true);
    expect(model.from).toBe("Тимур Директоров");
    expect(model.to).toBeNull();
    expect(model.reason).toBeNull();
    expect(model.myQuestion).toBe("Брать 12-ю?");
  });

  it("an order given by a manager shows both people to the director (D-187)", () => {
    const model = taskDetailModel(task({ author_id: "u-man", author: { full_name: "Асхат Менеджеров" } } as Partial<TaskWithPeople>), [], DIRECTOR, NOW, undefined);
    expect(model.from).toBe("Асхат Менеджеров");
    expect(model.to).toBe("Ерлан Сапаров");
  });

  it("the deadline capsule: the director moves it while the work is not handed in (D-187)", () => {
    expect(taskDetailModel(task(), [], DIRECTOR, NOW, undefined).deadlineMove).toBe("extend");
    expect(taskDetailModel(task({ deadline: null }), [], DIRECTOR, NOW, undefined).deadlineMove).toBe("extend");
    expect(taskDetailModel(task({ status: "scheduled" }), [], DIRECTOR, NOW, undefined).deadlineMove).toBe("extend");
    // a request for time is answered by the same sheet
    const asked = [message({ type: "system", content: "Просит срок", meta: { time_request: true, proposed_deadline: "2026-11-21T05:00:00Z" } })];
    expect(taskDetailModel(task(), asked, DIRECTOR, NOW, undefined).deadlineMove).toBe("retime");
    for (const status of ["pending_review", "done", "revoked", "declined"] as const) {
      expect(taskDetailModel(task({ status, closed_at: "2026-11-20T05:00:00Z" }), [], DIRECTOR, NOW, undefined).deadlineMove).toBeNull();
    }
  });

  it("the deadline capsule: the assignee asks for time, only on work in hand with a deadline (D-187)", () => {
    expect(taskDetailModel(task(), [], EMPLOYEE, NOW, 0).deadlineMove).toBe("ask");
    expect(taskDetailModel(task({ deadline: null }), [], EMPLOYEE, NOW, 0).deadlineMove).toBeNull();
    expect(taskDetailModel(task({ status: "pending_review" }), [], EMPLOYEE, NOW, 0).deadlineMove).toBeNull();
    // a manager reading a subordinate's task only reads
    expect(taskDetailModel(task(), [], { role: "manager", userId: "u-man" }, NOW, undefined).deadlineMove).toBeNull();
  });

  it("a deadline moved since the assignee last read the task is news (D-187)", () => {
    const moved = message({
      type: "system",
      sender_id: "u-dir",
      content: "Срок перенесён раньше: до 20.11 17:00",
      meta: { deadline_changed: true, old_deadline: "2026-11-21T12:00:00+00:00", new_deadline: "2026-11-20T12:00:00+00:00" },
    });
    const messages = [message({ content: "ok" }), moved];
    expect(taskDetailModel(task(), messages, EMPLOYEE, NOW, moved.seq - 1).deadlineNews).toEqual({ from: "2026-11-21T12:00:00+00:00" });
    expect(taskDetailModel(task(), messages, EMPLOYEE, NOW, moved.seq).deadlineNews).toBeNull();
    // the cursor not known yet — no news yet; the director never gets it
    expect(taskDetailModel(task(), messages, EMPLOYEE, NOW, undefined).deadlineNews).toBeNull();
    expect(taskDetailModel(task(), messages, DIRECTOR, NOW, 0).deadlineNews).toBeNull();
  });

  it("the other side's word waits for the reader until the cursor is known", () => {
    const messages = [message({ sender_id: "u-dir", content: "Фото в тред", sender: { full_name: "Тимур Директоров" } })];
    expect(taskDetailModel(task(), messages, EMPLOYEE, NOW, undefined).waiting).toBeNull();
    const seen = taskDetailModel(task(), messages, EMPLOYEE, NOW, 0).waiting;
    expect(seen?.message.content).toBe("Фото в тред");
    expect(seen?.unread).toBe(true);
    // a closed task is not in hand: nothing waits
    expect(taskDetailModel(task({ status: "done", closed_at: "2026-11-20T05:00:00Z" }), messages, EMPLOYEE, NOW, 0).waiting).toBeNull();
  });

  it("a late task in work is the director's «overdue», in red", () => {
    const model = taskDetailModel(task({ deadline: "2026-11-19T12:00:00Z" }), [], DIRECTOR, NOW, undefined);
    expect(model.overdue).toBe(true);
    expect(model.reason).toBe("overdue");
    expect(model.tone).toBe("danger");
  });

  it("a refusal is history for the employee, still the director's move", () => {
    const declined = task({ status: "declined", closed_at: "2026-11-20T04:00:00Z" });
    const messages = [message({ content: "Занят срочным", meta: { decline_reason: true } })];
    expect(taskDetailModel(declined, messages, EMPLOYEE, NOW, 0).closed).toBe(true);
    const forDirector = taskDetailModel(declined, messages, DIRECTOR, NOW, undefined);
    expect(forDirector.closed).toBe(false);
    expect(forDirector.declineReason).toBe("Занят срочным");
    expect(forDirector.reason).toBe("declined");
  });

  it("a recall after a refusal keeps when it was refused (D-142)", () => {
    const messages = [message({ content: "Не ко мне", meta: { decline_reason: true }, created_at: "2026-11-20T03:00:00Z" })];
    const model = taskDetailModel(task({ status: "revoked", closed_at: "2026-11-20T05:00:00Z" }), messages, DIRECTOR, NOW, undefined);
    expect(model.declinedAt).toBe("2026-11-20T03:00:00Z");
  });

  it("urgent without a time; spoken only when the words differ from the title", () => {
    const urgent = task({ deadline: null, priority: "high", source_transcript: "Забрать арматуру" });
    const model = taskDetailModel(urgent, [], DIRECTOR, NOW, undefined);
    expect(model.urgentNow).toBe(true);
    expect(model.spoken).toBe(false);
    expect(taskDetailModel(task({ source_transcript: "Ерлан, забери арматуру со склада" }), [], DIRECTOR, NOW, undefined).spoken).toBe(true);
  });

  it("status lines and system notes are not the conversation", () => {
    const messages = [message({ type: "status_change", meta: { new_status: "accepted" } }), message({ type: "system" }), message({ content: "ok" })];
    expect(taskDetailModel(task(), messages, DIRECTOR, NOW, undefined).talk).toBe(1);
  });
});

describe("the tone of a new task on its screen", () => {
  it("the director: grey while fresh, amber after half an hour or at once when pushes do not reach", () => {
    const fresh = task({ status: "sent", created_at: "2026-11-20T05:50:00Z" });
    expect(taskDetailModel(fresh, [], DIRECTOR, NOW, undefined).tone).toBe("muted");
    expect(taskDetailModel(fresh, [], DIRECTOR, NOW, undefined, { noPush: new Set(["u-emp"]) }).tone).toBe("warn");
    expect(taskDetailModel(task({ status: "sent" }), [], DIRECTOR, NOW, undefined).tone).toBe("warn");
    // the holder: a new task is their move, in its own colour — and a return in its own
    expect(taskDetailModel(fresh, [], EMPLOYEE, NOW, 0).tone).toBe("fresh");
    expect(taskDetailModel(task({ status: "rework" }), [], EMPLOYEE, NOW, 0).tone).toBe("redo");
    expect(taskDetailModel(task({ status: "rework" }), [], DIRECTOR, NOW, undefined).tone).toBe("redo");
    // handed in: grey for whoever did the work, amber for whoever checks it
    expect(taskDetailModel(task({ status: "pending_review" }), [], EMPLOYEE, NOW, 0).tone).toBe("muted");
    expect(taskDetailModel(task({ status: "pending_review" }), [], DIRECTOR, NOW, undefined).tone).toBe("warn");
  });
});

describe("departments on the task's own screen (D-222, D-223)", () => {
  const HEAD = { role: "manager", userId: "u-head" };
  // the head runs «sales» and the people under it
  const branch = { people: new Set(["u-emp"]), departments: new Set(["sales"]) };
  const toHead = (change: Partial<TaskWithPeople> = {}) =>
    task({ assignee_id: "u-head", assignee: { full_name: "Марат Оспанов" }, status: "sent", ...change } as Partial<TaskWithPeople>);
  const ofDepartment = (change: Partial<TaskWithPeople> = {}) =>
    task({ department_id: "sales", author_id: "u-head", author: { full_name: "Марат Оспанов" }, ...change } as Partial<TaskWithPeople>);

  it("the director's order to a head: «Принял / Делегировать / Не могу»", () => {
    const model = taskDetailModel(toHead(), [], HEAD, NOW, 0, { reach: branch });
    expect(model.mine).toBe(true);
    expect(model.runs).toBe(false);
    expect(model.holderKeys).toBe("head");
    expect(model.doing).toBeNull();
    // the head's own director's order says the director as before, no «от …»
    expect(model.fromWords).toBeNull();
    // in work too, while nobody does it for him
    expect(taskDetailModel(toHead({ status: "accepted" }), [], HEAD, NOW, 0, { reach: branch }).holderKeys).toBe("head");
  });

  it("a head with nobody under them keeps the employee's keys", () => {
    expect(taskDetailModel(toHead(), [], HEAD, NOW, 0, { reach: { people: new Set(), departments: new Set(["sales"]) } }).holderKeys).toBe("employee");
  });

  it("passed down: «делает Ерлан» with the subtask's stage, no keys, no request for time", () => {
    const delegate = { id: "sub", status: "accepted" as const, assignee: { full_name: "Ерлан Сапаров" } };
    const model = taskDetailModel(toHead({ status: "accepted" }), [], HEAD, NOW, 0, { reach: branch, delegate });
    expect(model.holderKeys).toBeNull();
    expect(model.doing).toEqual({ id: "sub", name: "Ерлан Сапаров", stage: "в работе", status: "accepted" });
    expect(model.deadlineMove).toBeNull();
    // still in its «Отменить» window: no id yet, the row stands all the same
    const pending = taskDetailModel(toHead(), [], HEAD, NOW, 0, { reach: branch, delegate: { id: null, status: "sent", assignee: { full_name: "Ерлан Сапаров" } } });
    expect(pending.doing?.stage).toBe("поручено");
    expect(pending.holderKeys).toBeNull();
  });

  it("the director reads a passed-down task: «Марат · делает Ерлан»", () => {
    const delegate = { id: "sub", status: "pending_review" as const, assignee: { full_name: "Ерлан Сапаров" } };
    const model = taskDetailModel(toHead({ status: "accepted" }), [], DIRECTOR, NOW, undefined, { delegate });
    expect(model.runs).toBe(true);
    expect(model.to).toBe("Марат Оспанов");
    expect(model.doing?.name).toBe("Ерлан Сапаров");
    expect(model.doing?.stage).toBe("на проверке");
  });

  it("«Делегирована» (D-269): the director reads the step with the holder's name, the holder as his own move", () => {
    const handed = { id: "sub", status: "pending_review" as const, assignee: { full_name: "Ерлан Сапаров" } };
    const above = taskDetailModel(toHead({ status: "accepted" }), [], DIRECTOR, NOW, undefined, { delegate: handed });
    expect(above.word).toBe("Делегирована");
    expect(above.tone).toBe("relay");
    expect(above.relay).toMatchObject({ step: "handed", reader: "above", detail: "Ерлан · сдано · проверяет Марат" });
    const holder = taskDetailModel(toHead({ status: "accepted" }), [], HEAD, NOW, 0, { reach: branch, delegate: handed });
    expect(holder.word).toBe("Делегирована");
    expect(holder.tone).toBe("warn");
    expect(holder.relay?.detail).toBe("Ерлан · сдано · ждёт вашей проверки");
    // late is red for everybody
    const late = taskDetailModel(toHead({ status: "accepted", deadline: "2026-11-19T12:00:00Z" }), [], DIRECTOR, NOW, undefined, { delegate: { ...handed, status: "accepted" } });
    expect([late.word, late.tone, late.relay?.detail]).toEqual(["Делегирована", "danger", "Ерлан · в работе"]);
    // the order handed in is out of the holder's hands: its own status speaks
    expect(taskDetailModel(toHead({ status: "pending_review" }), [], DIRECTOR, NOW, undefined, { delegate: handed }).relay).toBeNull();
  });

  it("the doer's own subtask, looking up (D-269, table 1.2)", () => {
    const sub = (change: Partial<TaskWithPeople>) => ofDepartment({ delegated_from: "parent", completed_at: "2026-11-20T04:00:00Z", ...change } as Partial<TaskWithPeople>);
    // handed in: whoever runs it checks it
    const handed = taskDetailModel(sub({ status: "pending_review" }), [], EMPLOYEE, NOW, 0);
    expect([handed.word, handed.tone]).toEqual(["Ждёт проверки руководителя", "muted"]);
    // the head accepted it, the director checks the order: not closed, no keys, the steps under «На проверке»
    const review = taskDetailModel(sub({ status: "done", closed_at: "2026-11-20T05:00:00Z", above_status: "pending_review", above_lane: "director" } as Partial<TaskWithPeople>), [], EMPLOYEE, NOW, 0);
    expect([review.word, review.tone, review.closed, review.holderKeys]).toEqual(["Ждёт проверки директора", "muted", false, null]);
    expect(review.above).toEqual({ kind: "review", by: "director" });
    expect(review.handoffs.map((step) => step.text)).toEqual(["Принято · Марат", "Проверяет директор"]);
    // the director sent the order back
    const back = taskDetailModel(sub({ status: "done", closed_at: "2026-11-20T05:00:00Z", above_status: "rework", above_lane: "director" } as Partial<TaskWithPeople>), [], EMPLOYEE, NOW, 0);
    expect([back.word, back.tone, back.closed]).toEqual(["Возвращена на доработку", "redo", false]);
    // the chain settled: «Готово»
    const settled = taskDetailModel(sub({ status: "done", closed_at: "2026-11-20T05:00:00Z", above_status: null, above_lane: null } as Partial<TaskWithPeople>), [], EMPLOYEE, NOW, 0);
    expect([settled.above, settled.closed]).toEqual([null, true]);
  });

  it("the subtask for the person doing it: an order «от Марата» with the employee's keys", () => {
    const subtask = ofDepartment({ status: "sent", delegated_from: "parent" } as Partial<TaskWithPeople>);
    const model = taskDetailModel(subtask, [], EMPLOYEE, NOW, 0);
    expect(model.fromWords).toBe("от Марата");
    expect(model.holderKeys).toBe("employee");
    expect(model.runs).toBe(false);
  });

  it("the head runs the department's task: the director's keys, the deadline, the review", () => {
    const handed = ofDepartment({ status: "pending_review", completed_at: "2026-11-20T05:00:00Z", delegated_from: "parent" } as Partial<TaskWithPeople>);
    const model = taskDetailModel(handed, [], HEAD, NOW, undefined, { reach: branch });
    expect(model.runs).toBe(true);
    expect(model.reason).toBe("review");
    expect(model.holderKeys).toBeNull();
    expect(taskDetailModel(ofDepartment(), [], HEAD, NOW, undefined, { reach: branch }).deadlineMove).toBe("extend");
  });

  it("the director reads a department's task as «Марат → Ерлан» and may run it", () => {
    const model = taskDetailModel(ofDepartment(), [], DIRECTOR, NOW, undefined);
    expect(model.runs).toBe(true);
    expect(model.from).toBe("Марат Оспанов");
    expect(model.to).toBe("Ерлан Сапаров");
  });

  it("the head opening the director's order to their person only reads it", () => {
    const model = taskDetailModel(task({ status: "pending_review" }), [], HEAD, NOW, undefined, { reach: branch });
    expect(model.runs).toBe(false);
    expect(model.reason).toBeNull();
    expect(model.holderKeys).toBeNull();
    expect(model.deadlineMove).toBeNull();
  });

  it("the report of the person who did it stands over «Принять» on the head's task", () => {
    const report = message({ sender_id: "u-emp", content: "Готово, КП в треде", meta: { report: true, from_task: "sub" }, created_at: "2026-11-20T05:00:00Z" });
    const handed = toHead({ status: "pending_review", completed_at: "2026-11-20T05:00:00Z" });
    expect(taskDetailModel(handed, [report], DIRECTOR, NOW, undefined).upReport?.content).toBe("Готово, КП в треде");
    // the head waiting for the director reads it in the thread; an own report is not «from below»
    expect(taskDetailModel(handed, [report], HEAD, NOW, 0, { reach: branch }).upReport).toBeNull();
    const own = message({ sender_id: "u-head", content: "Сделал", meta: { report: true }, created_at: "2026-11-20T05:00:00Z" });
    expect(taskDetailModel(handed, [own], DIRECTOR, NOW, undefined).upReport).toBeNull();
  });
});

describe("the task belongs to its department (D-222)", () => {
  const HEAD = { role: "manager", userId: "u-head" };
  const reach = { people: new Set(["u-emp"]), departments: new Set(["sales"]) };

  it("a former head's order is the department's: the head runs it", () => {
    const model = taskDetailModel(task({ department_id: "sales", author_id: "u-old", status: "pending_review" } as Partial<TaskWithPeople>), [], HEAD, NOW, undefined, { reach });
    expect(model.runs).toBe(true);
    expect(model.reason).toBe("review");
  });

  it("the department above gave the head's person a task: the head only reads it", () => {
    const model = taskDetailModel(task({ department_id: "top", author_id: "u-top", status: "pending_review" } as Partial<TaskWithPeople>), [], HEAD, NOW, undefined, { reach });
    expect(model.runs).toBe(false);
    expect(model.reason).toBeNull();
  });
});

describe("nobody accepts their own work (D-222)", () => {
  const HEAD = { role: "manager", userId: "u-head" };
  const reach = { people: new Set(["u-emp"]), departments: new Set(["sales"]) };

  it("a head's own task of their own department: the holder's keys, no decision of theirs", () => {
    const own = task({ department_id: "sales", author_id: "u-top", assignee_id: "u-head", assignee: { full_name: "Марат Оспанов" }, status: "pending_review" } as Partial<TaskWithPeople>);
    const model = taskDetailModel(own, [], HEAD, NOW, 0, { reach });
    expect(model.runs).toBe(false);
    expect(model.reason).toBeNull();
    expect(model.mine).toBe(true);
    const fresh = taskDetailModel({ ...own, status: "sent" }, [], HEAD, NOW, 0, { reach });
    expect(fresh.holderKeys).toBe("head");
    expect(fresh.deadlineMove).toBe("ask");
  });
});
