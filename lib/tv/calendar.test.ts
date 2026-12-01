import { describe, expect, it } from "vitest";

import {
  cellShownTitle,
  cellTitle,
  FOLDED_WEEK,
  isBirthday,
  monthGrid,
  monthEmptyAhead,
  monthGridFrom,
  monthLayout,
  monthRows,
  PER_CELL,
  softHyphens,
  WEEK_CARDS,
  WEEK_TITLE_LINES,
  weekEmptyAhead,
  weekFrom,
  weekGrid,
  weekLines,
} from "./calendar";
import type { TvCalendarEvent } from "./queries";

// пятница, 25 сентября 2026, 14:00 по Актобе
const NOW = new Date("2026-09-25T09:00:00Z");

function event(patch: Partial<TvCalendarEvent> & Pick<TvCalendarEvent, "id" | "starts_at">): TvCalendarEvent {
  return { title: "Планёрка", ends_at: null, location: null, everyone: false, people: 0, going: 0, ...patch };
}

const cal = (events: TvCalendarEvent[]) => ({ from: NOW.toISOString(), days: 7, events });

describe("weekGrid — неделя календарём", () => {
  // NOW — пятница 25 сентября 2026, 14:00; неделя — с понедельника 21-го по воскресенье 27-е
  it("семь колонок с понедельника, сегодня отмечено, прошедшие дни — прошедшие", () => {
    const grid = weekGrid(cal([]), NOW);
    expect(grid.days.map((d) => `${d.weekday} ${d.day}`)).toEqual(["Пн 21", "Вт 22", "Ср 23", "Чт 24", "Пт 25", "Сб 26", "Вс 27"]);
    expect(grid.days.filter((d) => d.today).map((d) => d.day)).toEqual([25]);
    expect(grid.days.filter((d) => d.past).map((d) => d.day)).toEqual([21, 22, 23, 24]);
    expect(grid.days.filter((d) => d.weekend).map((d) => d.day)).toEqual([26, 27]);
    expect(grid.range).toBe("21–27 сентября");
    expect(weekFrom(NOW)).toBe("2026-09-21");
    expect(grid.note).toBe("встреч нет");
  });

  it("неделя на стыке месяцев называет оба", () => {
    expect(weekGrid(cal([]), new Date("2026-12-01T05:00:00Z")).range).toBe("30 ноября – 6 декабря");
  });

  it("встреча стоит в колонке своего дня по часам Актобе, а не UTC", () => {
    // 20:30 UTC четверга — это 01:30 пятницы в Актобе
    const grid = weekGrid(cal([event({ id: "a", starts_at: "2026-09-24T20:30:00Z" })]), NOW);
    expect(grid.days.find((d) => d.rows.length > 0)?.day).toBe(25);
  });

  it("у идущей встречи — её конец, у остальных его нет", () => {
    const grid = weekGrid(
      cal([
        event({ id: "run", starts_at: "2026-09-25T08:30:00Z", ends_at: "2026-09-25T09:30:00Z" }),
        event({ id: "soon", starts_at: "2026-09-25T10:00:00Z" }),
        event({ id: "sat", starts_at: "2026-09-26T05:00:00Z" }),
      ]),
      NOW,
    );
    const today = grid.days.find((d) => d.today);
    expect(today?.rows.map((r) => [r.id, r.time, r.state, r.until])).toEqual([
      ["run", "13:30", "now", "14:30"],
      ["soon", "15:00", "later", null],
    ]);
    expect(grid.days.find((d) => d.day === 26)?.rows[0].until).toBeNull();
    expect(grid.note).toBeNull();
    // a meeting without an end counts as an hour long
    const open = weekGrid(cal([event({ id: "run", starts_at: "2026-09-25T08:30:00Z" })]), NOW);
    expect(open.days.find((d) => d.today)?.rows[0]).toMatchObject({ state: "now", until: "14:30" });
  });

  it("в колонке три встречи, остальные — «ещё N»; сегодня — сначала те, что впереди", () => {
    const at = (hour: number) => `2026-09-25T${String(hour - 5).padStart(2, "0")}:00:00Z`;
    const three = weekGrid(cal([9, 16, 18].map((h) => event({ id: `h${h}`, starts_at: at(h) }))), NOW);
    const full = three.days.find((d) => d.today);
    expect(full?.rows).toHaveLength(WEEK_CARDS);
    expect(full?.more).toBe(0);

    const five = weekGrid(cal([8, 9, 10, 16, 18].map((h) => event({ id: `h${h}`, starts_at: at(h) }))), NOW);
    const today = five.days.find((d) => d.today);
    // the two ahead and one of the morning's, in the order of the clock
    expect(today?.rows.map((r) => r.id)).toEqual(["h8", "h16", "h18"]);
    expect(today?.more).toBe(2);
  });

  it("встреча стоит целиком — час и всё название — или уходит в «ещё N»", () => {
    const long = "Встреча с заказчиком по второму корпусу и благоустройству территории";
    const at = (hour: number) => `2026-09-26T${String(hour - 5).padStart(2, "0")}:00:00Z`;
    const grid = weekGrid(cal([10, 12, 15].map((h) => event({ id: `h${h}`, starts_at: at(h), title: long }))), NOW);
    const saturday = grid.days.find((d) => d.day === 26);
    // three long titles do not fit under the date: fewer are shown, each whole
    expect(saturday?.rows.length).toBeLessThan(3);
    expect((saturday?.rows.length ?? 0) + (saturday?.more ?? 0)).toBe(3);
    expect(saturday?.rows.every((r) => r.lines <= WEEK_TITLE_LINES)).toBe(true);

    const short = weekGrid(cal([10, 12, 15].map((h) => event({ id: `h${h}`, starts_at: at(h), title: "Планёрка" }))), NOW);
    expect(short.days.find((d) => d.day === 26)).toMatchObject({ more: 0 });
    expect(short.days.find((d) => d.day === 26)?.rows.map((r) => r.lines)).toEqual([1, 1, 1]);
  });

  it("слово шире колонки рвётся по слогам, остальные переносятся целыми", () => {
    const grid = weekGrid(cal([event({ id: "a", starts_at: "2026-09-26T05:00:00Z", title: "Обучение по электробезопасности" })]), NOW);
    const row = grid.days.find((d) => d.day === 26)?.rows[0];
    const [first, , last] = (row?.shown ?? "").split(" ");
    expect(first).toBe("Обучение");
    expect(last).toContain("\u00ad");
    expect(row?.shown.replace(/\u00ad/g, "")).toBe("Обучение по электробезопасности");
  });

  it("сегодня — самая широкая колонка, пустой день — самая узкая", () => {
    const grid = weekGrid(
      cal([event({ id: "mon", starts_at: "2026-09-21T05:00:00Z" }), event({ id: "fri", starts_at: "2026-09-25T12:00:00Z" }), event({ id: "sat", starts_at: "2026-09-26T05:00:00Z" })]),
      NOW,
    );
    const weight = (day: number) => grid.days.find((d) => d.day === day)?.weight ?? 0;
    expect(weight(25)).toBeGreaterThan(weight(26));
    expect(weight(26)).toBeGreaterThan(weight(21));
    expect(weight(21)).toBeGreaterThan(weight(22));
  });

  it("в выходные, когда на этой неделе ничего не осталось, — следующая неделя, если в ней что-то есть", () => {
    const saturday = new Date("2026-09-26T09:00:00Z");
    const nextMonday = event({ id: "mon", starts_at: "2026-09-28T04:00:00Z" });
    const turned = weekGrid(cal([event({ id: "old", starts_at: "2026-09-22T05:00:00Z" }), nextMonday]), saturday);
    expect(turned.next).toBe(true);
    expect(turned.range).toBe("28 сентября – 4 октября");
    expect(turned.days[0].rows.map((r) => r.id)).toEqual(["mon"]);
    expect(turned.days.some((d) => d.today)).toBe(false);

    // воскресная встреча ещё впереди: страница не перевёрнута
    const sunday = event({ id: "sun", starts_at: "2026-09-27T12:00:00Z" });
    expect(weekGrid(cal([sunday, nextMonday]), saturday).next).toBe(false);
    // следующая неделя пуста: остаёмся на этой
    expect(weekGrid(cal([event({ id: "old", starts_at: "2026-09-22T05:00:00Z" })]), saturday)).toMatchObject({ next: false, note: "дальше встреч нет" });
    // в будни страница не переворачивается никогда
    expect(weekGrid(cal([nextMonday]), NOW)).toMatchObject({ next: false, note: "встреч нет" });
  });

  it("в круге неделя без встреч впереди уступает место «Сегодня»", () => {
    expect(weekEmptyAhead(cal([]), NOW)).toBe(true);
    expect(weekEmptyAhead(cal([event({ id: "old", starts_at: "2026-09-22T05:00:00Z" })]), NOW)).toBe(true);
    expect(weekEmptyAhead(cal([event({ id: "sat", starts_at: "2026-09-26T05:00:00Z" })]), NOW)).toBe(false);
  });
});

