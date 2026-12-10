import { describe, expect, it } from "vitest";

import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";
import type { BoardTask } from "./board";
import type { EtherPost } from "./ether";
import { emptyLanes, whoOf } from "./board";
import {
  describeForEmployee,
  employeeOpening,
  employeeEvents,
  employeeFace,
  employeeLoad,
  employeeWaiting,
  etherEvents,
  onTimeStreak,
  otherSideOf,
  reasonOf,
  reportPhrase,
  tasksBallCount,
  unreadTitle,
  waitingTasksLine,
  weightiest,
  writerOf,
} from "./employee";

/** 2026-09-11 09:30 Aqtobe (UTC+5) — тот же час, что и в board.test.ts */
const NOW = new Date("2026-09-11T04:30:00Z");
const ME = "u-1";
const BOSS = "d";

let serial = 0;
function row(status: TaskStatus, extra: Partial<BoardTask> = {}): BoardTask {
  serial += 1;
  const base: TaskWithPeople = {
    id: `t-${serial}`,
    company_id: "c",
    author_id: BOSS,
    assignee_id: ME,
    body: null,
    closed_at: null,
    completed_at: null,
    accepted_at: null,
    created_at: "2026-09-11T04:25:00Z",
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
    title: "Задача",
    updated_at: "2026-09-11T04:25:00Z",
    assignee: { full_name: "Марат Оспанов" },
    author: { full_name: "Директор" },
  };
  return { ...base, question: null, question_id: null, question_at: null, decline_reason: null, last_message: null, seen_seq: 0, ...extra };
}

const word = (id: string, seq: number, sender = BOSS) => ({ id, content: "Как дела?", type: "text", sender_id: sender, seq, created_at: NOW.toISOString() });
const SOON = "2026-09-11T05:10:00Z"; // in 40 minutes
const LATER = "2026-09-11T09:00:00Z";

describe("employeeLoad — что лицо держит в покое (D-110)", () => {
  it("пусто — свободен, спит", () => {
    expect(employeeLoad([], NOW, ME)).toEqual({ rest: "free", carry: 0, hot: false });
    expect(employeeFace("free", false)).toBe("sleeping");
    expect(employeeFace("free", true)).toBe("happy");
  });

  it("задачи в работе — не спит, держит стопку", () => {
    const load = employeeLoad([row("accepted"), row("accepted"), row("pending_review")], NOW, ME);
    expect(load).toEqual({ rest: "working", carry: 2, hot: false });
    expect(employeeFace(load.rest, false)).toBe("working");
  });

  it("всё сдано — ждёт приёмки с песочными часами", () => {
    expect(employeeLoad([row("pending_review")], NOW, ME).rest).toBe("review");
    expect(employeeFace("review", false)).toBe("awaiting");
  });

  it("новое или доработка важнее всего — зовёт", () => {
    expect(employeeLoad([row("accepted", { deadline: SOON }), row("sent")], NOW, ME).rest).toBe("todo");
    expect(employeeLoad([row("rework")], NOW, ME).rest).toBe("todo");
  });

  it("срок в пределах часа — паника, верхняя карточка стопки горит", () => {
    const load = employeeLoad([row("accepted", { deadline: SOON }), row("accepted")], NOW, ME);
    expect(load).toEqual({ rest: "deadline", carry: 2, hot: true });
  });

  it("непрочитанное слово директора — нервничает; свой открытый вопрос — нет", () => {
    expect(employeeLoad([row("accepted", { last_message: word("m1", 3), seen_seq: 2 })], NOW, ME).rest).toBe("unread");
    expect(employeeLoad([row("accepted", { question: "А когда?" })], NOW, ME).rest).toBe("working");
  });

  it("закрытые строки в кэше не считаются", () => {
    expect(employeeLoad([row("done"), row("revoked"), row("declined")], NOW, ME).rest).toBe("free");
  });

  it("тап по лицу ведёт к делу, если в руках есть дела (D-167); без дел — шарики", () => {
    expect(reasonOf("todo")).toBe("tasks");
    expect(reasonOf("deadline")).toBe("tasks");
    expect(reasonOf("report")).toBe("tasks");
    expect(reasonOf("working")).toBe("tasks");
    expect(reasonOf("unread")).toBe("messages");
    expect(reasonOf("review")).toBeNull();
    expect(reasonOf("free")).toBeNull();
  });
});

