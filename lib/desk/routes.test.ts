import { describe, expect, it } from "vitest";

import { chordHref, DESK_NAV, deskAllows, deskNavFor, prefetchInFull, deskDevToolsOpen, deskHomeFor, deskNavActive, deskRouteFor, isDeskRole, mayHaveDeskRoute } from "./routes";

describe("deskHomeFor (D-153)", () => {
  it("sends the director to his day, the secretary to the errands, a head to his branch's day (D-245)", () => {
    expect(deskHomeFor("director")).toBe("/desk/today");
    expect(deskHomeFor("secretary")).toBe("/desk/errands");
    expect(deskHomeFor("manager")).toBe("/desk/today");
  });

  it("gives the desk to the director, the secretary and a head — nobody else", () => {
    for (const role of ["director", "secretary", "manager"] as const) expect(isDeskRole(role)).toBe(true);
    for (const role of ["employee", "shopkeeper", "tv", undefined] as const) expect(isDeskRole(role)).toBe(false);
  });
});

describe("deskRouteFor — the director", () => {
  const to = (path: string, search = "") => deskRouteFor(path, search, "director");

  it("takes Пульс and a draft to the director's day, «Задачи» to the dashboard (D-154)", () => {
    expect(to("/pulse")).toBe("/desk/today");
    expect(to("/confirm")).toBe("/desk/today");
    expect(to("/sent")).toBe("/desk/tasks");
  });

  it("opens a task in the panel", () => {
    expect(to("/tasks/abc-123")).toBe("/desk/tasks?id=abc-123");
  });

  it("maps the team, its card, its editor and a new person", () => {
    expect(to("/people")).toBe("/desk/team");
    expect(to("/people/new")).toBe("/desk/team/new");
    expect(to("/people/p1")).toBe("/desk/team/p1");
    expect(to("/people/p1/edit")).toBe("/desk/team/p1?edit=1");
  });

  it("keeps the tab of the settings, the dictionary and the lab", () => {
    expect(to("/settings", "?tab=ai")).toBe("/desk/settings?tab=ai");
    expect(to("/settings")).toBe("/desk/settings");
    expect(to("/settings/dictionary", "tab=words")).toBe("/desk/settings/dictionary?tab=words");
    expect(to("/lab", "?tab=costs&x=1")).toBe("/desk/settings/lab?tab=costs");
  });

  it("leaves the lab's shelf of pages and the notification rules on the phone screens", () => {
    expect(to("/lab/about")).toBeNull();
    expect(to("/lab/mascot")).toBeNull();
    expect(to("/profile/notifications")).toBeNull();
  });

  it("maps the data tables, the errands, the calendar, notes, boards, wall, reports, points, profile", () => {
    expect(to("/admin", "?table=tasks")).toBe("/desk/settings/data?table=tasks");
    expect(to("/secretary", "?e=e1")).toBe("/desk/errands?e=e1");
    expect(to("/calendar")).toBe("/desk/calendar");
    expect(to("/notes", "?tab=boards")).toBe("/desk/boards");
    // what the pushes carry: a meeting, a reminder
    expect(to("/calendar", "?e=ev1")).toBe("/desk/calendar?e=ev1");
    expect(to("/notes", "?n=n1")).toBe("/desk/notes?n=n1");
    expect(to("/notes/b/b1")).toBe("/desk/boards/b1");
    expect(to("/screen")).toBe("/desk/screen");
    expect(to("/reports")).toBe("/desk/reports");
    // the feed's filters and the period tab mean the same on the desk (D-198)
    expect(to("/reports", "?only=new")).toBe("/desk/reports?only=new");
    expect(to("/reports", "?who=u1&day=2026-11-20")).toBe("/desk/reports?who=u1&day=2026-11-20");
    expect(to("/reports", "?tab=period")).toBe("/desk/reports?tab=period");
    expect(to("/rating")).toBe("/desk/rating");
    expect(to("/shop")).toBe("/desk/shop");
    expect(to("/profile")).toBe("/desk/profile");
  });

  it("takes «Эфир» to the desk's announcements, and an address's query stays behind", () => {
    expect(to("/ether")).toBe("/desk/ether");
    expect(to("/ether/")).toBe("/desk/ether");
    expect(to("/ether", "?x=1")).toBe("/desk/ether");
  });

  it("has nothing for the team's screens and the rest", () => {
    for (const path of ["/feed", "/tasks", "/report", "/tv", "/desk/tasks", "/", "/login", "/pulse-pixel"]) {
      expect(to(path)).toBeNull();
    }
  });

  it("ignores a trailing slash", () => {
    expect(to("/sent/")).toBe("/desk/tasks");
    expect(to("/pulse/")).toBe("/desk/today");
  });
});