describe("isBirthday", () => {
  it("день рождения — праздник, планёрка — нет", () => {
    expect(isBirthday("День рождения Асель")).toBe(true);
    expect(isBirthday("Поздравляем с днём рождения Марата")).toBe(true);
    expect(isBirthday("ДР Марата")).toBe(true);
    expect(isBirthday("Планёрка")).toBe(false);
    expect(isBirthday("Дренаж на объекте")).toBe(false);
    expect(isBirthday(null)).toBe(false);
  });

  it("в клетке месяца — «ДР» и имя, остальное как есть", () => {
    expect(cellTitle({ title: "День рождения Асель", birthday: true, named: true })).toBe("ДР Асель");
    expect(cellTitle({ title: "ДР Марата", birthday: true, named: true })).toBe("ДР Марата");
    expect(cellTitle({ title: "День рождения", birthday: true, named: true })).toBe("День рождения");
    expect(cellTitle({ title: "Планёрка", birthday: false, named: true })).toBe("Планёрка");
    expect(cellTitle({ title: "Мероприятие", birthday: false, named: false })).toBe("");
  });
});

describe("monthGrid — месяц сеткой", () => {
  it("сентябрь 2026 — пять недель с понедельника 31 августа", () => {
    const grid = monthGrid(cal([]), NOW);
    expect([grid.month, grid.year]).toEqual(["Сентябрь", 2026]);
    expect(grid.weekdays[0]).toBe("Пн");
    expect(grid.weeks).toHaveLength(5);
    expect(grid.weeks[0].days[0]).toMatchObject({ day: 31, inMonth: false });
    expect(grid.weeks[0].days[1]).toMatchObject({ day: 1, inMonth: true });
    expect(grid.weeks[4].days[6]).toMatchObject({ day: 4, inMonth: false });
    expect(monthGridFrom(NOW)).toBe("2026-08-31");
  });

  it("сегодня отмечено, прошедшие дни — прошлым, выходные — выходными; прошедшие недели складываются", () => {
    const grid = monthGrid(cal([]), NOW);
    const cells = grid.weeks.flatMap((w) => w.days);
    expect(cells.find((c) => c.today)?.day).toBe(25);
    expect(cells.find((c) => c.day === 24 && c.inMonth)?.past).toBe(true);
    expect(cells.find((c) => c.day === 26 && c.inMonth)?.weekend).toBe(true);
    // 31 Aug – 6, 7–13, 14–20 are past; the week from the 21st is the current one
    expect(grid.weeks.map((w) => w.past)).toEqual([true, true, true, false, false]);
  });

  it("в клетке одно мероприятие, дальше «+N»; у дня соседнего месяца — его встречи", () => {
    expect(PER_CELL).toBe(1);
    const grid = monthGrid(
      cal([
        ...Array.from({ length: PER_CELL + 1 }, (_, i) => event({ id: `d${i}`, starts_at: `2026-09-28T0${i + 4}:00:00Z` })),
        event({ id: "tail", starts_at: "2026-10-02T05:00:00Z" }),
        event({ id: "bd", title: "День рождения Асель", starts_at: "2026-09-29T12:00:00Z" }),
      ]),
      NOW,
    );
    const cells = grid.weeks.flatMap((w) => w.days);
    const monday = cells.find((c) => c.day === 28 && c.inMonth);
    expect(monday?.rows).toHaveLength(PER_CELL);
    expect(monday?.more).toBe(1);
    // the next month's day in the last week is a whole cell with its meeting: the row reads on
    expect(cells.find((c) => c.day === 2 && !c.inMonth)?.rows.map((r) => r.id)).toEqual(["tail"]);
    expect(cells.find((c) => c.day === 29 && c.inMonth)?.rows[0]).toMatchObject({ birthday: true, time: "17:00" });
  });

  it("в сегодняшней клетке сначала то, что впереди", () => {
    const grid = monthGrid(
      cal([
        event({ id: "morning", starts_at: "2026-09-25T04:00:00Z" }), // 09:00, past
        event({ id: "evening", starts_at: "2026-09-25T12:30:00Z" }), // 17:30
      ]),
      NOW,
    );
    const today = grid.weeks.flatMap((w) => w.days).find((c) => c.today);
    expect(today?.rows.map((r) => r.id)).toEqual(["evening"]);
    expect(today?.more).toBe(1);
  });

  it("месяц, начатый в воскресенье, растягивается на шесть недель", () => {
    // 1 ноября 2026 — воскресенье
    const grid = monthGrid(cal([]), new Date("2026-11-10T06:00:00Z"));
    expect(grid.month).toBe("Ноябрь");
    expect(grid.weeks).toHaveLength(6);
    expect(grid.weeks[0].days[6]).toMatchObject({ day: 1, inMonth: true });
    // 10 November is a Tuesday: the weeks up to the 8th are past
    expect(grid.weeks.map((w) => w.past)).toEqual([true, true, false, false, false, false]);
  });
});

