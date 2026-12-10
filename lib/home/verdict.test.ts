import { describe, expect, it } from "vitest";

import { focusOf } from "./focus";
import { stageOf } from "./stage";
import { clockOf } from "./countdown";
import { checksLine, closedWords, employeeVerdict, leadPiece, newsTone, soonWords, splitNews } from "./verdict";

const M = 60_000;
const H = 60 * M;

describe("employeeVerdict — the order of the line is the order of the cards", () => {
  it("a new order leads the line when it is the main deed, the late one keeps its red beside it", () => {
    const verdict = employeeVerdict({ line: "1 новая задача, 1 на доработке, 1 просрочена", tone: "danger", lead: "fresh" });
    expect(verdict.parts).toEqual([
      { text: "1 новая задача", tone: "fresh" },
      { text: "1 просрочена", tone: "danger" },
    ]);
    expect(verdict.rest).toBe("1 на доработке");
    // the light of the day is the loudest thing said, whichever piece is first
    expect(verdict.tone).toBe("danger");
  });
  it("a return leads when it is the main deed", () => {
    const verdict = employeeVerdict({ line: "1 задача на доработке, 2 просрочены", tone: "danger", lead: "rework" });
    expect(verdict.parts.map((part) => part.text)).toEqual(["1 задача на доработке", "2 просрочены"]);
    expect(verdict.parts.map((part) => part.tone)).toEqual(["redo", "danger"]);
  });
  it("a late order leads when nothing waits for a first tap", () => {
    const verdict = employeeVerdict({ line: "1 задача просрочена", tone: "danger", lead: "overdue" });
    expect(verdict).toEqual({ parts: [{ text: "1 задача просрочена", tone: "danger" }], rest: null, tone: "danger" });
  });
  it("with no piece of the main deed in the line the loudest goes first", () => {
    const verdict = employeeVerdict({ line: "1 новая задача, 1 на доработке, 1 просрочена", tone: "danger", lead: null });
    expect(verdict.parts.map((part) => part.text)).toEqual(["1 просрочена", "1 новая задача"]);
  });
  it("the first piece is the one of the deed `focusOf` puts on top — for any mix of what calls", () => {
    const now = new Date("2026-12-07T06:00:00Z");
    const at = (hours: number) => new Date(now.getTime() + hours * H).toISOString();
    const row = (id: string, status: "sent" | "rework" | "accepted", deadline: string | null) => ({ id, status, deadline, created_at: at(-30) });
    const fresh = row("new", "sent", at(4));
    const back = row("back", "rework", at(26));
    const late = row("late", "accepted", at(-2));
    const words = { new: "1 новая задача", back: "1 на доработке", late: "1 просрочена" };
    for (const rows of [[fresh, back, late], [fresh, late], [back, late], [late], [fresh], [back]]) {
      // the opening line names what calls in its own order: new, returned, late
      const line = rows.map((item) => words[item.id as keyof typeof words]).join(", ");
      const focus = focusOf(rows, now);
      const lead = leadPiece(focus?.kind ?? null, focus?.task ? stageOf(focus.task, now) : null);
      const verdict = employeeVerdict({ line, tone: rows.includes(late) ? "danger" : "warn", lead });
      expect(verdict.parts[0].text).toBe(words[focus!.task!.id as keyof typeof words]);
      // each piece in the colour of its stage, wherever it stands: red late, blue new, orange returned
      for (const part of [...verdict.parts]) expect(part.tone).toBe(part.text.includes("просроч") ? "danger" : part.text.includes("нов") ? "fresh" : "redo");
    }
  });
  it("a calm line is green in every piece", () => {
    expect(employeeVerdict({ line: "2 задачи в работе, нового нет", tone: "ok", lead: null })).toEqual({
      parts: [
        { text: "2 задачи в работе", tone: "ok" },
        { text: "нового нет", tone: "ok" },
      ],
      rest: null,
      tone: "ok",
    });
    expect(employeeVerdict({ line: "Отчёт за день ещё не сдан", tone: "warn", lead: null }).parts).toEqual([{ text: "Отчёт за день ещё не сдан", tone: "warn" }]);
    expect(employeeVerdict({ line: "", tone: "ok", lead: null })).toEqual({ parts: [], rest: null, tone: "ok" });
  });
});