describe("deskRouteFor — the secretary", () => {
  const to = (path: string, search = "") => deskRouteFor(path, search, "secretary");

  it("takes her Лента and the errands to the errands", () => {
    expect(to("/feed")).toBe("/desk/errands");
    expect(to("/secretary", "?e=e2")).toBe("/desk/errands?e=e2");
  });

  it("maps what her desk has: the team, the calendar, the announcements, the settings, the lab, the profile", () => {
    expect(to("/ether")).toBe("/desk/ether");
    expect(to("/people")).toBe("/desk/team");
    expect(to("/people/p2/edit")).toBe("/desk/team/p2?edit=1");
    expect(to("/calendar")).toBe("/desk/calendar");
    expect(to("/settings", "?tab=team")).toBe("/desk/settings?tab=team");
    expect(to("/settings/dictionary")).toBe("/desk/settings/dictionary");
    expect(to("/lab")).toBe("/desk/settings/lab");
    expect(to("/profile")).toBe("/desk/profile");
  });

  it("keeps her own task on its phone screen and has no director's screens", () => {
    expect(to("/tasks/t1")).toBeNull();
    for (const path of ["/pulse", "/sent", "/confirm", "/admin", "/notes", "/notes/b/b1", "/screen", "/reports", "/rating", "/shop", "/tasks"]) {
      expect(to(path)).toBeNull();
    }
  });
});

describe("deskRouteFor — the head of a department (D-229)", () => {
  const to = (path: string, search = "") => deskRouteFor(path, search, "manager");

  it("takes his Лента to his «Сегодня» (D-245) and «Дела» to «Задачи», keeping the part of «Дела» he was on", () => {
    expect(to("/feed")).toBe("/desk/today");
    expect(to("/tasks")).toBe("/desk/tasks");
    expect(to("/tasks", "?view=department")).toBe("/desk/tasks?view=department");
    expect(to("/tasks/t9")).toBe("/desk/tasks?id=t9");
  });

  it("opens his people in «Команда» and his profile; a new person is not his", () => {
    expect(to("/people")).toBe("/desk/team");
    expect(to("/people/p3")).toBe("/desk/team/p3");
    expect(to("/people/p3/edit")).toBe("/desk/team/p3?edit=1");
    expect(to("/people/new")).toBeNull();
    expect(to("/profile")).toBe("/desk/profile");
  });

  it("has no desk twin for the director's screens and his phone's other ones", () => {
    for (const path of ["/pulse", "/sent", "/confirm", "/settings", "/lab", "/admin", "/secretary", "/notes", "/screen", "/rating", "/shop", "/ether", "/report"]) {
      expect(to(path)).toBeNull();
    }
  });

  it("opens a meeting's push in his «Календарь» (D-245)", () => {
    expect(to("/calendar")).toBe("/desk/calendar");
    expect(to("/calendar", "?e=ev1&x=1")).toBe("/desk/calendar?e=ev1");
  });

  it("opens his branch's reports in «Отчёты», keeping the person and the day; «не проверены» is the director's (Q6b)", () => {
    expect(to("/reports")).toBe("/desk/reports");
    expect(to("/reports", "?who=p3&day=2026-11-30&only=new")).toBe("/desk/reports?who=p3&day=2026-11-30");
    expect(to("/reports", "?tab=period")).toBe("/desk/reports?tab=period");
  });
});

describe("deskRouteFor — everyone else", () => {
  it("has no desk for the team and the kiosk", () => {
    for (const role of ["employee", "shopkeeper", "tv", undefined] as const) {
      expect(deskRouteFor("/profile", "", role)).toBeNull();
      expect(deskRouteFor("/pulse", "", role)).toBeNull();
      expect(deskRouteFor("/tasks", "", role)).toBeNull();
    }
  });
});