describe("месяц читается целиком при любом раскладе (D-194)", () => {
  // November 2026 starts on a Sunday and ends on a Monday: six weeks, a lone «1» and a lone «30» before
  const november = new Date("2026-11-24T04:37:00Z");

  it("крайние недели — целые ряды: дни соседних месяцев стоят числами, первый день следующего — с месяцем", () => {
    const grid = monthGrid(cal([]), november);
    expect(grid.weeks).toHaveLength(6);
    expect(grid.weeks[0].days.map((c) => c.day)).toEqual([26, 27, 28, 29, 30, 31, 1]);
    expect(grid.weeks[5].days.map((c) => c.day)).toEqual([30, 1, 2, 3, 4, 5, 6]);
    expect(grid.weeks[5].days[1]).toMatchObject({ inMonth: false, mark: "дек" });
    expect(grid.weeks[5].days.filter((c) => c.mark)).toHaveLength(1);
    expect(grid.weeks[0].days.every((c) => c.mark === null)).toBe(true);
  });

  it("пустой месяц говорит «встреч нет»; только прошедшие — «дальше встреч нет»; есть впереди — молчит", () => {
    expect(monthGrid(cal([]), november).note).toBe("встреч нет");
    expect(monthEmptyAhead(cal([]), november)).toBe(true);
    const past = cal([event({ id: "p", starts_at: "2026-11-10T05:00:00Z" })]);
    expect(monthGrid(past, november).note).toBe("дальше встреч нет");
    const ahead = cal([event({ id: "p", starts_at: "2026-11-10T05:00:00Z" }), event({ id: "a", starts_at: "2026-12-02T05:00:00Z" })]);
    expect(monthGrid(ahead, november).note).toBeNull();
    expect(monthEmptyAhead(ahead, november)).toBe(false);
  });

  it("название в клетке — целиком или никак: не «Совет директо-» на краю клетки", () => {
    const grid = monthGrid(
      cal([
        event({ id: "short", title: "Планёрка", starts_at: "2026-11-25T06:00:00Z" }),
        event({ id: "long", title: "Обучение по охране труда для новых сотрудников", starts_at: "2026-11-26T05:00:00Z" }),
      ]),
      november,
    );
    const { lines } = monthLayout(grid);
    const week = grid.weeks.findIndex((w) => w.days.some((c) => c.today));
    const cell = (day: number) => grid.weeks[week].days.find((c) => c.day === day && c.inMonth)!;
    expect(lines[week]).toBeGreaterThanOrEqual(3);
    expect(cellShownTitle(cell(25), lines[week])).toBe("Планёрка");
    // more lines than the cell holds: the time on the date line says the day is busy, the title stays off
    expect(cellShownTitle(cell(26), lines[week])).toBe("");
    expect(cellShownTitle(cell(26), 20)).toBe("Обучение по охране труда для новых сотрудников");
    // a folded week holds one line — its date
    expect(lines.slice(0, 4)).toEqual([1, 1, 1, 1]);
  });

  it("при любом первом дне недели месяц — от 4 до 6 целых рядов по 7 дней, сегодня ровно один", () => {
    for (let month = 0; month < 12; month++) {
      const now = new Date(Date.UTC(2027, month, 15, 6));
      const grid = monthGrid(cal([]), now);
      expect(grid.weeks.length).toBeGreaterThanOrEqual(4);
      expect(grid.weeks.length).toBeLessThanOrEqual(6);
      expect(grid.weeks.every((w) => w.days.length === 7)).toBe(true);
      expect(grid.weeks.flatMap((w) => w.days).filter((c) => c.today)).toHaveLength(1);
      expect(grid.weeks.flatMap((w) => w.days).filter((c) => c.inMonth && c.day === 1)).toHaveLength(1);
    }
  });
});

