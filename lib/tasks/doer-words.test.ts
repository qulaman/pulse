import { describe, expect, it } from "vitest";

import { doerStatus } from "./department";
import { laneFigures, workWords } from "./department-lines";
import { wordAuthorOf } from "./handoffs";
import { oneCardPerWork } from "./head-view";
import { directorBylineParts, setCompanyDepartments } from "./issued";
import { directorScreen, employeeScreen, firstLookOf, lookChosen, lookOnFreshRead, reviewTitleOf, type ListTask } from "./overview";
import type { DeskReason } from "./reasons";
import { revokeWords, TEXT, type TaskStatus } from "./status-text";
import { systemWords } from "./thread";

const NOW = new Date("2026-12-01T06:00:00Z");

function task(id: string, status: TaskStatus, more: Partial<ListTask> & { delegated_from?: string | null } = {}): ListTask & { delegated_from?: string | null } {
  return {
    id,
    status,
    deadline: null,
    priority: "normal",
    created_at: "2026-12-01T04:00:00Z",
    title: id,
    body: null,
    assignee_id: `u-${id}`,
    assignee: { full_name: "Фёдор Ивлев" },
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    updated_at: "2026-12-01T04:00:00Z",
    scheduled_send_at: null,
    ...more,
  };
}

describe("a task passed down is at the stage of the one who does it (D-194)", () => {
  it("the head took it, his person has not: «не принята»; taken below — in work; handed back — its own", () => {
    expect(doerStatus({ status: "accepted" }, { status: "sent" })).toBe("sent");
    expect(doerStatus({ status: "accepted" }, { status: "accepted" })).toBe("accepted");
    expect(doerStatus({ status: "accepted" }, { status: "pending_review" })).toBe("accepted");
    expect(doerStatus({ status: "sent" }, { status: "accepted" })).toBe("accepted");
    expect(doerStatus({ status: "pending_review" }, { status: "sent" })).toBe("pending_review");
    expect(doerStatus({ status: "accepted" }, null)).toBe("accepted");
  });

  it("the department's line counts it as the card says it: «1 не принята · от вас»", () => {
    const order = { id: "o", status: "accepted" };
    expect(workWords(undefined, laneFigures([order]))).toBe("1 в работе · от вас");
    expect(workWords(undefined, laneFigures([order], new Map([["o", { status: "sent" as TaskStatus }]])))).toBe("1 не принята · от вас");
    expect(workWords(undefined, laneFigures([order], new Map([["o", { status: "accepted" as TaskStatus }]])))).toBe("1 в работе · от вас");
  });

  it("the director's screen: not «Всё идёт по плану» while the person below has not taken it", () => {
    const order = task("o", "accepted", { accepted_at: "2026-12-01T04:10:00Z" });
    expect(directorScreen([order], new Map(), NOW).eyebrow).toBe("Всё идёт по плану");
    const said = directorScreen([order], new Map(), NOW, { doers: new Map([["o", { status: "sent" as TaskStatus }]]) });
    expect(said.eyebrow).toBe("Ждём ответа");
    expect(said.segments.map((segment) => segment.key)).toEqual(["unseen"]);
  });
});

describe("the words never say «нет» over cards on the screen (D-222, D-224, D-236)", () => {
  const none = new Map<string, DeskReason>();

  it("only the director's order to the head's person, seen: counted calmly, not «Открытых задач нет»", () => {
    const fromDirector = task("d", "sent");
    expect(directorScreen([], none, NOW).label).toBe("Открытых задач нет");
    const said = directorScreen([], none, NOW, { seen: [fromDirector] });
    expect(said.value).toBe(1);
    expect(said.label).toBe("задача у команды");
    expect(said.detail).toBe("ещё не принята · решений не ждут");
  });

  it("work handed in that somebody else decides (the group's own head, the one standing in): open, not his move", () => {
    const handedIn = task("r", "pending_review");
    const said = directorScreen([handedIn], none, NOW);
    expect(said.eyebrow).toBe("Ждём ответа");
    expect(said.value).toBe(1);
    expect(said.detail).toBe("решений от вас не ждут");
    expect(said.segments.map((segment) => `${segment.count} ${segment.label}`)).toEqual(["1 на решении у другого"]);
  });

  it("what calls the reader still leads", () => {
    const handedIn = task("r", "pending_review");
    expect(directorScreen([handedIn], new Map([["r", "review"]]), NOW, { seen: [task("d", "sent")] }).eyebrow).toBe("Ваш ход");
  });
});

describe("one work, one card on a head's «Отдел» (D-234)", () => {
  const top = { id: "top", delegated_from: null };
  const sub = { id: "sub", delegated_from: "top" };
  const deeper = { id: "deeper", delegated_from: "sub" };
  const alone = { id: "alone", delegated_from: "elsewhere" };

  it("the subtask of a task in the list goes, down the chain; one whose task is not here stays", () => {
    expect(oneCardPerWork([top, sub, deeper, alone], () => false).map((row) => row.id)).toEqual(["top", "alone"]);
  });

  it("a subtask that calls the reader stands with his keys", () => {
    expect(oneCardPerWork([top, sub], (id) => id === "sub").map((row) => row.id)).toEqual(["top", "sub"]);
  });

  it("nothing to fold: the same array", () => {
    const rows = [top, alone];
    expect(oneCardPerWork(rows, () => false)).toBe(rows);
  });
});

