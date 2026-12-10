import { describe, expect, it } from "vitest";

import {
  dayLoadOf,
  dayLoadWords,
  deadlineWord,
  heavyLoad,
  inWorkHead,
  inWorkLine,
  inWorkMeta,
  inWorkOf,
  inWorkSplit,
  inWorkTitles,
  noWordsLine,
} from "./read";
import type { DailyReportTask, DailyReportWorkTask } from "./types";

const work = (title: string, patch: Partial<DailyReportWorkTask> = {}): DailyReportWorkTask => ({
  id: title,
  title,
  status: "accepted",
  deadline: null,
  ...patch,
});

describe("the day's load", () => {
  it("reads the stored code; nothing, an older report or an unknown code — none", () => {
    expect(dayLoadOf({ day_load: "rush" })).toBe("rush");
    expect(dayLoadOf({ day_load: null })).toBeNull();
    expect(dayLoadOf({})).toBeNull();
    expect(dayLoadOf({ day_load: "chill" as never })).toBeNull();
  });

  it("says whose word it is — the day's, never a word about the person; nothing — no mark", () => {
    expect(dayLoadWords("light")).toBe("день: мало дел");
    expect(dayLoadWords("normal")).toBe("день: обычный");
    expect(dayLoadWords("hard")).toBe("день: трудный");
    expect(dayLoadWords("rush")).toBe("день: аврал");
    expect(dayLoadWords(null)).toBe("");
    expect(dayLoadWords(undefined)).toBe("");
    expect(dayLoadWords("не указано")).toBe("");
  });

  it("«Трудный» and «Аврал» stand a shade above, the rest stay quiet", () => {
    expect(["light", "normal", "hard", "rush", null].map(heavyLoad)).toEqual([false, false, true, true, false]);
  });
});

describe("«В работе»", () => {
  it("a report from before the migration holds none", () => {
    expect(inWorkOf({})).toEqual([]);
    expect(inWorkOf({ in_work: undefined })).toEqual([]);
    expect(inWorkOf({ in_work: [work("Смета")] })).toHaveLength(1);
  });

  it("names two titles and leaves the rest to «и ещё K» — never «и ещё 1»", () => {
    expect(inWorkSplit([1, 2]).more).toBe(0);
    expect(inWorkSplit([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(inWorkSplit([1, 2, 3, 4])).toEqual({ shown: [1, 2], more: 2 });
    expect(inWorkSplit([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2, 3, 4], more: 0 });
    expect(inWorkSplit([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], more: 2 });
  });

  it("the line: the count, the titles, «и ещё K»; one task without a count; none — nothing", () => {
    expect(inWorkLine([])).toBe("");
    expect(inWorkLine([work(" Смета по Северному ")])).toBe("В работе: Смета по Северному");
    expect(inWorkLine([work("Смета"), work("Акт сверки")])).toBe("В работе 2: Смета, Акт сверки");
    expect(inWorkLine([work("Смета"), work("Акт"), work("Договор")])).toBe("В работе 3: Смета, Акт, Договор");
    expect(inWorkLine([work("Смета"), work("Акт"), work("Договор"), work("Пропуск")])).toBe("В работе 4: Смета, Акт и ещё 2");
    expect(inWorkHead(1)).toBe("В работе");
    expect(inWorkHead(7)).toBe("В работе 7");
  });

  it("a deadline as the report's day reads it: its hour that day, a date on another, the year when not the report's", () => {
    // 18:00 in Aqtobe is 13:00 UTC
    expect(deadlineWord("2026-12-10T13:00:00Z", "2026-12-10")).toBe("18:00");
    expect(deadlineWord("2026-12-10T04:05:00Z", "2026-12-10")).toBe("9:05");
    expect(deadlineWord("2026-12-12T13:00:00Z", "2026-12-10")).toBe("12 дек.");
    // 21:00 UTC on the 9th is already the 10th in Aqtobe
    expect(deadlineWord("2026-12-09T21:00:00Z", "2026-12-08")).toBe("10 дек.");
    expect(deadlineWord("2027-01-15T13:00:00Z", "2026-12-10")).toBe("15 янв. 2027");
    expect(deadlineWord(null, "2026-12-10")).toBe("");
    expect(deadlineWord("не дата", "2026-12-10")).toBe("");
  });

  it("an open list's line under a title: a return said, the deadline; a taken task without one — nothing", () => {
    expect(inWorkMeta(work("a"), "2026-12-10")).toBe("");
    expect(inWorkMeta(work("a", { deadline: "2026-12-12T13:00:00Z" }), "2026-12-10")).toBe("срок 12 дек.");
    expect(inWorkMeta(work("a", { status: "rework", deadline: "2026-12-10T13:00:00Z" }), "2026-12-10")).toBe("на доработке · срок 18:00");
    expect(inWorkMeta(work("a", { status: "rework" }), "2026-12-10")).toBe("на доработке");
    expect(inWorkMeta(work("a", { status: "in_progress" }), "2026-12-10")).toBe("");
  });

  it("the file's cell: every title through «; », none — an empty cell", () => {
    expect(inWorkTitles([work("Смета"), work(" Акт "), work("  ")])).toBe("Смета; Акт");
    expect(inWorkTitles([])).toBeNull();
  });
});

describe("a report without words", () => {
  const closed: DailyReportTask = { id: "t1", title: "Акт", status: "done", completed_at: null, closed_at: null, on_time: true };

  it("says what stands in their place: the day's tasks, only the tasks in work, or nothing", () => {
    expect(noWordsLine({ tasks: [closed] })).toBe("Без слов — только задачи дня");
    expect(noWordsLine({ tasks: [closed], in_work: [work("Смета")] })).toBe("Без слов — только задачи дня");
    expect(noWordsLine({ tasks: [], in_work: [work("Смета")] })).toBe("Без слов — только задачи в работе");
    expect(noWordsLine({ tasks: [], in_work: [] })).toBe("Без слов и задач");
    expect(noWordsLine({ tasks: [] })).toBe("Без слов и задач");
  });
});
