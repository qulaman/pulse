import { describe, expect, it } from "vitest";

import { foldHint, openByDefault } from "./fold";

// среда, 15:00 по Актобе
const NOW = new Date("2026-12-09T15:00:00+05:00");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();

describe("намёк свёрнутой строки", () => {
  it("пустая часть намёка не даёт", () => {
    expect(foldHint([], NOW)).toBeNull();
  });

  it("называет ближайший срок и чьё это дело — не первое по списку", () => {
    const hint = foldHint(
      [
        { title: "Обновить список подрядчиков", deadline: at(72) },
        { title: "Заказать каски", deadline: at(48) },
        { title: "Без срока", deadline: null },
      ],
      NOW,
    );
    expect(hint).toEqual({ due: "пт 15:00", tone: "muted", title: "Заказать каски" });
  });

  it("срок внутри суток — янтарём, прошедший — красным", () => {
    expect(foldHint([{ title: "Пропуска", deadline: at(3) }], NOW)).toMatchObject({ due: "сегодня 18:00", tone: "warn" });
    expect(foldHint([{ title: "Акт сверки", deadline: at(-2) }], NOW)).toMatchObject({ due: "сегодня 13:00", tone: "danger" });
  });

  it("без сроков внутри — название первого дела", () => {
    expect(foldHint([{ title: "Позвонить поставщику", deadline: null }, { title: "Второе", deadline: null }], NOW)).toEqual({ due: null, tone: "muted", title: "Позвонить поставщику" });
  });

  it("сданное часов не имеет: намёк — название, даже если срок был", () => {
    expect(foldHint([{ title: "Фото фасада", deadline: at(-5) }], NOW, { clock: false })).toEqual({ due: null, tone: "muted", title: "Фото фасада" });
  });
});

describe("что раскрыто само", () => {
  const parts = (work: number, review: number) =>
    [
      ["work", work],
      ["review", review],
    ] as const;

  it("что-то ждёт нажатия — спокойное свёрнуто целиком", () => {
    expect(openByDefault(1, parts(3, 2))).toBeNull();
  });

  it("ничего не ждёт — открыта «В работе»", () => {
    expect(openByDefault(0, parts(3, 2))).toBe("work");
  });

  it("ничего не ждёт и в работе пусто — открыто сданное: день не столбик закрытых строк", () => {
    expect(openByDefault(0, parts(0, 2))).toBe("review");
  });

  it("пустой день — открывать нечего", () => {
    expect(openByDefault(0, parts(0, 0))).toBeNull();
  });
});
