import { describe, expect, it } from "vitest";

import { dayLoadToSend, inWorkFold, loadChanged, shownLoad, taskLineEnd, withTaskLine } from "./form";

describe("a task «В работе» written into the words (D-270)", () => {
  it("an empty field: the line alone, the caret after it", () => {
    expect(withTaskLine("", "Акт сверки")).toEqual({ text: "Акт сверки — ", caret: 13 });
    // a field of nothing but spaces is empty too
    expect(withTaskLine("  \n ", "Акт сверки")).toEqual({ text: "Акт сверки — ", caret: 13 });
  });

  it("words without a line break at the end: the task goes on a new line", () => {
    const next = withTaskLine("Был на складе", "Акт сверки");
    expect(next.text).toBe("Был на складе\nАкт сверки — ");
    expect(next.caret).toBe(next.text.length);
  });

  it("words ending with a line break: no empty line in between", () => {
    expect(withTaskLine("Был на складе\n", "Акт сверки").text).toBe("Был на складе\nАкт сверки — ");
  });

  it("spaces left at the very end are dropped before the new line", () => {
    expect(withTaskLine("Смета — ", "Акт сверки").text).toBe("Смета —\nАкт сверки — ");
  });

  it("a second tap writes nothing more: the caret goes to the end of the task's line", () => {
    const first = withTaskLine("Был на складе", "Акт сверки");
    const words = `${first.text}подписали\nЕщё приёмка`;
    const again = withTaskLine(words, "Акт сверки");
    expect(again.text).toBe(words);
    expect(again.caret).toBe("Был на складе\nАкт сверки — подписали".length);
    // straight after the first tap, nothing typed yet
    expect(withTaskLine(first.text, "Акт сверки")).toEqual(first);
  });

  it("the title already written by the person at the start of a line counts — any case, a list mark, a colon", () => {
    expect(withTaskLine("акт сверки: подписали\nСклад", "Акт сверки")).toEqual({ text: "акт сверки: подписали\nСклад", caret: 21 });
    expect(taskLineEnd("- Акт сверки — готово", "Акт сверки")).toBe(21);
    expect(taskLineEnd("Склад\nАкт сверки", "Акт сверки")).toBe(16);
  });

  it("the title inside a sentence, or the start of a longer title, is not the task's line", () => {
    expect(withTaskLine("Закончил акт сверки утром", "Акт сверки").text).toBe("Закончил акт сверки утром\nАкт сверки — ");
    const longer = withTaskLine("", "Смета корпус 2");
    expect(withTaskLine(longer.text, "Смета").text).toBe("Смета корпус 2 —\nСмета — ");
  });

  describe("two tasks in hand whose titles share a start: both can be written, each tick is right", () => {
    const pairs: [string, string, string][] = [
      ["«:»", "Акт сверки", "Акт сверки: Кровля-Сервис"],
      ["«.»", "Смета", "Смета. Корпус 2"],
      ["« —»", "Склад", "Склад — приёмка цемента"],
      ["a space", "Смета", "Смета корпус 2"],
    ];
    for (const [sep, short, long] of pairs) {
      it(`joined by ${sep}`, () => {
        const titles = [short, long];
        // the longer one first: its line is not the shorter one's
        const first = withTaskLine("", long, titles);
        expect(first.text).toBe(`${long} — `);
        expect(taskLineEnd(first.text, long, titles)).toBe(first.text.length);
        expect(taskLineEnd(first.text, short, titles)).toBeNull();
        // so the shorter one still goes in, on a line of its own
        const second = withTaskLine(first.text, short, titles);
        expect(second.text).toBe(`${long} —\n${short} — `);
        expect(taskLineEnd(second.text, short, titles)).toBe(second.text.length);
        expect(taskLineEnd(second.text, long, titles)).toBe(`${long} —`.length);
        // and a tap again on either finds its own line
        expect(withTaskLine(second.text, long, titles)).toEqual({ text: second.text, caret: `${long} —`.length });
        expect(withTaskLine(second.text, short, titles)).toEqual({ text: second.text, caret: second.text.length });
        // the other order works the same
        const shortFirst = withTaskLine(withTaskLine("", short, titles).text, long, titles).text;
        expect(shortFirst).toBe(`${short} —\n${long} — `);
      });
    }

    it("without the list of tasks in hand, the shorter title takes the longer's line (why the screens pass it)", () => {
      expect(taskLineEnd("Акт сверки: Кровля-Сервис — ", "Акт сверки")).not.toBeNull();
      expect(taskLineEnd("Акт сверки: Кровля-Сервис — ", "Акт сверки", ["Акт сверки", "Акт сверки: Кровля-Сервис"])).toBeNull();
    });

    it("the fold reads lines the same way: the longer title's line keeps the shorter task behind «Ещё»", () => {
      const tasks = ["Т1", "Т2", "Т3", "Акт сверки", "Акт сверки: Кровля-Сервис", "Т6"].map((title, i) => ({ id: `t${i}`, title }));
      expect(inWorkFold(tasks, "Акт сверки: Кровля-Сервис — подписали").shown.map((task) => task.title)).toEqual(["Т1", "Т2", "Т3", "Акт сверки: Кровля-Сервис"]);
    });
  });

  it("a title with line breaks or double spaces is written as one line", () => {
    expect(withTaskLine("", "  Акт\n сверки  ").text).toBe("Акт сверки — ");
    expect(taskLineEnd("Акт сверки — ок", "Акт  сверки")).toBe(15);
  });

  it("no title — nothing written, the caret at the end", () => {
    expect(withTaskLine("Склад", "   ")).toEqual({ text: "Склад", caret: 5 });
    expect(taskLineEnd("Склад", "")).toBeNull();
  });
});