describe("employeeLoad — отчёт за день зовёт с ask_from (D-167)", () => {
  it("несданный отчёт вечером — зовёт, как новое поручение", () => {
    expect(employeeLoad([], NOW, ME, true, true).rest).toBe("report");
    expect(employeeFace("report", false)).toBe("calling");
    expect(employeeLoad([row("accepted"), row("pending_review")], NOW, ME, true, true)).toEqual({ rest: "report", carry: 1, hot: false });
  });

  it("новое, горящий срок и слово директора — важнее отчёта", () => {
    expect(employeeLoad([row("sent")], NOW, ME, true, true).rest).toBe("todo");
    expect(employeeLoad([row("accepted", { deadline: SOON })], NOW, ME, true, true).rest).toBe("deadline");
    expect(employeeLoad([row("accepted", { last_message: word("m1", 3), seen_seq: 2 })], NOW, ME, true, true).rest).toBe("unread");
  });

  it("выключенный телеграф не зовёт и про отчёт", () => {
    expect(employeeLoad([], NOW, ME, false, true).rest).toBe("free");
    expect(employeeLoad([row("accepted")], NOW, ME, false, true).rest).toBe("working");
  });

  it("без просьбы об отчёте всё как прежде", () => {
    expect(employeeLoad([row("accepted")], NOW, ME, true, false).rest).toBe("working");
    expect(employeeLoad([], NOW, ME).rest).toBe("free");
  });
});

describe("tasksBallCount — одно число «Дел» (D-173)", () => {
  const PAST = "2026-09-11T03:00:00Z"; // an hour and a half ago

  it("считает новые, доработки и просроченные в работе — как значок вкладки", () => {
    const day = [
      row("sent"),
      row("rework"),
      row("accepted", { deadline: PAST }),
      row("accepted", { deadline: LATER }),
      row("accepted"),
      row("pending_review", { deadline: PAST }),
    ];
    expect(tasksBallCount(day, NOW)).toBe(3);
  });

  it("дела в работе в срок и на проверке — не число: ход не за человеком", () => {
    expect(tasksBallCount([row("accepted", { deadline: SOON }), row("pending_review")], NOW)).toBe(0);
  });

  it("только поручения: отчёт за день числа не меняет, как и значок вкладки", () => {
    expect(tasksBallCount([row("sent")], NOW)).toBe(1);
    expect(tasksBallCount([], NOW)).toBe(0);
  });
});

describe("employeeOpening — первое в списке называет задачу (D-173)", () => {
  const lanesWith = (rows: BoardTask[], overdue: BoardTask[] = []) => ({ ...emptyLanes(), work: rows, overdue });

  it("одна просроченная — «1 задача просрочена», не «1 просрочена»", () => {
    const late = row("accepted", { deadline: "2026-09-11T03:00:00Z" });
    expect(employeeOpening(lanesWith([], [late]), NOW, "Ерлан").text).toMatch(/Ерлан\. 1 задача просрочена\.$/);
  });

  it("доработка первой — с существительным, в нужном числе", () => {
    expect(employeeOpening(lanesWith([row("rework")]), NOW, "Ерлан").text).toMatch(/1 задача на доработке\.$/);
    expect(employeeOpening(lanesWith([row("rework"), row("rework")]), NOW, "Ерлан").text).toMatch(/2 задачи на доработке\.$/);
    const late = [1, 2, 3, 4, 5].map(() => row("accepted", { deadline: "2026-09-11T03:00:00Z" }));
    expect(employeeOpening(lanesWith([row("rework")], late), NOW, "Ерлан").text).toMatch(/1 задача на доработке, 5 просрочено\.$/);
  });

  it("за новой задачей остальные — без повтора существительного", () => {
    const late = row("accepted", { deadline: "2026-09-11T03:00:00Z" });
    expect(employeeOpening(lanesWith([row("sent"), row("rework")], [late]), NOW, "Ерлан").text).toMatch(
      /1 новая задача, 1 на доработке, 1 просрочена\.$/,
    );
  });
});

