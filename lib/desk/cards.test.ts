import { describe, expect, it } from "vitest";

import { CARD_GAP, CARD_MIN, cardColumns, cardWords, dueFigure, placeCards, relayCardWords } from "./cards";

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);

describe("the cards of «Задачи» (D-233)", () => {
  it("counts the columns a width holds, never fewer than one", () => {
    expect(cardColumns(CARD_MIN)).toBe(1);
    expect(cardColumns(CARD_MIN * 2 + CARD_GAP - 1)).toBe(1);
    expect(cardColumns(CARD_MIN * 2 + CARD_GAP)).toBe(2);
    expect(cardColumns(1129)).toBe(5);
    expect(cardColumns(0)).toBe(1);
    expect(cardColumns(Number.NaN)).toBe(1);
  });

  it("puts small groups on one line, each head over its own cards", () => {
    const places = placeCards(
      [
        { key: "review", ids: ids("a", 3) },
        { key: "declined", ids: ids("b", 2) },
        { key: "late", ids: ids("c", 2) },
      ],
      5,
    );
    expect(places.get("group:review")).toEqual({ row: 1, column: "1 / span 3", first: true });
    expect(places.get("group:declined")).toEqual({ row: 1, column: "4 / span 2", first: true });
    expect(places.get("a3")).toEqual({ row: 2, column: "3", first: false });
    expect(places.get("b1")).toEqual({ row: 2, column: "4", first: false });
    // the line is full: the next group starts the next one
    expect(places.get("group:late")).toEqual({ row: 3, column: "1 / span 2", first: false });
    expect(places.get("c2")).toEqual({ row: 4, column: "2", first: false });
  });

  it("starts a new line when a group does not fit beside the last", () => {
    const places = placeCards(
      [
        { key: "one", ids: ids("a", 3) },
        { key: "two", ids: ids("b", 3) },
      ],
      5,
    );
    expect(places.get("group:two")).toEqual({ row: 3, column: "1 / span 3", first: false });
  });

  it("gives a group bigger than a line its own lines, and the next group a fresh one", () => {
    const places = placeCards(
      [
        { key: "small", ids: ids("s", 1) },
        { key: "big", ids: ids("b", 7) },
        { key: "after", ids: ids("z", 1) },
      ],
      5,
    );
    expect(places.get("group:big")).toEqual({ row: 3, column: "1 / -1", first: false });
    expect(places.get("b5")?.row).toBe(4);
    expect(places.get("b6")).toEqual({ row: 5, column: "1", first: false });
    expect(places.get("group:after")).toEqual({ row: 6, column: "1 / span 1", first: false });
  });

  it("keeps a folded group and a wide one on lines of their own", () => {
    const places = placeCards(
      [
        { key: "folded", ids: ids("f", 2), collapsed: true },
        { key: "dept", ids: ids("d", 2), wide: true },
        { key: "plain", ids: ids("p", 1) },
      ],
      5,
    );
    expect(places.get("group:folded")).toEqual({ row: 1, column: "1 / -1", first: true });
    expect(places.has("f1")).toBe(false);
    expect(places.get("group:dept")).toEqual({ row: 2, column: "1 / -1", first: false });
    expect(places.get("d2")).toEqual({ row: 3, column: "2", first: false });
    expect(places.get("group:plain")).toEqual({ row: 4, column: "1 / span 1", first: false });
  });

  it("lays headless cards in plain lines and skips an empty group", () => {
    const places = placeCards(
      [
        { key: "none", ids: [] },
        { key: "all", ids: ids("x", 3), headless: true },
      ],
      2,
    );
    expect(places.has("group:none")).toBe(false);
    expect(places.has("group:all")).toBe(false);
    expect(places.get("x1")).toEqual({ row: 1, column: "1", first: true });
    expect(places.get("x3")).toEqual({ row: 2, column: "1", first: false });
  });

  it("places nothing until the columns are counted", () => {
    expect(placeCards([{ key: "a", ids: ids("a", 2) }], 0).size).toBe(0);
  });
});