const breaks = (text: string) => softHyphens(text).replace(/­/g, "-");
/** The grid's tracks: «auto» or a whole «minmax(…)». */
const tracks = (rows: string) => rows.match(/minmax\([^)]*\)|auto|[\d.]+vh/g) ?? [];

describe("месяц на стене (D-185)", () => {
  it("мягкие переносы по слогам, по две буквы с каждой стороны", () => {
    expect(breaks("Корпоратив")).toBe("Кор-по-ра-тив");
    expect(breaks("Планёрка")).toBe("Пла-нёр-ка");
    expect(breaks("Созвон с поставщиком")).toBe("Соз-вон с пос-тав-щи-ком");
    // short words and names stay whole; nothing but soft hyphens is added
    expect(breaks("ДР Асель")).toBe("ДР Асель");
    expect(breaks("Аудит")).toBe("Аудит");
    expect(softHyphens("Выезд на объект «Юг»").replace(/­/g, "")).toBe("Выезд на объект «Юг»");
  });

  it("неделя хочет строк по самой занятой клетке: дата, название, «+N»", () => {
    const grid = monthGrid(
      cal([
        event({ id: "long", title: "Встреча с заказчиком по второму корпусу", starts_at: "2026-09-29T05:00:00Z" }),
        event({ id: "more", starts_at: "2026-09-29T08:00:00Z" }),
      ]),
      NOW,
    );
    const week = grid.weeks.find((w) => w.days.some((c) => c.day === 29 && c.inMonth))!;
    // the date line, three lines of title at most, «+1»
    expect(weekLines(week)).toBe(5);
    const quiet = grid.weeks.find((w) => !w.past && w.days.every((c) => c.rows.length === 0))!;
    expect(weekLines(quiet)).toBe(2);
  });

  it("строки сетки: прошедшие недели — по дате, недели впереди — не меньше своих строк, пока всё влезает", () => {
    const grid = monthGrid(cal([event({ id: "a", title: "Встреча с заказчиком по второму корпусу", starts_at: "2026-09-29T05:00:00Z" })]), NOW);
    const rows = tracks(monthRows(grid));
    // the weekdays' line, three folded weeks, two weeks ahead
    expect(rows).toHaveLength(6);
    expect(rows[0]).toBe("auto");
    // a folded week is a strip one line of dates high with air around it — never digits pressed together
    expect(monthRows(grid).split(" ").slice(1, 4)).toEqual([`${FOLDED_WEEK}vh`, `${FOLDED_WEEK}vh`, `${FOLDED_WEEK}vh`]);
    expect(FOLDED_WEEK).toBeGreaterThanOrEqual(4.4 * 1.2 + 0.7);
    expect(rows[4]).toMatch(/^minmax\([\d.]+vh, \dfr\)$/);
    // a six-week month on its first day: nothing is past, the weeks share the height by proportion only
    const crowded = monthGrid(
      cal(Array.from({ length: 30 }, (_, i) => event({ id: `d${i}`, title: "Совещание по бюджету отдела", starts_at: new Date(Date.UTC(2026, 10, 1 + i, 5)).toISOString() }))),
      new Date("2026-11-01T04:00:00Z"),
    );
    expect(crowded.weeks).toHaveLength(6);
    expect(tracks(monthRows(crowded)).slice(1).every((row) => row.startsWith("minmax(0,"))).toBe(true);
  });
});