describe("employeeWaiting — что ждёт ответа человека (D-167)", () => {
  const none = { unread: [], unacked: 0, invites: [] };
  // 2026-09-11 09:30 Aqtobe; the planning meeting at 11:30 the same day
  const today = { title: "Планёрка", startsAt: "2026-09-11T06:30:00Z" };

  it("ничего не ждёт — фразы нет", () => {
    expect(employeeWaiting(none, NOW)).toBeNull();
  });

  it("одно — названо, глагол в единственном числе", () => {
    expect(employeeWaiting({ ...none, unread: [{ title: "Пропуска на склад" }] }, NOW)).toEqual({
      text: "Ждёт вас: сообщение директора по «Пропуска на склад».",
      tone: "warn",
    });
    expect(employeeWaiting({ ...none, unacked: 1 }, NOW)).toEqual({ text: "Ждёт вас: новое объявление.", tone: "warn" });
    expect(employeeWaiting({ ...none, invites: [today] }, NOW)).toEqual({
      text: "Ждёт вас: приглашение на «Планёрка» в 11:30.",
      tone: "warn",
    });
  });

  it("всё вместе — через запятую и «и», без названий, о первом из них", () => {
    const phrase = employeeWaiting({ unread: [{ title: "Пропуска" }], unacked: 1, invites: [today] }, NOW);
    expect(phrase?.text).toBe("Ждут вас: сообщение директора, новое объявление и приглашение на встречу в 11:30.");
    expect(phrase?.tone).toBe("warn");
  });

  it("несколько одного рода — считаются, склонения верные", () => {
    expect(employeeWaiting({ ...none, unread: [{ title: "А" }, { title: "Б" }] }, NOW)?.text).toBe("Ждут вас: 2 сообщения директора.");
    expect(employeeWaiting({ ...none, unread: Array.from({ length: 5 }, () => ({ title: "А" })) }, NOW)?.text).toBe("Ждут вас: 5 сообщений директора.");
    expect(employeeWaiting({ ...none, unacked: 2 }, NOW)?.text).toBe("Ждут вас: 2 новых объявления.");
    expect(employeeWaiting({ ...none, unacked: 5 }, NOW)?.text).toBe("Ждут вас: 5 новых объявлений.");
    expect(employeeWaiting({ ...none, unacked: 21 }, NOW)?.text).toBe("Ждут вас: 21 новое объявление.");
    expect(employeeWaiting({ ...none, invites: [today, today, today] }, NOW)?.text).toBe("Ждут вас: 3 приглашения на встречи.");
  });

  it("время приглашения — коротко: сегодня, завтра, другой день; длинное название обрезано по слову", () => {
    const tomorrow = { title: "Планёрка", startsAt: "2026-09-12T04:00:00Z" };
    expect(employeeWaiting({ ...none, invites: [tomorrow] }, NOW)?.text).toBe("Ждёт вас: приглашение на «Планёрка» завтра в 9:00.");
    const later = { title: "Разбор квартала", startsAt: "2026-09-15T09:00:00Z" };
    expect(employeeWaiting({ ...none, invites: [later] }, NOW)?.text).toBe("Ждёт вас: приглашение на «Разбор квартала» вт в 14:00.");
    const long = employeeWaiting({ ...none, unread: [{ title: "Подготовить пропуска на склад для новой бригады монтажников" }] }, NOW);
    expect(long?.text).toBe("Ждёт вас: сообщение директора по «Подготовить пропуска на склад для…».");
  });
});

describe("reportPhrase — вечерняя строка об отчёте (D-167)", () => {
  it("до ask_from и после сдачи — молчит", () => {
    expect(reportPhrase(undefined)).toBeNull();
    expect(reportPhrase({ asking: false, oneTap: true })).toBeNull();
  });
  it("не сдан — говорит; в день с задачами подсказывает одну кнопку", () => {
    expect(reportPhrase({ asking: true, oneTap: false })).toEqual({ text: "Отчёт за день ещё не сдан.", tone: "warn" });
    expect(reportPhrase({ asking: true, oneTap: true })?.text).toBe("Отчёт за день ещё не сдан — в «Делах» он сдаётся одной кнопкой.");
  });
});

