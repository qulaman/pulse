import { describe, expect, it } from "vitest";

import type { TvState } from "./queries";
import { SCENE_LABEL, disconnectedWords, keyLabels, uncover, wallNext, wallNow, wallReceipt, wallView } from "./remote";
import { effectiveMode, focusRemainingMs, guestOf, roundOn, sceneOf, weekInRound } from "./state";

const NOW = new Date("2026-09-18T09:00:00Z"); // 14:00 в Актобе

function state(patch: Partial<TvState> = {}): TvState {
  return {
    company_id: "11111111-1111-1111-1111-111111111111",
    mode: "ether",
    employee_id: null,
    task_id: null,
    scene: "face",
    guest: false,
    guest_until: null,
    clock_style: "digital",
    calendar_view: "week",
    rating_view: "week",
    carousel: false,
    board_id: null,
    board_until: null,
    board_guest: false,
    board_point: null,
    board_view: "list",
    week_board_id: null,
    week_board_until: null,
    awake_until: null,
    expires_at: null,
    version: 1,
    reload_requested_at: null,
    seen_at: NOW.toISOString(),
    applied_version: 1,
    scene_set_at: null,
    scale: 100,
    health: null,
    updated_by: null,
    updated_at: NOW.toISOString(),
    ...patch,
  };
}

const PEOPLE = [{ id: "e1", full_name: "Марат Ахметов" }];

describe("wallReceipt", () => {
  it("экран показал последнюю команду — «На стене»", () => {
    expect(wallReceipt(state(), NOW)).toEqual({ tone: "ok", text: "На стене" });
  });

  it("строки нет — экран ещё не подключался", () => {
    expect(wallReceipt(null, NOW).tone).toBe("muted");
    expect(wallReceipt(null, NOW).text).toBe("Экран ещё не подключался");
  });

  it("квитанции нет вовсе — тоже «ещё не подключался», а не «не отвечает»", () => {
    expect(wallReceipt(state({ seen_at: null, applied_version: null }), NOW).text).toBe(
      "Экран ещё не подключался",
    );
  });

  it("молчит дольше трёх минут — называет время, а не ставит диагноз", () => {
    const row = state({ seen_at: "2026-09-18T04:14:00Z" }); // 09:14 в Актобе
    expect(wallReceipt(row, NOW)).toEqual({ tone: "warn", text: "Экран не отвечает с 09:14" });
  });

  it("молчит со вчера — так и говорит; давно — датой, без часов чужого дня", () => {
    expect(wallReceipt(state({ seen_at: "2026-09-17T13:40:00Z" }), NOW).text).toBe("Экран не отвечает с 18:40 вчера");
    expect(wallReceipt(state({ seen_at: "2026-09-15T13:40:00Z" }), NOW).text).toBe("Экран не отвечает с 15 сентября");
  });

  it("команда ушла, но экран её ещё не показал", () => {
    const row = state({ version: 5, applied_version: 4 });
    expect(wallReceipt(row, NOW)).toEqual({ tone: "muted", text: "Отправлено, экран ещё не показал" });
  });
});