describe("mayHaveDeskRoute", () => {
  it("is true where either desk role has a twin, false elsewhere", () => {
    expect(mayHaveDeskRoute("/feed")).toBe(true);
    expect(mayHaveDeskRoute("/pulse")).toBe(true);
    expect(mayHaveDeskRoute("/tasks/x")).toBe(true);
    expect(mayHaveDeskRoute("/ether")).toBe(true);
    // a head's «Дела» (D-229)
    expect(mayHaveDeskRoute("/tasks")).toBe(true);
    expect(mayHaveDeskRoute("/report")).toBe(false);
    expect(mayHaveDeskRoute("/desk/tasks")).toBe(false);
  });
});

describe("deskAllows and the navigation", () => {
  it("keeps the secretary off the director's desk screens", () => {
    for (const path of ["/desk/today", "/desk/tasks", "/desk/inbox", "/desk/reports", "/desk/notes", "/desk/notes/b/1", "/desk/boards", "/desk/boards/1", "/desk/screen", "/desk/settings/lab", "/desk/settings/data", "/desk/settings/points", "/desk/rating", "/desk/shop"]) {
      expect(deskAllows(path, "secretary")).toBe(false);
      expect(deskAllows(path, "director")).toBe(true);
    }
    for (const path of ["/desk", "/desk/errands", "/desk/team/1", "/desk/ether", "/desk/calendar", "/desk/settings", "/desk/settings/dictionary", "/desk/profile"]) {
      expect(deskAllows(path, "secretary")).toBe(true);
    }
    expect(deskAllows("/desk/tasks", "employee")).toBe(false);
  });

  it("lets the head of a department open his day, his tasks, his team, his branch's reports, his calendar and his profile — and nothing else (D-229, Q6b, D-245)", () => {
    // «Эфир» stands in no list of his: his day's card leads there, to read (D-245)
    for (const path of ["/desk", "/desk/today", "/desk/tasks", "/desk/tasks/", "/desk/team", "/desk/team/p1", "/desk/reports", "/desk/reports/", "/desk/calendar", "/desk/ether", "/desk/profile"]) {
      expect(deskAllows(path, "manager")).toBe(true);
    }
    for (const path of [
      "/desk/todayx",
      "/desk/calendarx",
      "/desk/inbox",
      "/desk/team/new",
      "/desk/reportsx",
      "/desk/errands",
      "/desk/rating",
      "/desk/shop",
      "/desk/notes",
      "/desk/notes/b/1",
      "/desk/boards",
      "/desk/boards/1",
      "/desk/etherx",
      "/desk/screen",
      "/desk/settings",
      "/desk/settings/dictionary",
      "/desk/settings/lab",
      "/desk/settings/data",
      "/desk/settings/points",
      "/desk/tasksx",
      "/desk/anything-new",
    ]) {
      expect(deskAllows(path, "manager")).toBe(false);
    }
    expect(deskHomeFor("manager")).toBe("/desk/today");
    for (const item of DESK_NAV.manager) expect(deskAllows(item.href, "manager")).toBe(true);
    expect(DESK_NAV.manager.map((item) => item.label)).toEqual(["Сегодня", "Задачи", "Команда", "Отчёты", "Календарь"]);
    expect(deskNavActive("/desk/team/p1", "manager")).toBe("/desk/team");
    expect(deskNavActive("/desk/reports", "manager")).toBe("/desk/reports");
    expect(deskNavActive("/desk/today", "manager")).toBe("/desk/today");
    expect(deskNavActive("/desk/calendar", "manager")).toBe("/desk/calendar");
  });

  it("keys a head's letters to his sections only — the director's letters for the same ones", () => {
    expect(chordHref("KeyS", "manager")).toBe("/desk/today");
    expect(chordHref("KeyT", "manager")).toBe("/desk/tasks");
    expect(chordHref("KeyK", "manager")).toBe("/desk/team");
    expect(chordHref("KeyO", "manager")).toBe("/desk/reports");
    expect(chordHref("KeyC", "manager")).toBe("/desk/calendar");
    expect(chordHref("KeyP", "manager")).toBe("/desk/profile");
    for (const code of ["KeyI", "KeyZ", "KeyN", "KeyD", "KeyA", "KeyE", "KeyH", "KeyR", "KeyM"]) expect(chordHref(code, "manager")).toBeNull();
    for (const item of DESK_NAV.manager) expect(DESK_NAV.director.find((one) => one.href === item.href)?.key).toBe(item.key);
  });

  it("opens the developers' tools to the director of a company with the flag, and to nobody else", () => {
    expect(deskDevToolsOpen("director", true)).toBe(true);
    expect(deskDevToolsOpen("director", false)).toBe(false);
    expect(deskDevToolsOpen("secretary", true)).toBe(false);
    expect(deskDevToolsOpen("secretary", false)).toBe(false);
    expect(deskDevToolsOpen("employee", true)).toBe(false);
    expect(deskDevToolsOpen(undefined, true)).toBe(false);
  });

  it("lists for the secretary only what she may open", () => {
    for (const item of DESK_NAV.secretary) expect(deskAllows(item.href, "secretary")).toBe(true);
  });

  it("lights the longest matching item", () => {
    expect(deskNavActive("/desk/team/123", "director")).toBe("/desk/team");
    expect(deskNavActive("/desk/settings/lab", "director")).toBe("/desk/settings");
    expect(deskNavActive("/desk/profile", "secretary")).toBe("/desk/profile");
    expect(deskNavActive("/desk", "director")).toBeNull();
  });
});