describe("employeeLoad без телеграфа (settings.mascot_telegraph = false, D-133)", () => {
  const SOON = new Date(NOW.getTime() + 20 * 60_000).toISOString();
  it("не зовёт, не паникует и не нервничает — лицо показывает только то, что в руках", () => {
    expect(employeeLoad([row("sent")], NOW, ME, false).rest).toBe("free");
    expect(employeeLoad([row("accepted", { deadline: SOON })], NOW, ME, false).rest).toBe("working");
    expect(employeeLoad([row("pending_review", { last_message: word("m9", 3), seen_seq: 2 })], NOW, ME, false).rest).toBe("review");
  });
  it("горячая стопка в руках остаётся фактом", () => {
    expect(employeeLoad([row("accepted", { deadline: SOON })], NOW, ME, false).hot).toBe(true);
  });
});

describe("employeeEvents — что только что случилось (D-110)", () => {
  const events = (before: BoardTask[], after: BoardTask[]) => employeeEvents(before, after, ME);

  it("новая задача прилетела", () => {
    const task = row("sent");
    expect(events([], [task])).toEqual(["arrived"]);
  });

  it("свои кнопки: Принял, Не могу, Сдать", () => {
    const task = row("sent");
    expect(events([task], [{ ...task, status: "accepted" }])).toEqual(["accepted"]);
    expect(events([task], [{ ...task, status: "declined" }])).toEqual(["declined"]);
    expect(events([{ ...task, status: "accepted" }], [{ ...task, status: "pending_review" }])).toEqual(["handed"]);
  });

  it("«Сдать» после доработки — только бросок, без второго «Принял»", () => {
    const task = row("rework");
    expect(events([task], [{ ...task, status: "accepted" }])).toEqual([]);
    expect(events([{ ...task, status: "accepted" }], [{ ...task, status: "pending_review" }])).toEqual(["handed"]);
  });

  it("решения директора: принял, вернул, отозвал, настоял", () => {
    const task = row("pending_review");
    expect(events([task], [{ ...task, status: "done" }])).toEqual(["approved"]);
    expect(events([task], [{ ...task, status: "rework" }])).toEqual(["rework"]);
    expect(events([task], [{ ...task, status: "revoked" }])).toEqual(["revoked"]);
    const declined = row("declined");
    expect(events([declined], [{ ...declined, status: "sent" }])).toEqual(["insisted"]);
  });

  it("дело удалили — рассыпалась, как при отзыве (tasks/020)", () => {
    const task = row("accepted");
    const other = row("sent");
    expect(events([task, other], [other])).toEqual(["gone"]);
    expect(events([row("rework")], [])).toEqual(["gone"]);
    expect(weightiest(["gone", "arrived"])).toBe("gone");
    expect(weightiest(["revoked", "gone"])).toBe("revoked");
  });

  it("закрытая строка пропала из кэша — не событие", () => {
    for (const status of ["done", "revoked", "declined", "pending_review"] as const) {
      expect(events([row(status)], [])).toEqual([]);
    }
  });

  it("откат оптимистичного тапа — не событие", () => {
    const task = row("accepted");
    expect(events([task], [{ ...task, status: "sent" }])).toEqual([]);
  });

  it("Уточнить — поднимает руку", () => {
    const task = row("sent");
    expect(events([task], [{ ...task, question: "А адрес?" }])).toEqual(["asked"]);
  });

  it("срок отодвинули или сняли — облегчение; приблизили — без сценки", () => {
    const task = row("accepted", { deadline: SOON });
    expect(events([task], [{ ...task, deadline: LATER }])).toEqual(["moved"]);
    expect(events([task], [{ ...task, deadline: null }])).toEqual(["moved"]);
    expect(events([{ ...task, deadline: LATER }], [{ ...task, deadline: SOON }])).toEqual([]);
  });

  it("слово директора пришло, «Прочитал» — прочитано", () => {
    const task = row("accepted", { last_message: word("m1", 3), seen_seq: 3 });
    const fresh = { ...task, last_message: word("m2", 4) };
    expect(events([task], [fresh])).toEqual(["message"]);
    expect(events([fresh], [{ ...fresh, seen_seq: 4 }])).toEqual(["read"]);
  });

  it("свой ответ в переписке закрывает непрочитанное — тоже «прочитано»", () => {
    const task = row("accepted", { last_message: word("m1", 3), seen_seq: 2 });
    expect(events([task], [{ ...task, last_message: word("m2", 4, ME) }])).toEqual(["read"]);
  });

  it("перезапрос той же доски — ни одного события", () => {
    const task = row("accepted", { last_message: word("m1", 3), seen_seq: 3 });
    expect(events([task], [{ ...task }])).toEqual([]);
  });

  it("из пачки играет самое весомое", () => {
    expect(weightiest(["read", "arrived", "accepted"])).toBe("arrived");
    expect(weightiest(["message", "approved"])).toBe("approved");
    expect(weightiest([])).toBeNull();
  });
});