describe("employeeVerdict — a deadline hours away is said when nothing is louder", () => {
  it("amber and about the deadline instead of green «в работе, нового нет»", () => {
    const verdict = employeeVerdict({ line: "2 задачи в работе, нового нет", tone: "ok", lead: "soon", soonLeftMs: [2 * H + 14 * M] });
    expect(verdict).toEqual({ parts: [{ text: "Срок через 2 ч", tone: "warn" }], rest: null, tone: "warn" });
  });
  it("several close deadlines: the nearest in the line, the others counted under it", () => {
    expect(employeeVerdict({ line: "3 задачи в работе, нового нет", tone: "ok", lead: "soon", soonLeftMs: [40 * M + 30_000, 2 * H, 2.5 * H] })).toEqual({
      parts: [{ text: "Срок через 40 мин", tone: "warn" }],
      rest: "2 срока близко",
      tone: "warn",
    });
  });
  it("something louder keeps the line: the deadline is on its card", () => {
    const verdict = employeeVerdict({ line: "1 новая задача", tone: "warn", lead: "fresh", soonLeftMs: [2 * H] });
    expect(verdict.parts).toEqual([{ text: "1 новая задача", tone: "fresh" }]);
    // the light of the day is the first piece's while nothing is late
    expect(verdict.tone).toBe("fresh");
    expect(employeeVerdict({ line: "1 задача на доработке", tone: "warn", lead: "rework" }).tone).toBe("redo");
  });
  it("the news of an order has the colour of the stage it brought: a new one blue, a return orange", () => {
    expect(newsTone({ tone: "warn" }, "sent")).toBe("fresh");
    expect(newsTone({ tone: "warn" }, "rework")).toBe("redo");
    // the director insists after a refusal: the order is in work again — his words stay amber
    expect(newsTone({ tone: "warn" }, "accepted")).toBe("warn");
    // a message is a message, whatever the stage of its order
    expect(newsTone({ tone: "warn", message: true }, "sent")).toBe("warn");
    expect(newsTone({ tone: "danger" }, "sent")).toBe("danger");
    expect(newsTone({ tone: "ok" }, "rework")).toBe("ok");
  });
  it("no close deadline — the calm line stays green", () => {
    expect(employeeVerdict({ line: "2 задачи в работе, нового нет", tone: "ok", lead: null, soonLeftMs: [] }).tone).toBe("ok");
  });
});

describe("employeeVerdict — a closed day says so", () => {
  it("«Всё сдано · 4 из 4» in green when the line has nothing else to say", () => {
    expect(employeeVerdict({ line: "", tone: "ok", lead: null, closed: { done: 4, total: 4 } })).toEqual({ parts: [{ text: "Всё сдано · 4 из 4", tone: "ok" }], rest: null, tone: "ok" });
    expect(closedWords(1, 1)).toBe("Всё сдано · 1 из 1");
  });
  it("anything the line does say stands over it: the evening's report, an order that calls", () => {
    expect(employeeVerdict({ line: "Отчёт за день ещё не сдан", tone: "warn", lead: null, closed: { done: 2, total: 2 } }).parts).toEqual([{ text: "Отчёт за день ещё не сдан", tone: "warn" }]);
    expect(employeeVerdict({ line: "1 новая задача", tone: "warn", lead: "fresh", closed: { done: 2, total: 2 } }).parts[0].text).toBe("1 новая задача");
  });
  it("a day that is not closed keeps the greeting alone", () => {
    expect(employeeVerdict({ line: "", tone: "ok", lead: null, closed: null }).parts).toEqual([]);
  });
});

describe("soonWords — whole hours, then the minutes of the last hour in figures", () => {
  it("hours rounded down, the last hour in figures", () => {
    expect(soonWords(23 * H + 59 * M)).toBe("Срок через 23 ч");
    expect(soonWords(2 * H + 14 * M)).toBe("Срок через 2 ч");
    expect(soonWords(H + 30_000)).toBe("Срок через 1 ч");
    expect(soonWords(59 * M + 30_000)).toBe("Срок через 59 мин");
    expect(soonWords(8 * M + 30_000)).toBe("Срок через 8 мин");
    expect(soonWords(7 * M + 59_000)).toBe("Срок через 7 мин");
    expect(soonWords(10_000)).toBe("Срок через 1 мин");
  });
  it("written at a mark, it names the minute the card shows for the stretch ahead", () => {
    // the screen wakes at 50:00 sharp; the card reads «49 мин» a second later and for the whole minute
    expect(soonWords(50 * M)).toBe("Срок через 49 мин");
    expect(soonWords(8 * M)).toBe("Срок через 7 мин");
    expect(soonWords(H)).toBe("Срок через 59 мин");
    expect(soonWords(2 * H)).toBe("Срок через 1 ч");
    expect(soonWords(M)).toBe("Срок через 1 мин");
  });
  it("the minutes are the ones the card's own figures show a second on", () => {
    for (const left of [59 * M + 59_000, 50 * M, 42 * M + 30_000, 10 * M, 9 * M + 55_400, 8 * M, 2 * M]) {
      expect(soonWords(left)).toBe(`Срок через ${clockOf(left - 1_000).big}`);
    }
  });
});