describe("what a card says (D-240)", () => {
  it("reads the deadline as a figure and a word", () => {
    expect(dueFigure("сегодня 18:00")).toEqual({ figure: "18:00", word: "сегодня" });
    expect(dueFigure("завтра 01:19")).toEqual({ figure: "01:19", word: "завтра" });
    expect(dueFigure("чт 9:05")).toEqual({ figure: "9:05", word: "чт" });
    // further than a week the day matters more than the hour
    expect(dueFigure("12.12 18:00")).toEqual({ figure: "12.12", word: "18:00" });
    expect(dueFigure("12.12.2027 18:00")).toEqual({ figure: "12.12.2027", word: "18:00" });
    expect(dueFigure("без срока")).toBeNull();
    expect(dueFigure(null)).toBeNull();
  });

  const base = { stage: "в работе", reason: null, waits: null, late: null, delivery: null, thread: null, byReason: false };

  it("says how late, without the group's own word under «Просрочено»", () => {
    expect(cardWords({ ...base, stage: "просрочена", reason: "overdue", late: "3 ч 27 мин", byReason: true })).toEqual({ fact: "на 3 ч 27 мин", said: null });
    expect(cardWords({ ...base, stage: "просрочена", reason: "overdue", late: "3 ч 27 мин", thread: "Вы: когда?" })).toEqual({ fact: "просрочена на 3 ч 27 мин", said: "Вы: когда?" });
  });

  it("puts the hand-in's verdict first and its note on the quiet line", () => {
    expect(cardWords({ ...base, stage: "на проверке", reason: "review", waits: "сдано с фото · позже на 17 ч · «Сделал, всё в файле»", byReason: true })).toEqual({
      fact: "сдано с фото · позже на 17 ч",
      said: "«Сделал, всё в файле»",
    });
    expect(cardWords({ ...base, stage: "на проверке", reason: "review", waits: "сдано · в срок", thread: "ок" })).toEqual({ fact: "сдано · в срок", said: "ок" });
  });

  it("says why it was refused", () => {
    expect(cardWords({ ...base, stage: "отказ", reason: "declined", waits: "отказ: занят срочным", byReason: true })).toEqual({ fact: "с причиной", said: "«занят срочным»" });
    expect(cardWords({ ...base, stage: "отказ", reason: "declined", waits: "отказ без причины", byReason: true })).toEqual({ fact: "без причины", said: null });
    expect(cardWords({ ...base, stage: "отказ", reason: "declined", waits: "отказ: занят срочным" })).toEqual({ fact: "отказ", said: "«занят срочным»" });
    expect(cardWords({ ...base, stage: "отказ", reason: "declined", waits: "отказ без причины" })).toEqual({ fact: "отказ без причины", said: null });
  });

  it("keeps a question's words on the quiet line", () => {
    expect(cardWords({ ...base, reason: "question", waits: "«Какой объект?»" })).toEqual({ fact: "вопрос", said: "«Какой объект?»" });
    expect(cardWords({ ...base, reason: "question", waits: "«Какой объект?»", byReason: true })).toEqual({ fact: "в работе", said: "«Какой объект?»" });
  });

  it("falls back to the receipt, then to the stage", () => {
    expect(cardWords({ ...base, stage: "не принята", delivery: "не открывал с 9:14" })).toEqual({ fact: "не открывал с 9:14", said: null });
    expect(cardWords({ ...base, late: "2 ч" })).toEqual({ fact: "просрочена на 2 ч", said: null });
    expect(cardWords({ ...base, thread: "Айгуль: еду" })).toEqual({ fact: "в работе", said: "Айгуль: еду" });
  });
});

describe("a card of an order passed down (D-269)", () => {
  const stage = "Делегирована · Ерлан · в работе";

  it("puts the stage first and the card's own words on the quiet line", () => {
    expect(relayCardWords({ fact: "в работе", said: null }, stage)).toEqual({ fact: stage, said: "в работе" });
    expect(relayCardWords({ fact: "просрочена на 2 ч", said: "Вы: когда?" }, stage)).toEqual({ fact: stage, said: "просрочена на 2 ч · Вы: когда?" });
  });

  it("never says the stage twice", () => {
    expect(relayCardWords({ fact: stage, said: "ок" }, stage)).toEqual({ fact: stage, said: "ок" });
  });
});