describe("etherEvents", () => {
  const post = (id: string, author: string, acks: string[] = []): EtherPost => ({
    id,
    transcript: "Завтра субботник",
    author_id: author,
    author: { full_name: "Директор" },
    acks: acks.map((user_id) => ({ user_id, user: null })),
  });

  it("новое объявление директора — слушает; своё — нет", () => {
    expect(etherEvents([], [post("a", BOSS)], ME)).toEqual(["announced"]);
    expect(etherEvents([], [post("a", ME)], ME)).toEqual([]);
  });

  it("«Ознакомился» — своя отметка; чужая — не событие", () => {
    expect(etherEvents([post("a", BOSS)], [post("a", BOSS, [ME])], ME)).toEqual(["acked"]);
    expect(etherEvents([post("a", BOSS)], [post("a", BOSS, ["x"])], ME)).toEqual([]);
  });
});

describe("onTimeStreak — N подряд в срок", () => {
  const closed = (completed: string, deadline: string | null, closedAt: string) =>
    row("done", { completed_at: completed, deadline, closed_at: closedAt });

  it("считает с последней закрытой до первой сданной с опозданием", () => {
    const tasks = [
      closed("2026-09-10T05:00:00Z", "2026-09-10T06:00:00Z", "2026-09-10T07:00:00Z"),
      closed("2026-09-09T05:00:00Z", "2026-09-09T06:00:00Z", "2026-09-09T07:00:00Z"),
      closed("2026-09-08T08:00:00Z", "2026-09-08T06:00:00Z", "2026-09-08T09:00:00Z"), // late
      closed("2026-09-07T05:00:00Z", "2026-09-07T06:00:00Z", "2026-09-07T07:00:00Z"),
    ];
    expect(onTimeStreak(tasks)).toBe(2);
  });

  it("без срока — не считается и не рвёт серию; открытые не считаются", () => {
    const tasks = [
      closed("2026-09-10T05:00:00Z", null, "2026-09-10T08:00:00Z"),
      closed("2026-09-10T05:00:00Z", "2026-09-10T06:00:00Z", "2026-09-10T07:00:00Z"),
      row("pending_review", { completed_at: "2026-09-11T01:00:00Z", deadline: "2026-09-11T00:00:00Z" }),
    ];
    expect(onTimeStreak(tasks)).toBe(1);
  });

  it("сдал вовремя, а директор принял позже срока — всё равно в срок", () => {
    expect(onTimeStreak([closed("2026-09-10T05:00:00Z", "2026-09-10T06:00:00Z", "2026-09-10T12:00:00Z")])).toBe(1);
  });
});

describe("employeeOpening — new cases (D-167)", () => {
  it("everything on review is not «дел нет»", () => {
    const lanes = { ...emptyLanes(), review: [row("pending_review"), row("pending_review")] };
    expect(employeeOpening(lanes, NOW, "Ерлан").text).toContain("Всё сдано, на проверке у директора — 2.");
  });
  it("nothing on hand is the one empty phrase; with the report still to hand in, no «я позову»", () => {
    expect(employeeOpening(emptyLanes(), NOW, "Ерлан").text).toMatch(/ Дел нет. Придёт задача — я позову.$/);
    const pending = employeeOpening(emptyLanes(), NOW, "Ерлан", { reportPending: true }).text;
    expect(pending).toMatch(/ Дел нет.$/);
    expect(pending).not.toContain("позову");
  });
  it("over the open «Дела» card that says it, the band only greets (said once)", () => {
    const hello = employeeOpening(emptyLanes(), NOW, "Ерлан", { tasksOpen: true }).text;
    expect(hello).not.toContain("Дел нет");
    expect(hello).toMatch(/Ерлан.$/);
    const review = { ...emptyLanes(), review: [row("pending_review")] };
    expect(employeeOpening(review, NOW, "Ерлан", { tasksOpen: true }).text).toBe(hello);
    // orders in work are still said over their cards
    const work = { ...emptyLanes(), work: [row("accepted")] };
    expect(employeeOpening(work, NOW, "Ерлан", { tasksOpen: true }).text).toContain("1 задача в работе");
  });
});