describe("the people of a card", () => {
  const order = { department_id: "alfa", author_id: "u-ostap", author: { full_name: "Остап Громов" }, assignee: { full_name: "Глеб Соколов" } };

  it("the reader's own order on his «Отдел» names only its holder; another head's names its giver", () => {
    expect(directorBylineParts(order, null, null, null, "u-ostap")).toBeNull();
    expect(directorBylineParts(order, null, null, null, "u-prokhor")).toEqual({ before: "Остап →", holder: "Глеб", after: null });
  });

  it("a last word is signed by who wrote it, never by the holder over the doer's report (D-223)", () => {
    const held = { assignee_id: "u-ostap", assignee: { full_name: "Остап Громов" } };
    const doers = [{ assignee_id: "u-fedor", assignee: { full_name: "Фёдор Ивлев" } }];
    expect(wordAuthorOf({ sender_id: "u-fedor" }, held, "u-dir", doers)).toBe("Фёдор Ивлев");
    expect(wordAuthorOf({ sender_id: "u-fedor", sender: { full_name: "Фёдор Ивлев" } }, held, "u-dir")).toBe("Фёдор Ивлев");
    expect(wordAuthorOf({ sender_id: "u-ostap" }, held, "u-dir")).toBe("Остап Громов");
    expect(wordAuthorOf({ sender_id: "u-dir" }, held, "u-dir")).toBe("Вы");
    expect(wordAuthorOf({ sender_id: "u-who" }, held, "u-dir")).toBe("Сотрудник");
  });
});

describe("the words of who decides (D-222)", () => {
  it("«Отозвать» of a head offers no «Удалить»", () => {
    expect(revokeWords(true)).toBe(TEXT.revokeConfirm);
    expect(revokeWords(false)).toBe("Отозвать задачу? Исполнитель увидит, что она отозвана, а задача останется в истории");
  });

  it("a copy's old line: a head's «Передать» names who passed it; a reassign names the one who had it as that (D-226)", () => {
    // «Передать» of a head: X is the one who passed it
    expect(systemWords("Передана от Остап Громов", { passed_from: "t-old", from_assignee_id: "u-ostap", passed_by: "u-ostap" })).toBe("Передал Остап Громов");
    // «Переназначить» (task_handover): X is the one who refused it, not the one who passed it
    expect(systemWords("Передана от Глеб Соколов", { passed_from: "t-old", from_assignee_id: "u-gleb" })).toBe("Передана. Прежний исполнитель — Глеб Соколов");
    expect(systemWords("Передана от Глеб Соколов")).toBe("Передана. Прежний исполнитель — Глеб Соколов");
    // the lines the database writes now stay as written
    expect(systemWords("Передал Остап", { passed_from: "t-old", from_assignee_id: "u-gleb" })).toBe("Передал Остап");
    expect(systemWords("Передана: Ерлан")).toBe("Передана: Ерлан");
    expect(systemWords(null)).toBe("Изменение");
  });

  it("the person's «Дела»: who checks the work handed in", () => {
    setCompanyDepartments([{ id: "alfa", head_id: "u-ostap", parent_id: null }]);
    const mine = task("m", "pending_review", { department_id: "alfa", assignee_id: "u-fedor" });
    const director = task("d", "pending_review", { department_id: null, assignee_id: "u-fedor" });
    expect(reviewTitleOf([mine])).toBe("На проверке у руководителя");
    expect(reviewTitleOf([director])).toBe("На проверке у директора");
    expect(reviewTitleOf([mine, director])).toBe("На проверке");
    expect(employeeScreen([mine], NOW).detail).toBe("руководитель посмотрит и закроет");
    expect(employeeScreen([director], NOW).detail).toBe("директор посмотрит и закроет");
    expect(employeeScreen([mine, task("w", "accepted", { department_id: "alfa", assignee_id: "u-fedor" })], NOW).detail).toBe("из них 1 на проверке у руководителя");
    // the head's own task goes up to the director, not to himself
    expect(reviewTitleOf([task("h", "pending_review", { department_id: "alfa", assignee_id: "u-ostap" })])).toBe("На проверке у директора");
    setCompanyDepartments(null);
  });

  it("handed in with a date on its card: the foot says the dates are not the person's, not «Сроков нет»", () => {
    const handed = task("m", "pending_review", { deadline: "2026-12-03T12:00:00Z" });
    expect(employeeScreen([handed], NOW).rest).toBe("Ваших сроков нет — сданное ждёт проверки");
    expect(employeeScreen([task("n", "pending_review")], NOW).rest).toBeUndefined();
  });
});

describe("the first look is decided again by the first fresh read (D-173, D-127)", () => {
  it("built on the phone's copy: the fresh read with a new order opens «Новые»", () => {
    const look = firstLookOf<"new" | "working">("working", false);
    expect(look.tab).toBe("working");
    // still the copy: nothing moves
    expect(lookOnFreshRead(look, false, "new")).toBe(look);
    const fresh = lookOnFreshRead(look, true, "new");
    expect(fresh.tab).toBe("new");
    expect(fresh.settled).toBe(true);
    // once: later reads do not move it again
    expect(lookOnFreshRead(fresh, true, "working")).toBe(fresh);
  });

  it("the person's own pick stays: the fresh read does not take it away", () => {
    const picked = lookChosen(firstLookOf<"new" | "working">("working", false), "working");
    expect(lookOnFreshRead(picked, true, "new").tab).toBe("working");
  });

  it("a first look made on a fresh read already is final", () => {
    const look = firstLookOf<"yours" | "working">("yours", true);
    expect(lookOnFreshRead(look, true, "working")).toBe(look);
  });
});