describe("wallNow", () => {
  it("называет заставку без слова «эфир»: эфир в продукте — объявления", () => {
    expect(wallNow(state(), PEOPLE, NOW)).toBe("Сегодня");
    expect(wallNow(state({ scene: "clock" }), PEOPLE, NOW)).toBe("Часы");
    expect(wallNow(state({ scene: "team" }), PEOPLE, NOW)).toBe("Команда");
    expect(wallNow(state({ scene: "calendar" }), PEOPLE, NOW)).toBe("Календарь");
    expect(wallNow(state({ scene: "calendar", calendar_view: "month" }), PEOPLE, NOW)).toBe("Календарь · месяц");
    // a wall nobody has set yet goes round — the remote says so, as the wall does it
    expect(wallNow(null, PEOPLE, NOW)).toMatch(/^.+ · по кругу$/);
  });

  it("называет доску на стене и до скольки она там (D-102)", () => {
    const row = state({ scene: "board", board_id: "b-1", board_until: "2026-09-18T16:00:00Z" });
    expect(wallNow(row, PEOPLE, NOW, [{ id: "b-1", title: "Планёрка" }])).toBe("Доска «Планёрка» · до 21:00");
    expect(wallNow(row, PEOPLE, NOW)).toBe("Доска · до 21:00");
    // истёкшая доска — снова лицо
    expect(wallNow(state({ scene: "board", board_id: "b-1", board_until: "2026-09-18T08:00:00Z" }), PEOPLE, NOW)).toBe("Сегодня");
  });

  describe("доска с ведущим (D-121)", () => {
    const BOARDS = [{ id: "b-1", title: "Планёрка" }];
    const POINTS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
    const onWall = (patch: Partial<TvState> = {}) =>
      state({ scene: "board", board_id: "b-1", board_until: "2026-09-18T16:00:00Z", ...patch });

    it("называет подсвеченный пункт: «пункт 3 из 7»", () => {
      expect(wallNow(onWall({ board_point: "p3" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · пункт 3 из 7 · до 21:00");
      // без подсветки — как раньше
      expect(wallNow(onWall(), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · до 21:00");
      // подсвеченного пункта уже нет на доске — стена его не светит, и пульт не называет
      expect(wallNow(onWall({ board_point: "gone" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · до 21:00");
    });

    it("карта — только когда она влезает на стену", () => {
      expect(wallNow(onWall({ board_view: "map", board_point: "p3" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS.slice(0, 6) })).toBe(
        "Доска «Планёрка» · карта · пункт 3 из 6 · до 21:00",
      );
      // seven points do not fit the wall as a map (D-185): the remote says nothing of a map
      const many = Array.from({ length: 7 }, (_, i) => `p${i + 1}`);
      expect(wallNow(onWall({ board_view: "map" }), PEOPLE, NOW, BOARDS, { boardPoints: many })).toBe("Доска «Планёрка» · до 21:00");
      // пустая доска картой не рисуется
      expect(wallNow(onWall({ board_view: "map" }), PEOPLE, NOW, BOARDS, { boardPoints: [] })).toBe("Доска «Планёрка» · до 21:00");
    });

    it("при госте без «Показать гостю» — доска скрыта (D-102 §7)", () => {
      expect(wallNow(onWall({ guest: true, board_point: "p3" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · скрыта от гостя");
      expect(wallNow(onWall({ guest: true, board_guest: true, board_point: "p3" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe(
        "Доска «Планёрка» · пункт 3 из 7 · до 21:00",
      );
      // гость визита истёк — доска снова на стене
      expect(wallNow(onWall({ guest: true, guest_until: "2026-09-18T08:30:00Z" }), PEOPLE, NOW, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · до 21:00");
    });

    it("длинное название режется, чтобы пункт и время остались на дисплее", () => {
      const long = [{ id: "b-1", title: "Совещание по новому складу и логистике  на октябрь" }];
      expect(wallNow(onWall({ board_point: "p1" }), PEOPLE, NOW, long, { boardPoints: POINTS })).toBe(
        "Доска «Совещание по новому скл…» · пункт 1 из 7 · до 21:00",
      );
    });

    it("ночью доска будит стену — дисплей говорит о доске, а не о сне", () => {
      const night = new Date("2026-09-18T17:00:00Z"); // 22:00 в Актобе
      const late = onWall({ board_until: "2026-09-18T19:00:00Z", board_point: "p2" }); // до 00:00
      expect(wallNow(late, PEOPLE, night, BOARDS, { boardPoints: POINTS })).toBe("Доска «Планёрка» · пункт 2 из 7 · до 00:00");
    });
  });

  it("в фокусе — имя и сколько осталось", () => {
    const row = state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T09:07:00Z" });
    expect(wallNow(row, PEOPLE, NOW)).toBe("Марат Ахметов · ещё 7 мин");
  });

  it("истёкший фокус — уже эфир", () => {
    const row = state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T08:55:00Z" });
    expect(wallNow(row, PEOPLE, NOW)).toBe("Сегодня");
  });

  it("ночью спящая стена — тусклые часы, разбуженная — снова сцена (D-105)", () => {
    const night = new Date("2026-09-18T17:00:00Z"); // 22:00 в Актобе
    expect(wallNow(state({ scene: "team" }), PEOPLE, night)).toBe("Ночь · тусклые часы");
    expect(wallNow(state({ scene: "team", awake_until: "2026-09-18T19:00:00Z" }), PEOPLE, night)).toBe("Команда");
    // человек на стене ночь перебивает и без пульта
    const focus = state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T17:07:00Z" });
    expect(wallNow(focus, PEOPLE, night)).toBe("Марат Ахметов · ещё 7 мин");
  });
});

describe("SCENE_LABEL", () => {
  it("даёт русское имя каждой сцене", () => {
    expect(SCENE_LABEL).toEqual({ face: "Сегодня", clock: "Часы", team: "Команда", calendar: "Календарь", board: "Доска", rating: "Рейтинг", photos: "Фото" });
  });
});

describe("keyLabels", () => {
  it("подписывает клавишу именем, тёзок — с буквой фамилии", () => {
    const labels = keyLabels([
      { id: "a", full_name: "Ерлан Байжанов" },
      { id: "b", full_name: "Ерлан Досов" },
      { id: "c", full_name: "Марат Оспанов" },
      { id: "d", full_name: "Айгуль" },
    ]);
    expect(labels.get("a")).toBe("Ерлан Б.");
    expect(labels.get("b")).toBe("Ерлан Д.");
    expect(labels.get("c")).toBe("Марат");
    expect(labels.get("d")).toBe("Айгуль");
  });
});

describe("wallNow — стена v4 (D-123)", () => {
  it("рейтинг недели и месяца", () => {
    expect(wallNow(state({ scene: "rating" }), PEOPLE, NOW)).toBe("Рейтинг недели");
    expect(wallNow(state({ scene: "rating", rating_view: "month" }), PEOPLE, NOW)).toBe("Рейтинг месяца");
    // очки выключены — на стене лицо, и пульт говорит то же
    expect(wallNow(state({ scene: "rating" }), PEOPLE, NOW, [], { points: false })).toBe("Сегодня");
  });

  it("одно дело — название и сколько осталось", () => {
    const row = state({ mode: "task", task_id: "t1", expires_at: "2026-09-18T09:07:00Z" });
    expect(wallNow(row, PEOPLE, NOW, [], { taskTitle: "Замер окон" })).toBe("Задача «Замер окон» · ещё 7 мин");
    expect(wallNow(row, PEOPLE, NOW)).toBe("Одна задача · ещё 7 мин");
  });

  it("круг заставок — сцена и «по кругу»", () => {
    const text = wallNow(state({ carousel: true }), PEOPLE, NOW);
    expect(text).toMatch(/^.+ · по кругу$/);
  });
});

describe("гость в кабинете виден на дисплее", () => {
  it("вместо «Сегодня» стена показывает приветствие — дисплей так и говорит, круг не обещает", () => {
    expect(wallNow(state({ guest: true }), PEOPLE, NOW, [], { guest: true })).toBe("Гость в кабинете · приветствие");
    expect(wallNow(state({ guest: true, carousel: true }), PEOPLE, NOW, [], { guest: true })).toBe("Гость в кабинете · приветствие");
  });

  it("на другой заставке — заставка и что имена скрыты", () => {
    expect(wallNow(state({ guest: true, scene: "team" }), PEOPLE, NOW, [], { guest: true })).toBe("Команда · гость: имена скрыты");
    expect(wallNow(state({ guest: true, scene: "calendar", calendar_view: "month" }), PEOPLE, NOW, [], { guest: true })).toBe("Календарь · месяц · гость: имена скрыты");
    // the wall hides a rating put up by hand from a guest (D-33)
    expect(wallNow(state({ guest: true, scene: "rating" }), PEOPLE, NOW, [], { guest: true })).toBe("Рейтинг · скрыт от гостя");
  });
});

describe("wallNext — что стена сделает дальше", () => {
  it("человек или дело поверх заставок: когда уйдёт и что вернётся — раньше, чем слова о круге", () => {
    const person = state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T09:07:00Z", carousel: true });
    expect(wallNext(person, NOW)).toBe("В 14:07 стена сама вернётся к заставкам по кругу");
    const task = state({ mode: "task", task_id: "t1", expires_at: "2026-09-18T09:07:00Z", carousel: false, scene: "calendar" });
    expect(wallNext(task, NOW)).toBe("В 14:07 стена сама вернётся к заставке «Календарь»");
  });

  it("ночью человек со стены уходит в тусклые часы, а не в заставки; разбуженная стена — в заставки", () => {
    const late = new Date("2026-09-18T17:00:00Z"); // 22:00 в Актобе
    const person = state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T17:10:00Z", carousel: true });
    expect(wallNext(person, late)).toBe("В 22:10 стена снова уснёт — тусклые часы до 08:00");
    expect(wallNext({ ...person, awake_until: "2026-09-18T19:00:00Z" }, late)).toBe("В 22:10 стена сама вернётся к заставкам по кругу");
  });

  it("круг: из чего он и что следующим", () => {
    const text = wallNext(state({ carousel: true }), NOW);
    expect(text).toMatch(/^Дальше — .+ в \d\d:\d\d · между «Сегодня»: рейтинг, календарь, команда и фото$/);
    expect(wallNext(state({ carousel: true }), NOW, { points: false })).toMatch(/между «Сегодня»: календарь, команда и фото$/);
    expect(wallNext(state({ carousel: true }), NOW, { week: true })).toMatch(/команда, фото и доска/);
    // a phone's line: what is next, without the round's make-up
    expect(wallNext(state({ carousel: true }), NOW, { brief: true })).toMatch(/^Дальше — [а-яё]+ в \d\d:\d\d$/);
  });

  it("заставка, поставленная руками, стоит — и пульт говорит, что вернёт смену", () => {
    expect(wallNext(state({ carousel: false, scene: "calendar" }), NOW)).toBe("Заставка стоит · «По кругу» вернёт смену");
  });

  it("гость: до скольки скрыты имена", () => {
    expect(wallNext(state({ guest: true, guest_until: "2026-09-18T10:00:00Z" }), NOW, { guest: true })).toBe("Имена скрыты до 15:00");
    expect(wallNext(state({ guest: true }), NOW, { guest: true })).toBe("Имена скрыты, пока гость не выключен");
  });

  it("доска: дисплей уже сказал, до скольки она стоит", () => {
    expect(wallNext(state({ scene: "board", board_id: "b-1", board_until: "2026-09-18T16:00:00Z" }), NOW)).toBe("");
  });
});

describe("uncover — заставка с пульта снимает человека и дело", () => {
  it("человек или дело на стене — команда возвращает эфир", () => {
    expect(uncover(state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T09:05:00Z" }), NOW)).toEqual({ mode: "ether" });
    expect(uncover(state({ mode: "task", task_id: "t1", expires_at: "2026-09-18T09:05:00Z" }), NOW)).toEqual({ mode: "ether" });
  });

  it("эфир, истёкший фокус или нет строки — команда как была", () => {
    expect(uncover(state(), NOW)).toEqual({});
    expect(uncover(state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T08:59:00Z" }), NOW)).toEqual({});
    expect(uncover(null, NOW)).toEqual({});
  });
});

describe("wallView — одно чтение стены для телефона и компьютера", () => {
  const rows: (TvState | null)[] = [
    null,
    state(),
    state({ carousel: true }),
    state({ scene: "rating" }),
    state({ mode: "employee", employee_id: "e1", expires_at: "2026-09-18T09:07:00Z" }),
    state({ mode: "task", task_id: "t1", expires_at: "2026-09-18T09:05:00Z", carousel: true }),
    state({ guest: true, guest_until: "2026-09-18T10:00:00Z" }),
  ];

  it("клавиша «Рейтинг» — только когда очки точно включены; пока они грузятся, её нет", () => {
    const keys = (points: boolean | undefined) => wallView(state(), NOW, { points }).sceneKeys;
    expect(keys(true)).toContain("rating");
    expect(keys(false)).not.toContain("rating");
    expect(keys(undefined)).not.toContain("rating");
  });

  it("сцена, пока очки грузятся, читается как у самой стены — с очками", () => {
    const row = state({ scene: "rating" });
    expect(wallView(row, NOW, { points: undefined }).scene).toBe(sceneOf(row, NOW, true, false));
    expect(wallView(row, NOW, { points: false }).scene).toBe(sceneOf(row, NOW, false, false));
    expect(wallView(row, NOW, { points: undefined }).points).toBe(true);
  });

  it("каждое поле — то же, что дают правила стены по одному", () => {
    for (const row of rows) {
      for (const points of [true, false]) {
        const view = wallView(row, NOW, { points });
        const mode = effectiveMode(row, NOW);
        const guest = guestOf(row, false, NOW);
        expect(view.mode).toBe(mode);
        expect(view.guest).toBe(guest);
        expect(view.scene).toBe(sceneOf(row, NOW, points, guest));
        expect(view.round).toBe(roundOn(row, NOW));
        expect(view.week).toBe(weekInRound(row, NOW, guest));
        expect(view.receipt).toEqual(wallReceipt(row, NOW));
        expect(view.remainingMs).toBe(focusRemainingMs(row, NOW));
        expect(view.covered).toBe(mode !== "ether");
        expect(view.takeDown).toEqual(uncover(row, NOW));
        expect(view.personId).toBe(mode === "employee" ? (row?.employee_id ?? null) : null);
        expect(view.taskId).toBe(mode === "task" ? (row?.task_id ?? null) : null);
      }
    }
  });
});

describe("disconnectedWords — «Отключить экран» (D-265)", () => {
  it("says how many sign-ins were closed", () => {
    expect(disconnectedWords(2)).toBe("Экран отключён · закрыто входов: 2");
  });

  it("says so when the screen was signed in nowhere", () => {
    expect(disconnectedWords(0)).toBe("Этот экран нигде не был подключён");
  });
});