describe("waitingTasksLine — the secretary's orders at rest (D-173, D-87)", () => {
  it("counts what the «Дела» ball counts and names the overdue ones", () => {
    const past = new Date(NOW.getTime() - 60 * 60_000).toISOString();
    const later = new Date(NOW.getTime() + 60 * 60_000).toISOString();
    const tasks = [row("sent"), row("rework", { deadline: later }), row("accepted", { deadline: past }), row("accepted"), row("pending_review", { deadline: past })];
    expect(tasksBallCount(tasks, NOW)).toBe(3);
    expect(waitingTasksLine(tasks, NOW)).toEqual({ text: "3 задачи ждут вас · 1 просрочена", tone: "danger" });
    expect(waitingTasksLine([row("sent")], NOW)).toEqual({ text: "1 задача ждёт вас", tone: "warn" });
    expect(waitingTasksLine(Array.from({ length: 5 }, () => row("rework")), NOW)?.text).toBe("5 задач ждут вас");
    expect(waitingTasksLine([row("accepted"), row("pending_review")], NOW)).toBeNull();
  });
});

describe("describeForEmployee", () => {
  it("слово директора помечено как сообщение — мысль открывает «Сообщения»", () => {
    const task = row("accepted", { last_message: word("m1", 3), seen_seq: 3 });
    const phrase = describeForEmployee(task, { ...task, last_message: word("m2", 4) }, ME);
    expect(phrase?.message).toBe(true);
  });
});

describe("a head's Лента (D-222, D-224)", () => {
  const lanesWith = (rows: BoardTask[]) => ({ ...emptyLanes(), work: rows });

  it("the decisions waiting for the head come first in the greeting", () => {
    expect(employeeOpening(lanesWith([]), NOW, "Марат", { decisions: 2 }).text).toMatch(/Марат\. 2 задачи ждут вашего решения\.$/);
    expect(employeeOpening(lanesWith([row("sent")]), NOW, "Марат", { decisions: 1 }).text).toMatch(/1 задача ждёт вашего решения, 1 новая задача\.$/);
  });

  it("a decision waiting makes the face call, as an order to accept does", () => {
    expect(employeeLoad([], NOW, ME, true, false, 1).rest).toBe("todo");
    expect(employeeLoad([], NOW, ME, false, false, 1).rest).toBe("free");
  });

  it("a department's order is moved by its head: the phrase says so, the title stays as it was", () => {
    const task = row("pending_review", { department_id: "sales", title: "Письмо директору" });
    expect(describeForEmployee(task, { ...task, status: "rework" }, ME)?.text).toBe("Руководитель вернул «Письмо директору» на доработку");
    const own = row("pending_review", { department_id: null, title: "Письмо" });
    expect(describeForEmployee(own, { ...own, status: "done" }, ME)?.text).toBe("Директор принял «Письмо»");
  });

  it("all handed in to the head: «на проверке у руководителя»", () => {
    const handed = row("pending_review", { department_id: "sales" });
    expect(employeeOpening(lanesWith([handed]), NOW, "Ерлан").text).toMatch(/на проверке у руководителя — 1\.$/);
  });
});