describe("leadPiece — which piece the main deed belongs to", () => {
  it("by the deed's kind, and for work in hand by its stage", () => {
    expect(leadPiece("accept", "waiting")).toBe("fresh");
    expect(leadPiece("redo", "rework")).toBe("rework");
    expect(leadPiece("finish", "overdue")).toBe("overdue");
    expect(leadPiece("finish", "soon")).toBe("soon");
    expect(leadPiece("finish", "working")).toBeNull();
    expect(leadPiece("report", null)).toBeNull();
    expect(leadPiece(null, null)).toBeNull();
  });
});

describe("splitNews — what happened in large type, what it is about under it", () => {
  const title = "«Заказать каски и жилеты на объект»";
  it("the news itself is never the word that gets cut", () => {
    expect(splitNews(`Срок ${title} перенесён`, title)).toEqual({ text: "Срок перенесён", quote: "Заказать каски и жилеты на объект" });
    expect(splitNews(`Директор вернул ${title} на доработку`, title)).toEqual({ text: "Директор вернул на доработку", quote: "Заказать каски и жилеты на объект" });
    expect(splitNews(`Руководитель принял ${title}`, title)).toEqual({ text: "Руководитель принял", quote: "Заказать каски и жилеты на объект" });
    expect(splitNews(`Новая задача: ${title}`, title)).toEqual({ text: "Новая задача", quote: "Заказать каски и жилеты на объект" });
    expect(splitNews(`Директор настаивает: ${title}`, title)).toEqual({ text: "Директор настаивает", quote: "Заказать каски и жилеты на объект" });
  });
  it("somebody's words after the colon are the quiet line", () => {
    expect(splitNews(`Директор пишет по ${title}: «Сколько человек будет?»`, title)).toEqual({ text: "Директор пишет", quote: "«Сколько человек будет?»" });
  });
  it("a phrase without the title stays whole", () => {
    expect(splitNews("Что-то случилось", title)).toEqual({ text: "Что-то случилось", quote: null });
    expect(splitNews("Что-то случилось", "")).toEqual({ text: "Что-то случилось", quote: null });
  });
});

describe("checksLine — work waiting for somebody else's check (D-269)", () => {
  it("one is said in its own words, several counted, both kinds in figures side by side", () => {
    expect(checksLine(["head"])).toEqual([{ text: "Ждёт проверки руководителя", tone: "muted" }]);
    expect(checksLine(["director", "director"])).toEqual([{ text: "2 ждут проверки директора", tone: "muted" }]);
    expect(checksLine(["director", "head", "head"])).toEqual([{ text: "3 ждут проверки", tone: "muted" }]);
    expect(checksLine(["returned"])).toEqual([{ text: "Возвращена на доработку", tone: "redo" }]);
    expect(checksLine(["director", "returned"])).toEqual([
      { text: "1 ждёт проверки директора", tone: "muted" },
      { text: "1 возвращена на доработку", tone: "redo" },
    ]);
    expect(checksLine([])).toEqual([]);
  });

  it("with nothing in hand the line says them — never the greeting alone; under a closed day, quietly", () => {
    const checks = checksLine(["director", "returned"]);
    expect(employeeVerdict({ line: "", tone: "ok", lead: null, checks })).toEqual({ parts: checks, rest: null, tone: "muted" });
    expect(employeeVerdict({ line: "", tone: "ok", lead: null, checks, holds: 1 }).rest).toBe("1 возвращена на доработку");
    expect(employeeVerdict({ line: "", tone: "ok", lead: null, closed: { done: 2, total: 2 }, checks }).rest).toBe("1 ждёт проверки директора, 1 возвращена на доработку");
    // something that calls is said first; the checks are the cards' to say then
    expect(employeeVerdict({ line: "1 новая задача", tone: "warn", lead: "fresh", checks }).parts.map((part) => part.text)).toEqual(["1 новая задача"]);
  });
});
