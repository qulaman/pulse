import { describe, expect, it } from "vitest";

import { focusOf } from "./focus";
import { stageOf } from "./stage";
import { employeeVerdict, leadPiece, soonWords, splitNews } from "./verdict";

const M = 60_000;
const H = 60 * M;

describe("employeeVerdict — the order of the line is the order of the cards", () => {
  it("a new order leads the line when it is the main deed, the late one keeps its red beside it", () => {
    const verdict = employeeVerdict({ line: "1 новая задача, 1 на доработке, 1 просрочена", tone: "danger", lead: "fresh" });
    expect(verdict.parts).toEqual([
      { text: "1 новая задача", tone: "warn" },
      { text: "1 просрочена", tone: "danger" },
    ]);
    expect(verdict.rest).toBe("1 на доработке");
    // the light of the day is the loudest thing said, whichever piece is first
    expect(verdict.tone).toBe("danger");
  });
  it("a return leads when it is the main deed", () => {
    const verdict = employeeVerdict({ line: "1 задача на доработке, 2 просрочены", tone: "danger", lead: "rework" });
    expect(verdict.parts.map((part) => part.text)).toEqual(["1 задача на доработке", "2 просрочены"]);
    expect(verdict.parts.map((part) => part.tone)).toEqual(["warn", "danger"]);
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
      // red is red wherever it stands
      for (const part of [...verdict.parts]) expect(part.tone).toBe(part.text.includes("просроч") ? "danger" : "warn");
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

describe("employeeVerdict — a deadline inside a day is said when nothing is louder", () => {
  it("amber and about the deadline instead of green «в работе, нового нет»", () => {
    const verdict = employeeVerdict({ line: "2 задачи в работе, нового нет", tone: "ok", lead: "soon", soonLeftMs: [2 * H + 14 * M] });
    expect(verdict).toEqual({ parts: [{ text: "Срок через 2 ч", tone: "warn" }], rest: null, tone: "warn" });
  });
  it("several close deadlines: the nearest in the line, the others counted under it", () => {
    expect(employeeVerdict({ line: "3 задачи в работе, нового нет", tone: "ok", lead: "soon", soonLeftMs: [40 * M, 5 * H, 20 * H] })).toEqual({
      parts: [{ text: "Срок меньше чем через час", tone: "warn" }],
      rest: "2 срока близко",
      tone: "warn",
    });
  });
  it("something louder keeps the line: the deadline is on its card", () => {
    const verdict = employeeVerdict({ line: "1 новая задача", tone: "warn", lead: "fresh", soonLeftMs: [2 * H] });
    expect(verdict.parts).toEqual([{ text: "1 новая задача", tone: "warn" }]);
  });
  it("no close deadline — the calm line stays green", () => {
    expect(employeeVerdict({ line: "2 задачи в работе, нового нет", tone: "ok", lead: null, soonLeftMs: [] }).tone).toBe("ok");
  });
});

describe("soonWords — whole hours, so the large line stands for an hour", () => {
  it("hours rounded down, the last hour in words", () => {
    expect(soonWords(23 * H + 59 * M)).toBe("Срок через 23 ч");
    expect(soonWords(2 * H + 14 * M)).toBe("Срок через 2 ч");
    expect(soonWords(H)).toBe("Срок через 1 ч");
    expect(soonWords(59 * M)).toBe("Срок меньше чем через час");
    expect(soonWords(10_000)).toBe("Срок меньше чем через час");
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