describe("the chain above the doer's accepted work (D-269)", () => {
  const accepted = (extra: Partial<BoardTask> = {}) =>
    row("done", { department_id: "sales", title: "Склад", above_status: "pending_review", above_lane: "director", ...extra });

  it("the head accepting is said as before; the order above moving is said in the chain's words", () => {
    const handed = row("pending_review", { department_id: "sales", title: "Склад" });
    expect(describeForEmployee(handed, accepted({ id: handed.id }), ME)?.text).toBe("Руководитель принял «Склад»");
    const waiting = accepted();
    expect(describeForEmployee(waiting, { ...waiting, above_status: "rework" }, ME)).toEqual({ text: "Возвращена на доработку: «Склад»", tone: "warn" });
    expect(describeForEmployee(waiting, { ...waiting, above_status: null }, ME)).toEqual({ text: "Готово: «Склад»", tone: "ok" });
    expect(describeForEmployee(waiting, { ...waiting, above_status: "done" }, ME)?.text).toBe("Готово: «Склад»");
    // a head above checks it, then the director: the stage moved, it is said
    const atHead = accepted({ above_lane: "head" });
    expect(describeForEmployee(atHead, { ...atHead, above_lane: "director" }, ME)?.text).toBe("Ждёт проверки директора: «Склад»");
  });

  it("nothing moved above: no news (a row read again, a returned order taken back in hand)", () => {
    const waiting = accepted();
    expect(describeForEmployee(waiting, { ...waiting, updated_at: "2026-09-11T05:00:00Z" }, ME)).toBeNull();
    const back = accepted({ above_status: "rework" });
    expect(describeForEmployee(back, { ...back, above_status: "accepted" }, ME)).toBeNull();
  });

  it("the chain closing above is the face's «approved»; the head's acceptance is one already", () => {
    const waiting = accepted();
    expect(employeeEvents([waiting], [{ ...waiting, above_status: null }], ME)).toEqual(["approved"]);
    expect(employeeEvents([waiting], [{ ...waiting, above_status: "rework" }], ME)).toEqual([]);
    const handed = row("pending_review", { department_id: "sales" });
    expect(employeeEvents([handed], [accepted({ id: handed.id })], ME)).toEqual(["approved"]);
  });

  it("accepted work waiting above keeps the face waiting, not free", () => {
    expect(employeeLoad([accepted()], NOW, ME).rest).toBe("review");
    expect(employeeLoad([accepted({ above_status: "rework" })], NOW, ME).rest).toBe("review");
    expect(employeeLoad([accepted({ above_status: null })], NOW, ME).rest).toBe("free");
  });
});

describe("the head over the unread words: «Слово директора» only for the giver's word", () => {
  const HEAD = "u-head";
  const DOER = "u-doer";
  // a director's order to me; a head's order to me; the head's own order to a doer, the doer's report unread
  const fromBoss = () => row("accepted", { last_message: word("m1", 3) });
  const fromHead = () => row("accepted", { author_id: HEAD, author: { full_name: "Нина Руководитель" }, department_id: "dep", last_message: word("m2", 4, HEAD) });
  const report = (sender?: { full_name: string }) =>
    row("accepted", {
      author_id: ME,
      author: { full_name: "Марат Оспанов" },
      assignee_id: DOER,
      assignee: { full_name: "Айгуль Сеитова" },
      department_id: "dep",
      last_message: { ...word("m3", 5, DOER), ...(sender ? { sender } : {}) },
    });

  it("every unread word is the giver's — «Слово директора», «Слово руководителя» on a department's orders", () => {
    expect(unreadTitle([fromBoss()], ME)).toBe("Слово директора");
    expect(unreadTitle([fromBoss(), fromBoss()], ME)).toBe("Слово директора");
    expect(unreadTitle([fromHead()], ME)).toBe("Слово руководителя");
    expect(writerOf(fromBoss(), ME)).toBe("Директор");
  });

  it("a doer's report on my own order is not the director's word — «Новые сообщения», named by its writer", () => {
    expect(unreadTitle([report()], ME)).toBe("Новые сообщения");
    expect(unreadTitle([fromBoss(), report()], ME)).toBe("Новые сообщения");
    expect(writerOf(report({ full_name: "Айгуль Сеитова" }), ME)).toBe(whoOf({ assignee: { full_name: "Айгуль Сеитова" } }));
    // a word over the socket carries no name: the doer's own comes from the row
    expect(writerOf(report(), ME)).toBe(whoOf({ assignee: { full_name: "Айгуль Сеитова" } }));
    expect(writerOf(report(), ME)).not.toBe(otherSideOf(report()));
  });

  it("a colleague's word in the giver's thread is not the giver's word either", () => {
    const colleague = row("accepted", { last_message: { ...word("m4", 6, "u-other"), sender: { full_name: "Ерлан Сапаров" } } });
    expect(unreadTitle([colleague], ME)).toBe("Новые сообщения");
    expect(writerOf(colleague, ME)).toBe(whoOf({ assignee: { full_name: "Ерлан Сапаров" } }));
    expect(writerOf(row("accepted", { last_message: word("m5", 7, "u-other") }), ME)).toBe("Сотрудник");
    expect(unreadTitle([], ME)).toBe("Новые сообщения");
  });
});