describe("chordHref (D-154 wave 3)", () => {
  it("goes to the role's section by the letter after G", () => {
    expect(chordHref("KeyT", "director")).toBe("/desk/tasks");
    expect(chordHref("KeyS", "director")).toBe("/desk/today");
    expect(chordHref("KeyD", "director")).toBe("/desk/boards");
    expect(chordHref("KeyA", "director")).toBe("/desk/ether");
    expect(chordHref("KeyA", "secretary")).toBe("/desk/ether");
    expect(chordHref("KeyH", "secretary")).toBe("/desk/settings");
    expect(chordHref("KeyP", "secretary")).toBe("/desk/profile");
  });

  it("leaves a letter the role has no section for to the screen", () => {
    expect(chordHref("KeyT", "secretary")).toBeNull();
    expect(chordHref("KeyQ", "director")).toBeNull();
    expect(chordHref("Digit1", "director")).toBeNull();
  });

  it("leaves «Рейтинг» and «Магазин» to the screen while the company has the points off (D-215)", () => {
    expect(chordHref("KeyR", "director", true)).toBe("/desk/rating");
    expect(chordHref("KeyM", "director", true)).toBe("/desk/shop");
    expect(chordHref("KeyR", "director", false)).toBeNull();
    expect(chordHref("KeyM", "director", false)).toBeNull();
    expect(chordHref("KeyT", "director", false)).toBe("/desk/tasks");
    expect(deskNavFor("director", false).map((item) => item.href)).not.toContain("/desk/rating");
    expect(deskNavFor("director", true).map((item) => item.href)).toEqual(DESK_NAV.director.map((item) => item.href));
  });

  it("gives every section of a role its own letter", () => {
    for (const role of ["director", "secretary", "manager"] as const) {
      const keys = DESK_NAV[role].map((item) => item.key);
      expect(keys.every(Boolean)).toBe(true);
      expect(new Set([...keys, "P"]).size).toBe(keys.length + 1);
    }
  });
});

describe("prefetchInFull (D-255)", () => {
  it("prefetches in full only the sections the role opens all day", () => {
    expect(DESK_NAV.director.filter((item) => prefetchInFull(item.href, "director")).map((item) => item.href)).toEqual(["/desk/today", "/desk/tasks", "/desk/team", "/desk/calendar"]);
    expect(prefetchInFull("/desk/errands", "secretary")).toBe(true);
    expect(prefetchInFull("/desk/settings", "director")).toBe(false);
    expect(prefetchInFull("/desk/profile", "manager")).toBe(false);
  });
});

describe("the navigation's words (D-194: one thing, one word)", () => {
  const label = (role: "director" | "secretary", href: string) => DESK_NAV[role].find((item) => item.href === href)?.label;

  it("names a section as its screen does: «Ждут вас», «Эфир», «Секретарь» (D-197 took it back from «Заявки»)", () => {
    expect(label("director", "/desk/inbox")).toBe("Ждут вас");
    expect(label("director", "/desk/ether")).toBe("Эфир");
    expect(label("secretary", "/desk/ether")).toBe("Эфир");
    expect(label("director", "/desk/errands")).toBe("Секретарь");
  });

  it("no section keeps a former name", () => {
    const words = [...DESK_NAV.director, ...DESK_NAV.secretary].map((item) => item.label);
    for (const old of ["Разобрать", "Объявления", "Заявки", "Сотрудники"]) expect(words).not.toContain(old);
  });
});