describe("«В работе» folded to three (D-270)", () => {
  const tasks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, title: `Задача ${i + 1}` }));
  const ids = (list: { id: string }[]) => list.map((task) => task.id);

  it("up to four — all of them, no fold: «Ещё 1» would hide nothing worth a tap", () => {
    expect(inWorkFold(tasks(3), "")).toEqual({ shown: tasks(3), more: 0 });
    expect(inWorkFold(tasks(4), "")).toEqual({ shown: tasks(4), more: 0 });
    expect(inWorkFold([], "")).toEqual({ shown: [], more: 0 });
  });

  it("five and more — the first three as they came, «Ещё N» holds the rest", () => {
    expect(ids(inWorkFold(tasks(5), "").shown)).toEqual(["t1", "t2", "t3"]);
    expect(inWorkFold(tasks(5), "").more).toBe(2);
    expect(inWorkFold(tasks(7), "").more).toBe(4);
  });

  it("a task written in the words stays in sight past the three, in its own place", () => {
    const folded = inWorkFold(tasks(7), "Склад\nЗадача 6 — сверили");
    expect(ids(folded.shown)).toEqual(["t1", "t2", "t3", "t6"]);
    expect(folded.more).toBe(3);
    // one of the first three written changes nothing
    expect(inWorkFold(tasks(7), "Задача 2 — готово")).toEqual({ shown: tasks(7).slice(0, 3), more: 4 });
  });

  it("written tasks that leave one behind the fold — no fold at all", () => {
    expect(inWorkFold(tasks(5), "Задача 5 — ок")).toEqual({ shown: tasks(5), more: 0 });
  });

  it("only a line of the task counts, not its title inside a sentence", () => {
    expect(inWorkFold(tasks(6), "Начал задача 6 утром").more).toBe(3);
  });
});

describe("the day's load a submit sends (D-270)", () => {
  it("the picked one, whatever was saved", () => {
    expect(dayLoadToSend("hard", null)).toBe("hard");
    expect(dayLoadToSend("rush", "light")).toBe("rush");
    expect(dayLoadToSend("normal", "normal")).toBe("normal");
  });

  it("taken off by the person's tap from a saved report — \"\"; taken off and nothing saved — not sent", () => {
    expect(dayLoadToSend(null, "hard")).toBe("");
    expect(dayLoadToSend(null, null)).toBeUndefined();
  });

  it("untouched — never sent, never \"\": the base keeps what it has", () => {
    expect(dayLoadToSend(undefined, "hard")).toBeUndefined();
    expect(dayLoadToSend(undefined, null)).toBeUndefined();
  });
});

describe("the load on the form follows a report that comes late (D-270)", () => {
  it("untouched: the form shows the saved load — first none (a stale cache), then the report's", () => {
    expect(shownLoad(undefined, null)).toBeNull();
    expect(shownLoad(undefined, "hard")).toBe("hard");
    // and the form is not dirty for it: nothing to save, nothing to wipe
    expect(loadChanged(undefined, null)).toBe(false);
    expect(loadChanged(undefined, "hard")).toBe(false);
  });

  it("a typo fixed after the late report: the save says nothing about the load", () => {
    expect(dayLoadToSend(undefined, "hard")).toBeUndefined();
  });

  it("the person's own pick or removal stands over whatever comes", () => {
    expect(shownLoad("light", "hard")).toBe("light");
    expect(shownLoad(null, "hard")).toBeNull();
    expect(loadChanged("light", "hard")).toBe(true);
    expect(loadChanged(null, "hard")).toBe(true);
    // the report came with the very load the person picked: nothing to save
    expect(loadChanged("hard", "hard")).toBe(false);
    expect(loadChanged(null, null)).toBe(false);
  });
});
