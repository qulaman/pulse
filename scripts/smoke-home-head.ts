/**
 * The home of a head of a department (D-264) in a real browser (system Chrome via Playwright) against
 * the dev server — with NOTHING read from the database or written to it.
 *
 * Part one drives `/dev/home-head?case=…`: the very view of `/feed` (`HeadHomeView`) on made-up days;
 * the sandbox answers the network of the blocks it mounts in the browser (`app/dev/home-head/shim.ts`)
 * and its keys work in memory. Part two opens `/dev/head-feed` — the real `/feed` page, so `HeadHome`
 * with its own hooks — and answers every call of it here, on the wire (`page.route`): who is signed
 * in, the people, the department, the tasks. No sign-in, no account, nobody's phone wakes.
 *
 * The days (`app/dev/home-head/fixtures.ts`): a calm department · decisions wait · overdue and not
 * taken · his own orders from the director · a branch of 25 with groups · away himself · standing in ·
 * a department with nobody · loading · his orders passed down at every step of the work below · an
 * empty department and an order to pass down · work passed down handed in to him (D-269). The clock
 * of every page is 15:00 of today (Asia/Aqtobe).
 *
 * What it holds the screen to: the line of the verdict, the heads of «Просрочено» and «Ждут решения»,
 * their cards and the tiles say one word and one number, in one order — the late first; his own
 * orders that call stand on top and are said in the verdict, the week of points is the last block;
 * what does not wait for his tap is folded into rows of 60 px with a number («Отчёты за день», «Люди
 * отдела», «Ваши дела», «Неделя отдела») that open in place — the people stand open on a day when
 * nothing waits — and no day is longer than 2.75 screens;
 * the sandbox stands in the app's shell, so «Новая задача» and the first card's key are on the first
 * screen over the tab bar; «Принять» takes one tap — the card leaves, the answer plays, «Отменить»
 * stays; work that arrives is said in the verdict's place; «Напомнить» answers at once, once, and its
 * row says why its number is smaller than those awaited; the evening's report of his own is a row
 * under his moves, once; a tile opens the list of what it counts; a person opens their work and
 * «Новая задача» with them chosen; «Новая задача» puts the free first and checks everybody at work in one
 * tap; «Срок сегодня» opens its list; a large branch folds into groups; no label is cut and
 * nothing runs wider than the phone; a write never leaves the browser; and what the phone is
 * asked to play (`scripts/lib/feel.ts` counts instead of playing): a key answers with one vibration
 * and one sound, the screen is silent when it opens and while it rests, work that comes is one touch
 * and no sound — three at once too, and his own «Отменить» is not news (D-204, D-147). Last, on
 * `/dev/home-task`: a card opens into the task's screen and «Назад» brings the home back where it was
 * left (`scripts/lib/card-screen.ts`) — with every row, group and card the hand opened open in the
 * very first frame. His orders out of his hands (D-269): «Делегировано» holds every order he passed
 * down with the step of the work below, its colour and its deadline, a late one stands on top instead;
 * from the tap of «Делегировать» through «Отменить» and the server's subtask, and from the work handed
 * in to the director's check, the order is on the screen in every frame and the line never says «задач нет».
 *   node node_modules/tsx/dist/cli.mjs scripts/smoke-home-head.ts   (APP_URL to override the address;
 *   ONLY=<word> — the scenarios whose name has the word)
 * Screenshots land in SHOTS_DIR (default ./.smoke-ui/home-head).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page, type Route } from "playwright";

import { cardOpensTaskScreen } from "./lib/card-screen";
import { felt, feltDuring, sayFelt, spyFeel, type Felt } from "./lib/feel";
import { IPHONE_UA } from "./lib/login";
import { APP_URL, finish, record, recordError } from "./lib/smoke";

const SHOTS = process.env.SHOTS_DIR ?? join(process.cwd(), ".smoke-ui", "home-head");
/** The phones the screen is made for (D-136): iPhone 16 and a flagship Android. */
const SIZES = [
  { name: "393", width: 393, height: 852 },
  { name: "412", width: 412, height: 915 },
] as const;
/** Aqtobe is UTC+5 all year. */
const AQTOBE_MS = 5 * 3_600_000;
const TODAY = new Date(Date.now() + AQTOBE_MS).toISOString().slice(0, 10);
const AT_15 = new Date(`${TODAY}T15:00:00+05:00`).getTime();

mkdirSync(SHOTS, { recursive: true });

/** What each day must say in its one line; null — the skeleton, no line. */
const CASES: Record<string, string | null> = {
  quiet: "Отдел в порядке",
  decisions: "4 ждут решения, 1 не принята давно",
  overdue: "2 просрочки, 1 ждёт решения",
  own: "3 ждут вас лично",
  big: "2 просрочки, 4 ждут решения",
  away: "Вас замещают",
  standin: "1 просрочка, 2 ждут решения",
  nobody: "У отдела задач нет",
  loading: null,
  relay: "1 просрочка, 2 ждут решения",
  delegate: "1 ждёт вас лично",
  handed: "1 ждёт решения",
};

/** Every request that left the browser for the database, and every write that left it for the API. */
const leaked: string[] = [];
const pageErrors: string[] = [];

type Opened = { page: Page; close: () => Promise<void> };

async function open(browser: Browser, name: string, size: { width: number; height: number } = SIZES[0], more: { query?: string; at?: number } = {}): Promise<Opened> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  // the phone's motor and speaker are counters here: every page of the run says what it would have played
  await spyFeel(context);
  const page = await context.newPage();
  const errors: string[] = [];
  const leaks: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  page.on("request", (request) => {
    const url = new URL(request.url());
    // the root layout's own GETs (`/api/me`, the push badge) answer 401 without a session and read nothing
    if (url.pathname.startsWith("/rest/v1/") || url.pathname.startsWith("/storage/v1/") || (url.pathname.startsWith("/api/") && request.method() !== "GET")) {
      leaks.push(`${request.method()} ${url.pathname}`);
    }
  });
  await page.clock.install({ time: more.at ?? AT_15 });
  await page.goto(`${APP_URL}/dev/home-head?case=${name}&bare${more.query ?? ""}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.locator("[data-testid='home-head'], [data-testid='home-head-skeleton']").first().waitFor({ state: "visible", timeout: 60_000 });
  return {
    page,
    close: async () => {
      pageErrors.push(...errors.map((text) => `${name}: ${text}`));
      leaked.push(...leaks.map((text) => `${name}: ${text}`));
      await context.close();
    },
  };
}

const settle = (page: Page, ms = 900) => page.waitForTimeout(ms);
/** What the phone was asked to play: nothing at all · one vibration and exactly this sound (`cue` null — no sound). */
const none = (now: Felt) => now.touches.length === 0 && now.sounds.length === 0;
const once = (now: Felt, cue: string | null) => now.touches.length === 1 && now.sounds.join(" ") === (cue ?? "");
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
const text = async (page: Page, testId: string) => ((await page.getByTestId(testId).count()) > 0 ? ((await page.getByTestId(testId).first().textContent()) ?? "").replace(/ /g, " ") : null);
const tile = async (page: Page, name: string) => Number((await page.getByTestId(`head-tile-${name}`).first().getAttribute("data-value")) ?? "-1");
/** The number a folded row shows (it rolls, so it is read from the row, not from its glyphs); -1 — no such row. */
const rowCount = async (page: Page, id: string) => Number(((await page.getByTestId(id).count()) > 0 ? await page.getByTestId(id).first().getAttribute("data-count") : null) ?? "-1");
const numberBefore = (line: string, word: string) => Number(new RegExp(`(\\d+) ${word}`).exec(line)?.[1] ?? "0");
/** The gap the first screen keeps between a key and the tab bar. */
const OVER_BAR = 40;
/** The same on the heaviest first screen — «Эфир», the late tasks and a decision at once: the key is whole over the bar. */
const OVER_BAR_CROWDED = 8;
/** The blocks of the screen, top to bottom, as the home orders them; the rest of his own day and the plain ways further — «Эфир», «Все дела» — close it. */
const ORDER = ["home-ether", "head-verdict", "head-actions", "head-own-call", "head-moves-late", "head-moves-decisions", "head-report", "home-words", "head-relay", "head-tiles", "head-signals", "head-burning", "head-reports-fold", "head-reports", "head-people-fold", "head-people", "head-own-fold", "home-my-work", "head-week-fold", "head-rating", "home-my-day", "head-all-tasks"];
/** The four tiles of the department's row, left to right. */
const TILES = ["late", "untaken", "working", "review"];
/** The folded rows of the screen: what does not wait for his tap — the rows of every day… */
const DAY_FOLDS = ["head-reports-fold", "head-people-fold", "head-own-fold", "head-week-fold"];
/** …and the rows of his orders out of his hands (D-269): «Ещё делегированные», «Сдано директору». */
const FOLDS = ["head-relay-more", "head-relay-handed", ...DAY_FOLDS];
/** No day of the sandbox is longer than this many screens (the heaviest — three orders of his own that call, the phone's line, the ways further under them and the row of what he handed in above, D-269). */
const SCREENS = 2.75;
/** The stages of his own order that call him. */
const CALLING = ["waiting", "rework", "overdue", "soon"];

/** The blocks that stand on the page, in the order they stand. */
const standing = (page: Page) =>
  page.evaluate(
    (ids) =>
      ids
        .map((id) => ({ id, box: document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect() }))
        .filter((one) => one.box && one.box.height > 0)
        .map((one) => ({ id: one.id, top: Math.round(one.box!.top + window.scrollY) }))
        .sort((a, b) => a.top - b.top)
        .map((one) => one.id),
    ORDER,
  );
/** The top of the tab bar on the screen. */
const barTop = (page: Page) => page.evaluate(() => Math.round(Array.from(document.querySelectorAll("nav")).at(-1)?.getBoundingClientRect().top ?? window.innerHeight));
const bottomOf = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).count()) > 0 ? await page.locator(selector).first().boundingBox() : null;
  return box ? Math.round(box.y + box.height) : null;
};
/** How many of them are drawn (a node hidden by its styles is not on the screen). */
const drawn = (page: Page, selector: string) => page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => (node as HTMLElement).offsetParent !== null).length);

/** Opens a folded row of the screen, if it is not open yet. */
async function unfold(page: Page, id: string): Promise<boolean> {
  const row = page.getByTestId(id);
  if ((await row.count()) === 0) return false;
  if ((await row.first().getAttribute("aria-expanded")) === "true") return true;
  await row.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await row.first().click();
  await page.waitForTimeout(700);
  return (await row.first().getAttribute("aria-expanded")) === "true";
}

/** Polls until the check holds: the screen's answers are animated, not instant. */
async function until(check: () => Promise<boolean>, ms = 6_000): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return true;
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

/** `ONLY=память` runs the scenarios whose name has the word — a quick look at one of them, not a run to report. */
const ONLY = process.env.ONLY ?? "";

async function run(name: string, body: () => Promise<void>) {
  if (ONLY && !name.includes(ONLY)) return;
  try {
    await body();
  } catch (error) {
    recordError(name, error);
  }
}

/* ---- the wire of the real page: a small department, answered here -------------------------------- */
const COMPANY = "c0000000-0000-4000-8000-000000000001";
const uid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HEAD = uid(1);
const DEPARTMENT = uid(100);

function liveDay() {
  const at = (hours: number) => new Date(AT_15 + hours * 3_600_000).toISOString();
  const person = (n: number, full_name: string, more: Record<string, unknown> = {}) => ({ id: uid(n), company_id: COMPANY, full_name, role: "employee", is_active: true, availability: "active", away_until: null, department_id: DEPARTMENT, position: null, avatar_url: null, aliases: [], phone: null, created_at: at(-999), ...more });
  const people = [
    person(1, "Марат Оспанов", { role: "manager" }),
    person(2, "Айгуль Сейтказиева"),
    person(3, "Стас Ковалев"),
    person(4, "Дана Жумабаева"),
    person(5, "Тимур Ахметов", { availability: "vacation" }),
    person(9, "Аян Директоров", { role: "director", department_id: null }),
  ];
  const nameOf = (id: string) => ({ full_name: people.find((one) => one.id === id)?.full_name ?? "" });
  let n = 0;
  const task = (more: Record<string, unknown>) => {
    n += 1;
    const row: Record<string, unknown> = { id: uid(1000 + n), company_id: COMPANY, author_id: HEAD, assignee_id: uid(2), department_id: DEPARTMENT, delegated_from: null, passed_to: null, title: `Задача ${n}`, body: null, priority: "normal", status: "accepted", deadline: at(30), created_at: at(-5), updated_at: at(-5), accepted_at: at(-4), completed_at: null, closed_at: null, scheduled_send_at: null, decline_reason: null, nudged_at: null, notes: [], ...more };
    return { ...row, assignee: nameOf(String(row.assignee_id)), author: nameOf(String(row.author_id)), passed: null };
  };
  return {
    me: { userId: HEAD, companyId: COMPANY, role: "manager", isActive: true, fullName: "Марат Оспанов" },
    people,
    departments: [{ id: DEPARTMENT, company_id: COMPANY, name: "Продажи", head_id: HEAD, parent_id: null, created_at: at(-999), updated_at: at(-999) }],
    tasks: [
      task({ title: "Отчёт по продажам за неделю", status: "pending_review", completed_at: at(-1) }),
      task({ title: "Отгрузить заказ 1184", assignee_id: uid(3), deadline: at(-3) }),
      task({ title: "Сверить остатки по складу", assignee_id: uid(4), deadline: at(20) }),
      task({ title: "Разослать акты сверки", assignee_id: uid(3), status: "sent", accepted_at: null, created_at: at(-2) }),
      // his own: the director's order to him
      task({ title: "Встреча с банком", author_id: uid(9), assignee_id: HEAD, department_id: null, deadline: at(26) }),
    ].map((row) => ({ ...row, above_status: null, above_lane: null })),
  };
}

async function live(browser: Browser) {
  const day = liveDay();
  const context = await browser.newContext({ viewport: SIZES[0], deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  await spyFeel(context);
  // «Подключение» opens by itself on a phone's first sign-in (D-190): this one has seen it
  await context.addInitScript(([userId]) => window.localStorage.setItem(`pulse.setup.v1.${userId}`, JSON.stringify({ seen: new Date().toISOString() })), [HEAD]);
  const page = await context.newPage();
  const errors: string[] = [];
  const writes: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/version") return route.continue();
    if (route.request().method() !== "GET" && !url.pathname.startsWith("/api/push/")) writes.push(`${route.request().method()} ${url.pathname}`);
    return json(route, url.pathname === "/api/me" ? { profile: day.me } : {});
  });
  await page.route("**/auth/v1/**", (route) => json(route, {}));
  await page.route("**/rest/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/rest/v1/")[1] ?? "";
    const method = request.method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (table.startsWith("rpc/")) return json(route, table === "rpc/my_daily_report" || table === "rpc/team_daily_report_day" ? null : []);
    if (method !== "GET" && method !== "HEAD") {
      writes.push(`${method} ${table}`);
      return json(route, [], 201);
    }
    if (method === "HEAD") return route.fulfill({ status: 200, headers: { "content-range": "*/0", "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" } });
    const single = (request.headers().accept ?? "").includes("vnd.pgrst.object");
    const by = (rows: Record<string, unknown>[], key: string) => {
      const filter = url.searchParams.get(key);
      if (!filter) return rows;
      if (filter.startsWith("eq.")) return rows.filter((row) => String(row[key]) === filter.slice(3));
      if (filter.startsWith("neq.")) return rows.filter((row) => String(row[key]) !== filter.slice(4));
      if (filter.startsWith("in.")) {
        const set = filter.slice(4, -1).split(",").map((value) => value.replace(/^"|"$/g, ""));
        return rows.filter((row) => set.includes(String(row[key])));
      }
      return rows;
    };
    const answer = (rows: Record<string, unknown>[]) => (single ? (rows[0] ? json(route, rows[0]) : json(route, { code: "PGRST116", message: "no rows", details: "", hint: null }, 406)) : json(route, rows));
    if (table === "profiles") return answer(by(day.people, "id"));
    if (table === "departments") return answer(day.departments);
    if (table === "tasks") return answer(["id", "assignee_id", "author_id", "status", "department_id"].reduce((rows, key) => by(rows, key), day.tasks as Record<string, unknown>[]));
    return answer([]);
  });
  await page.clock.install({ time: AT_15 });
  await page.goto(`${APP_URL}/dev/head-feed`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  const came = await until(async () => (await page.getByTestId("home-head").count()) > 0, 30_000);
  record("настоящая страница: руководитель с отделом получает новый экран", came);
  if (came) {
    await settle(page, 1_800);
    const line = (await text(page, "head-headline")) ?? "";
    record("настоящая страница: вердикт по задачам отдела", line === "1 просрочка, 1 ждёт решения", line);
    const decisionsHead = Number((await page.getByTestId("head-moves-decisions").count()) > 0 ? await page.getByTestId("head-moves-decisions").first().getAttribute("data-count") : "0");
    record("настоящая страница: плитки и заголовок решений считают те же задачи", (await tile(page, "late")) === 1 && decisionsHead === 1 && (await tile(page, "review")) === 1 && (await tile(page, "untaken")) === 1 && (await tile(page, "working")) === 1);
    record("настоящая страница: «Люди отдела · 4» — без него самого и без директора", (await rowCount(page, "head-people-fold")) === 4, `в строке ${await rowCount(page, "head-people-fold")}`);
    record("настоящая страница: его собственные дела — строкой под отделом", await until(async () => (await page.getByTestId("head-own-fold").count()) > 0, 12_000));
    await shot(page, "live", true);
  }
  record("настоящая страница: экран не упал", errors.length === 0, errors[0] ?? "");
  record("настоящая страница: ни одной записи экран сам не сделал", writes.length === 0, writes.slice(0, 3).join(" · "));
  if (came) {
    // the keys of the real page are the real ones (`useTaskActions`): here «Принять» has its sound
    const entered = await felt(page);
    record("настоящая страница: экран открылся — ни звука, ни вибрации", none(entered), sayFelt(entered));
    const accepted = await feltDuring(page, () => page.locator("[data-testid='head-decision'] [data-testid='task-action-approve']").first().click(), 1_600);
    record("настоящая страница: «Принять» — одна вибрация и один звук «закрыто»", once(accepted, "done"), sayFelt(accepted));
    // «Отменить» puts the card back: the tap ticks and sounds «назад», and nobody is told «пришло»
    const undo = page.getByRole("button", { name: "Отменить" });
    if ((await undo.count()) > 0) {
      const undone = await feltDuring(page, () => undo.first().click(), 2_400);
      const back = await until(async () => (await page.locator("[data-testid='head-decision'] [data-testid='task-action-approve']").count()) > 0, 3_000);
      record("настоящая страница: «Отменить» вернул карточку — тик и звук «назад», новости «пришло» нет", back && once(undone, "back") && (await page.getByTestId("head-news").count()) === 0, sayFelt(undone));
    } else {
      record("настоящая страница: «Отменить» после «Принять»", false, "тоста нет");
    }
    record("настоящая страница: и после нажатий запись не ушла — «Отменить» успел", writes.length === 0, writes.slice(0, 3).join(" · "));
    // the folded rows open in place on the real page too
    await unfold(page, "head-people-fold");
    record("настоящая страница: раскрытые «Люди отдела» — четыре кружка", (await page.getByTestId("head-person").count()) === 4, `кружков ${await page.getByTestId("head-person").count()}`);
    await unfold(page, "head-own-fold");
    const ownCards = await until(async () => (await drawn(page, "[data-testid='home-my-work']")) > 0, 6_000);
    record("настоящая страница: раскрытые «Ваши дела» — его поручение от директора", ownCards && (await page.locator("#head-own-work [data-task]").count()) === Math.max(0, await rowCount(page, "head-own-fold")), `в строке ${await rowCount(page, "head-own-fold")}, карточек ${await page.locator("#head-own-work [data-task]").count()}`);
    await shot(page, "live-open", true);
  }
  await context.close();
}

/* ---- the memory of the screen: what the hand opened is there in the first frame after «Назад» ------ */
type HomeState = { home: boolean; rows: string; decision: string; group: string; people: number; own: number; rating: number; height: number; scroll: number };
type Frame = HomeState | { mark: true };

async function remembers(browser: Browser) {
  const context = await browser.newContext({ viewport: SIZES[0], deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  // what of the screen is the hand's: the rows, the group of people, the decision card that stand open
  await context.addInitScript((ids) => {
    (window as unknown as { homeState: () => HomeState }).homeState = () => ({
      home: document.querySelector("[data-testid='home-head']") !== null,
      rows: ids.map((id) => (document.querySelector(`[data-testid="${id}"]`)?.getAttribute("aria-expanded") === "true" ? "1" : "0")).join(""),
      decision: Array.from(document.querySelectorAll("[data-testid='head-decision'] [data-task][data-open]"), (node) => node.getAttribute("data-task")).join(","),
      group: Array.from(document.querySelectorAll("[data-testid='head-people-group']"), (node) => (node.hasAttribute("data-open") ? "1" : "0")).join(""),
      people: document.querySelectorAll("[data-testid='head-person']").length,
      own: document.querySelectorAll("#head-own-work [data-task]").length,
      rating: document.querySelectorAll("[data-testid='head-rating']").length,
      height: document.documentElement.scrollHeight,
      scroll: Math.round(window.scrollY),
    });
  }, DAY_FOLDS);
  const page = await context.newPage();
  const errors: string[] = [];
  const leaks: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/rest/v1/") || url.pathname.startsWith("/storage/v1/") || (url.pathname.startsWith("/api/") && request.method() !== "GET")) leaks.push(`${request.method()} ${url.pathname}`);
  });
  const state = () => page.evaluate(() => (window as unknown as { homeState: () => HomeState }).homeState());
  const hand = (one: HomeState) => `${one.rows}|${one.decision}|${one.group}|${one.people}|${one.own}|${one.rating}`;
  try {
    await page.clock.install({ time: AT_15 });
    await page.goto(`${APP_URL}/dev/home-task?who=head&case=big`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.getByTestId("home-head").waitFor({ state: "visible", timeout: 60_000 });
    await settle(page, 2_000);
    // the hand opens every folded row, a group of people and a decision card the screen keeps folded
    for (const id of DAY_FOLDS) await unfold(page, id);
    const group = page.locator("[data-testid='head-people-group'] > button").first();
    await group.scrollIntoViewIfNeeded();
    await group.click();
    await settle(page, 500);
    const folded = page.locator("[data-testid='head-decision'] [data-task]:not([data-open]) > button").last();
    await folded.scrollIntoViewIfNeeded();
    await folded.click();
    await settle(page, 700);
    // a task far down the page: his own work under «Ваши дела»
    const link = page.locator("#head-own-work a[href^='/tasks/'], [data-testid='head-nudge-row'] a[href^='/tasks/']").last();
    await link.scrollIntoViewIfNeeded();
    await settle(page, 500);
    const before = await state();
    record("память: рукой раскрыты четыре строки, группа людей и карточка решения", before.rows === "1111" && before.group.includes("1") && before.decision !== "" && before.people > 0 && before.rating === 1 && before.scroll > 0, hand(before));
    // every frame from here on says what stands on the screen (a string: the runner's transform wraps a
    // named function in a helper the page does not have)
    await page.evaluate("window.homeFrames = []; (function tick() { window.homeFrames.push(window.homeState()); requestAnimationFrame(tick); })();");
    await link.tap();
    const opened = await until(async () => (await page.locator("main [data-testid='task-screen']").count()) === 1, 20_000);
    await settle(page, 900);
    await page.evaluate(() => (window as unknown as { homeFrames: Frame[] }).homeFrames.push({ mark: true }));
    await page.getByRole("button", { name: "Назад" }).first().tap();
    await until(async () => (await state()).home, 10_000);
    await settle(page, 1_500);
    const frames = await page.evaluate(() => (window as unknown as { homeFrames: Frame[] }).homeFrames);
    const after = frames.slice(frames.findIndex((one) => "mark" in one) + 1).filter((one): one is HomeState => !("mark" in one) && one.home);
    const first = after[0];
    const last = after.at(-1);
    record("память: экран задачи открылся и «Назад» вернул главный", opened && first !== undefined, `кадров после возврата: ${after.length}`);
    if (first && last) {
      record("память: раскрытое рукой раскрыто в первом же кадре после «Назад»", hand(first) === hand(before), `было ${hand(before)} · первый кадр ${hand(first)}`);
      record("память: экран той же высоты в первом кадре — прокрутке есть куда вернуться", first.height === before.height, `${before.height} → ${first.height}`);
      record("память: прокрутка на том же месте", Math.abs(last.scroll - before.scroll) <= 2, `${before.scroll} → ${first.scroll} → ${last.scroll}`);
      const kinds = new Set(after.map((one) => `${hand(one)}|${one.height}`));
      record("память: после возврата экран не перестраивается — один вид во всех кадрах", kinds.size === 1, `видов: ${kinds.size}`);
    }
    // a live update folds nothing the hand opened
    await page.getByTestId("sandbox-arrive").evaluate((node) => (node as HTMLElement).click());
    await settle(page, 2_500);
    const live = await state();
    record("память: живое обновление не складывает раскрытое рукой", live.rows === before.rows && live.group === before.group && live.decision === before.decision, `было ${hand(before)} · стало ${hand(live)}`);
    await shot(page, "act-memory", true);
  } finally {
    pageErrors.push(...errors.map((text) => `память: ${text}`));
    leaked.push(...leaks.map((text) => `память: ${text}`));
    await context.close();
  }

  // a card opened by hand and decided leaves; the next one that waits opens by itself
  const { page: desk, close } = await open(browser, "decisions");
  try {
    await settle(desk);
    // the card that asks for a later deadline: folded under the first one, one key settles it
    const pick = desk.locator("[data-testid='head-decision'][data-stage='time']").first();
    const id = await pick.locator("[data-task]").first().getAttribute("data-task");
    const wasOpen = (await pick.locator("[data-task][data-open]").count()) === 1;
    if (!wasOpen) {
      await pick.scrollIntoViewIfNeeded();
      await pick.locator("button").first().click();
      await settle(desk, 600);
    }
    const one = await desk.locator("[data-testid='head-decision'] [data-task][data-open]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
    record("память: раскрытая рукой карточка решения — одна раскрытая на экране", !wasOpen && one.length === 1 && one[0] === id, `раскрыто: ${one.length}`);
    const key = pick.locator("[data-testid^='task-action-']").first();
    const keyName = (await key.count()) > 0 ? (((await key.textContent()) ?? "").trim()) : "";
    if (keyName) await key.click();
    const next = await until(async () => {
      const now = await desk.locator("[data-testid='head-decision'] [data-task][data-open]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
      return now.length === 1 && now[0] !== id && (await desk.locator(`[data-testid='head-decision'] [data-task="${id}"]`).count()) === 0;
    }, 6_000);
    record("память: решённая карточка ушла — следующая раскрылась сама", keyName !== "" && next, `кнопка «${keyName}»`);
  } finally {
    await close();
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });

  // ---- every day at both sizes: the line, the numbers, the width ------------------------------------
  for (const size of SIZES) {
    for (const [name, line] of Object.entries(CASES)) {
      await run(`${name} · ${size.name}`, async () => {
        const { page, close } = await open(browser, name, size);
        await settle(page, 1_600);
        if (line === null) {
          record(`${name} · ${size.name}: скелет в геометрии экрана`, (await page.getByTestId("home-head-skeleton").count()) === 1);
          await shot(page, `${name}-${size.name}-fold`);
          await shot(page, `${name}-${size.name}`, true);
        } else {
          const said = (await text(page, "head-headline")) ?? "";
          record(`${name} · ${size.name}: вердикт «${line}»`, said === line, said);
          if ((await page.getByTestId("head-tiles").count()) > 0) {
            // one word and one number: the line, the head of each group, its cards and the tile
            const whole = `${said}, ${(await text(page, "head-rest")) ?? ""}`;
            const late = numberBefore(whole, "просроч");
            const waits = numberBefore(whole, "(?:ждёт|ждут) решения");
            const headOf = async (key: string) => Number((await page.getByTestId(`head-moves-${key}`).count()) > 0 ? await page.getByTestId(`head-moves-${key}`).first().getAttribute("data-count") : "0");
            const moreOf = async (id: string) => Number(/Ещё (\d+)/.exec((await text(page, id)) ?? "")?.[1] ?? "0");
            const lateCards = (await page.locator("[data-testid='head-decision'][data-stage='overdue']").count()) + (await moreOf("head-late-more"));
            const waitCards = (await page.locator("[data-testid='head-decision']:not([data-stage='overdue'])").count()) + (await moreOf("head-decisions-more"));
            const away = name === "away";
            record(
              `${name} · ${size.name}: вердикт, заголовок, карточки и плитка — одно число`,
              away || ((await tile(page, "late")) === late && (await headOf("late")) === late && lateCards === late && (await headOf("decisions")) === waits && waitCards === waits),
              `просрочено: вердикт ${late}, заголовок ${await headOf("late")}, карточек ${lateCards}, плитка ${await tile(page, "late")} · решения: вердикт ${waits}, заголовок ${await headOf("decisions")}, карточек ${waitCards}`,
            );
            // four tiles, the states of a task; what waits for his decision is the head of its cards, not a fifth tile
            const tiles = await page.locator("[data-testid='head-tiles'] > *").evaluateAll((nodes) => nodes.map((node) => (node.getAttribute("data-testid") ?? "").replace("head-tile-", "")));
            record(`${name} · ${size.name}: плиток четыре — «Ждут решения» плиткой не повторяется`, tiles.join(",") === TILES.join(","), tiles.join(", "));
            // a label is 13 px on one line; a tile with nothing in it shows no figure — «Просрочено» a tick
            const looks = await page.locator("[data-testid='head-tiles'] > *").evaluateAll((nodes) =>
              nodes.map((node) => {
                const label = node.querySelector("[data-tile-label]") as HTMLElement | null;
                const blank = node.querySelector("[data-testid='tile-blank']") as HTMLElement | null;
                return {
                  key: (node.getAttribute("data-testid") ?? "").replace("head-tile-", ""),
                  value: Number(node.getAttribute("data-value")),
                  font: label ? getComputedStyle(label).fontSize : "",
                  lines: label ? Math.round(label.getBoundingClientRect().height / 16) : 0,
                  sign: node.querySelector("svg") !== null,
                  tick: node.querySelector("[data-testid='tile-calm']") !== null,
                  hidden: blank !== null && getComputedStyle(blank).opacity === "0",
                  key_: node.tagName === "BUTTON",
                };
              }),
            );
            record(`${name} · ${size.name}: подпись плитки — 13 px в одну строку, у каждой значок`, looks.every((one) => one.font === "13px" && one.lines === 1 && (one.sign || one.value > 99)), looks.map((one) => `${one.key} ${one.font}×${one.lines}`).join(" · "));
            record(
              `${name} · ${size.name}: пустая плитка — без цифры и не кнопка (у «Просрочено» — галочка), с числом — открывает свой список`,
              looks.every((one) => (one.value > 0 ? one.key_ && !one.tick && !one.hidden : !one.key_ && (one.key === "late" ? one.tick : one.hidden))),
              looks.map((one) => `${one.key} ${one.value}${one.tick ? " ✓" : one.hidden ? " —" : ""}`).join(" · "),
            );
            if (late > 0 && waits > 0) {
              // the order of the cards is the order of the words: the late first, and the first decision stands open
              const lateTop = (await page.getByTestId("head-moves-late").boundingBox())?.y ?? -1;
              const waitTop = (await page.getByTestId("head-moves-decisions").boundingBox())?.y ?? -1;
              // the words are looked for in the whole line: the line holds two things, the third is said under it («и ещё»)
              record(`${name} · ${size.name}: просрочка стоит над решениями — как в вердикте`, whole.indexOf("просроч") < whole.indexOf("решения") && lateTop > 0 && lateTop < waitTop, `${Math.round(lateTop)} / ${Math.round(waitTop)}`);
              record(`${name} · ${size.name}: первая карточка решения открыта — «Принять» в один тап`, (await page.locator("[data-testid='head-decision']:not([data-stage='overdue']) [data-testid^='task-action-']").count()) > 0);
            }
            const clipped = await page.evaluate(() => Array.from(document.querySelectorAll("[data-testid='head-tiles'] [data-tile-label], [data-testid='head-person-name']")).filter((node) => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight + 1).map((node) => node.textContent));
            record(`${name} · ${size.name}: ни одна подпись плитки и ни одно имя под кружком не обрезаны`, clipped.length === 0, clipped.join(" · "));
            // how busy the people are is said by their own row (folded) or over their circles (open)
            const load = (await text(page, "head-people-load")) ?? (await text(page, "head-people-fold-hint")) ?? "";
            record(`${name} · ${size.name}: «В работе» считает задачи, занятость людей — в строке «Люди отдела»`, !/занят/.test((await text(page, "head-tile-working")) ?? "") && /заняты/.test(load), load);
            // one base for every number of people: the department without himself — the line on top, the row, «из N»
            const hello = (await text(page, "head-verdict")) ?? "";
            const helloCount = numberBefore(hello, "челов");
            const peopleCount = await rowCount(page, "head-people-fold");
            const ofCount = Number(/заняты:? \d+ из (\d+)/.exec(load)?.[1] ?? "-1");
            record(`${name} · ${size.name}: людей в шапке, в строке «Люди отдела» и в «заняты N из M» — одно число`, helloCount === peopleCount && ofCount === peopleCount, `шапка ${helloCount}, строка ${peopleCount}, «из» ${ofCount}`);
            // whoever is not at work is named in words beside the reports' «N из M», so the row closes with the people
            const reportsOf = /(\d+) из (\d+)/.exec((await text(page, "head-reports-fold-count")) ?? "");
            const reportsAway = Number(/не ждём: (\d+)/.exec((await text(page, "head-reports-fold-hint")) ?? "")?.[1] ?? "0");
            if (reportsOf) record(`${name} · ${size.name}: «Отчёты N из M» и «не ждём» вместе дают людей отдела`, Number(reportsOf[2]) + reportsAway === peopleCount, `из ${reportsOf[2]} + не ждём ${reportsAway} = людей ${peopleCount}`);
            // the week's number stands beside its word, in the row's one line
            if ((await page.getByTestId("head-week-fold").count()) > 0) {
              const week = (await text(page, "head-week-fold-hint")) ?? "";
              record(`${name} · ${size.name}: «Неделя отдела» — число рядом со словом, отдельной цифры справа нет`, (await page.getByTestId("head-week-fold-count").count()) === 0 && /^(\d+ очк|очков за неделю пока нет)/.test(week), week);
            }
          }
          // «Новая задача» is the screen's accent only on a day when nothing waits for him
          const giveKey = (await page.getByTestId("head-give").count()) > 0 ? await page.getByTestId("head-give").first().getAttribute("data-key") : null;
          const asked = (await page.getByTestId("head-decision").count()) + (await page.locator("[data-testid='head-own-call'] [data-task]").count()) + (await page.getByTestId("head-nudge-row").count());
          if ((await page.getByTestId("head-give").count()) > 0) record(`${name} · ${size.name}: «Новая задача» бирюзовая только когда ничего не ждёт`, (giveKey === "plain") === asked > 0, `ждёт ${asked}, вид «${giveKey ?? "акцент"}»`);
          const accents = await page.locator("[data-testid='home-head'] .btn-primary").evaluateAll((nodes) => nodes.filter((node) => (node as HTMLElement).offsetParent !== null && !node.closest("[data-key]") && !node.hasAttribute("data-key") && !node.closest("[data-testid='home-ether']")).length);
          record(`${name} · ${size.name}: бирюзовая кнопка на экране одна`, accents <= 1, `бирюзовых ${accents}`);
          // the phone's own line stands right under the state while no push reaches the phone — under the
          // cards on a day when two kinds of them stand on top; it is on the screen once
          const setups = await drawn(page, "[data-testid='setup-entry']");
          const setupTop = (await page.getByTestId("home-setup-top").count()) > 0 ? ((await page.getByTestId("home-setup-top").boundingBox())?.y ?? -1) : -1;
          const actionsTop = (await page.getByTestId("head-actions").count()) > 0 ? ((await page.getByTestId("head-actions").boundingBox())?.y ?? -1) : -1;
          const kinds = Number((await page.locator("[data-testid='head-own-call'] [data-task]").count()) > 0) + Number((await page.getByTestId("head-moves-late").count()) > 0) + Number((await page.getByTestId("head-moves-decisions").count()) > 0);
          const tilesY = (await page.getByTestId("head-tiles").count()) > 0 ? ((await page.getByTestId("head-tiles").boundingBox())?.y ?? -1) : -1;
          record(
            `${name} · ${size.name}: «Настроить телефон» — одна, под строкой состояния (в день с двумя видами карточек — под ними, над плитками)`,
            setups === 1 && setupTop > 0 && (kinds >= 2 ? setupTop > actionsTop && (tilesY < 0 || setupTop < tilesY) : actionsTop < 0 || setupTop < actionsTop),
            `строк ${setups}, видов карточек ${kinds}, строка ${Math.round(setupTop)}, ходы ${Math.round(actionsTop)}, плитки ${Math.round(tilesY)}`,
          );
          // top to bottom by what asks for him first; the week of points closes the screen
          const blocks = await standing(page);
          const inOrder = blocks.every((id, index) => index === 0 || ORDER.indexOf(blocks[index - 1]) < ORDER.indexOf(id));
          record(`${name} · ${size.name}: блоки стоят по порядку, экран закрывают его день и «Все дела»`, inOrder && blocks.at(-1) === "head-all-tasks" && blocks.at(-2) === "home-my-day", blocks.join(" → "));
          // «Эфир» and «Все дела» are plain rows at the foot, each once
          record(`${name} · ${size.name}: «Эфир» и «Все дела» — обычными строками внизу, по одной`, (await drawn(page, "[data-testid='home-link-ether']")) === 1 && (await drawn(page, "[data-testid='head-all-tasks']")) === 1 && (await drawn(page, "[data-testid='home-all-tasks']")) === 0);
          // the first screen, with the brand bar over it and the tab bar under it
          const bar = await barTop(page);
          const give = await bottomOf(page, "[data-testid='head-give']");
          record(`${name} · ${size.name}: «Новая задача» на первом экране, над панелью`, name === "nobody" || (give !== null && give <= bar - OVER_BAR), `низ ${give}, панель ${bar}`);
          // the first card under his moves is whole on the first screen and its key stands over the tab
          // bar — on the day when an unread «Эфир» and the late tasks both stand over the first decision
          // too: there the key is whole over the bar, with a smaller gap
          const firstCard = await bottomOf(page, "[data-testid='head-own-call'] [data-task], [data-testid='head-decision']");
          const firstKey = await bottomOf(page, "[data-testid='head-own-call'] [data-testid^='task-action-'], [data-testid='head-decision'] [data-testid^='task-action-']");
          if (firstCard !== null) {
            const crowded = blocks.includes("home-ether") && blocks.includes("head-moves-late");
            record(`${name} · ${size.name}: первая карточка целиком на первом экране, её главная кнопка над панелью`, firstCard <= bar - OVER_BAR && firstKey !== null && firstKey <= bar - (crowded ? OVER_BAR_CROWDED : OVER_BAR), `низ карточки ${firstCard}, кнопки ${firstKey}, панель ${bar}`);
          }
          record(`${name} · ${size.name}: на карточке решения не больше трёх кнопок`, (await page.locator("[data-testid='head-decision'] [data-testid^='task-action-']").count()) <= 3);
          // a slot nothing is drawn into holds no room, and a card in it is never repeated below
          const slotBox = await page.getByTestId("head-own-call").boundingBox();
          const liftedIds = await page.locator("[data-testid='head-own-call'] [data-task]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
          const twice = await page.evaluate((ids) => ids.some((id) => document.querySelectorAll(`[data-task="${id}"]`).length !== 1), liftedIds);
          record(`${name} · ${size.name}: своё поручение наверху стоит один раз, пустое место не держит`, !twice && (liftedIds.length > 0 || slotBox === null || slotBox.height === 0), `карточек ${liftedIds.length}`);
          // everything of his own that calls stands on top; «Ваши дела» below keeps what goes in time and what is handed in
          // ---- what does not wait for his tap is folded; the day is short
          const screens = await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
          record(`${name} · ${size.name}: экран не длиннее ${SCREENS} экрана`, screens <= SCREENS, `${screens.toFixed(2)} экрана`);
          const rows = await page.evaluate((ids) => ids.map((id) => document.querySelector(`[data-testid="${id}"]`)).filter((node) => node !== null).map((node) => ({ id: node.getAttribute("data-testid") ?? "", height: Math.round(node.getBoundingClientRect().height), open: node.getAttribute("aria-expanded") === "true" })), FOLDS);
          if (rows.length > 0) {
            record(`${name} · ${size.name}: свёрнутые строки — по 60 px, под палец`, rows.every((row) => row.height === 60), rows.map((row) => `${row.id} ${row.height}`).join(" · "));
            const cut = await page.evaluate(() => Array.from(document.querySelectorAll("[data-testid$='-fold'] .truncate")).filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent ?? ""));
            record(`${name} · ${size.name}: слова свёрнутых строк не обрезаны`, cut.length === 0, cut.join(" · "));
            // the people stand open by themselves on a day when nothing waits for him, and only then
            const waiting = (await page.getByTestId("head-decision").count()) + liftedIds.length + (await page.getByTestId("head-nudge-row").count());
            const people = rows.find((row) => row.id === "head-people-fold");
            // («Сдано директору» has a rule of its own, as the people: open by itself once nothing calls)
            const others = rows.filter((row) => row.id !== "head-people-fold" && row.id !== "head-relay-handed");
            record(`${name} · ${size.name}: «Люди отдела» открыты сами, только когда ничего не ждёт; остальные строки свёрнуты`, (people === undefined || people.open === (waiting === 0)) && others.every((row) => !row.open), `ждёт ${waiting} · ${rows.map((row) => `${row.id} ${row.open ? "открыта" : "свёрнута"}`).join(" · ")}`);
          }
          await shot(page, `${name}-${size.name}-fold`);
          await shot(page, `${name}-${size.name}`, true);
          // «Ваши дела · N» opens in place: as many cards as the row says, and none of them calls
          if (await unfold(page, "head-own-fold")) {
            const counted = Math.max(0, await rowCount(page, "head-own-fold"));
            const below = await page.locator("#head-own-work [data-task]").count();
            const calling = await page.locator("#head-own-work [data-task][data-stage]").evaluateAll((nodes, stages) => nodes.filter((node) => stages.includes(node.getAttribute("data-stage") ?? "")).length, CALLING);
            record(`${name} · ${size.name}: всё своё зовущее — наверху, в «Ваших делах» только спокойное`, calling === 0, `зовущих ниже ${calling}, наверху ${liftedIds.length}`);
            record(`${name} · ${size.name}: «Ваши дела · N» — столько же карточек под строкой`, below === counted, `в строке ${counted}, карточек ${below}`);
            // under the row — his quiet orders and nothing else: no «Главное сейчас», no deadline card, no rows of his day
            const inside = await page.locator("#head-own-work").evaluate((node) => ({ main: /Главное сейчас/.test(node.textContent ?? ""), deadline: node.querySelectorAll("[data-testid='home-deadline-order']").length, day: node.querySelectorAll("[data-testid='home-my-day'], [data-testid='setup-entry'], [data-testid='home-link-ether']").length }));
            record(`${name} · ${size.name}: в «Ваших делах» только карточки дел — без «Главное сейчас», без строк дня`, !inside.main && inside.deadline === 0 && inside.day === 0, JSON.stringify(inside));
          }
        }
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        record(`${name} · ${size.name}: ничего не шире телефона`, !wide);
        await close();
      });
    }
  }

  // ---- «Принять»: one tap on the first screen ---------------------------------------------------------
  await run("принять", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    const accept = page.locator("[data-testid='head-decision'] button", { hasText: "Принять" }).first();
    const box = await accept.boundingBox();
    const bar = await barTop(page);
    record("принять: кнопка на первом экране, над панелью", box !== null && box.y + box.height <= bar - OVER_BAR, box ? `низ ${Math.round(box.y + box.height)}, панель ${bar}` : "нет кнопки");
    const before = await page.getByTestId("head-decision").count();
    const decided = await accept.evaluate((node) => node.closest("[data-task]")?.getAttribute("data-task") ?? "");
    // what stands where is written down by the page itself, change by change: the answers are quicker than a script's eye
    await page.evaluate((id) => {
      type Seen = { at: number; stamp: boolean; onDecided: boolean; held: boolean; open: string[]; waits: number };
      const log: Seen[] = [];
      const store = window as unknown as { __decided?: { log: Seen[]; pressed: number } };
      store.__decided = { log, pressed: 0 };
      let last = "";
      const root = document.querySelector("[data-testid='head-decisions']") ?? document.body;
      // an unnamed callback: the runner's helper for named functions does not exist on the page
      new MutationObserver(() => {
        const stamp = document.querySelector("[data-testid='head-stamp'], [data-testid='home-stamp']");
        const seen = {
          stamp: stamp !== null,
          onDecided: stamp?.closest("[data-testid='head-decision']")?.querySelector(`[data-task='${id}']`) != null,
          // the decided card stands for its answer; once its leaving has begun it is only a picture going out
          // (a row that is leaving is popped out of the list's flow and marked so by the list)
          held: document.querySelector(`[data-task='${id}'][data-gone]`) !== null && document.querySelector(`[data-motion-pop-id] [data-task='${id}']`) === null,
          open: Array.from(document.querySelectorAll("[data-testid='head-decision'] [data-task][data-open]")).map((node) => node.getAttribute("data-task") ?? ""),
          waits: document.querySelectorAll("[data-testid='head-decision'] [class*='waits']").length,
        };
        const said = JSON.stringify(seen);
        if (said === last) return;
        last = said;
        log.push({ at: store.__decided!.pressed ? Math.round(performance.now() - store.__decided!.pressed) : -1, ...seen });
      }).observe(root, { subtree: true, childList: true, attributes: true });
      document.addEventListener("click", () => (store.__decided!.pressed ||= performance.now()), true);
    }, decided);
    await accept.click();
    await until(async () => (await page.locator(`[data-task='${decided}']`).count()) === 0 && (await page.locator("[data-testid='head-decision'] [data-task][data-open]").count()) === 1, 4_000);
    // the next card's keys do not take a tap while they wait: the count of decisions stays
    const waitsNow = await page.locator("[data-testid='head-decision'] [data-task][data-open] [class*='waits']").count();
    const leftBefore = Number(await page.getByTestId("head-decisions").getAttribute("data-count"));
    if (waitsNow > 0) await page.locator("[data-testid='head-decision'] [data-task][data-open] [data-testid^='task-action-']").first().click({ force: true, timeout: 1_000 }).catch(() => undefined);
    const leftAfter = Number(await page.getByTestId("head-decisions").getAttribute("data-count"));
    await until(async () => (await page.locator("[data-testid='head-decision'] [class*='waits']").count()) === 0, 3_000);
    await settle(page, 200);
    type Seen = { at: number; stamp: boolean; onDecided: boolean; held: boolean; open: string[]; waits: number };
    const seen = await page.evaluate(() => (window as unknown as { __decided: { log: Seen[] } }).__decided.log);
    const after = seen.filter((one) => one.at >= 0);
    const stamped = after.filter((one) => one.stamp);
    // the answer plays on the very card it was given on, which stands in its place while it does
    record(
      "принять: штамп играет на самой решённой карточке, пока она стоит на месте, — следующая ещё не раскрыта",
      stamped.length > 0 && stamped.every((one) => one.onDecided) && after.filter((one) => one.held).every((one) => one.stamp && one.open.join() === decided),
      `кадров со штампом ${stamped.length}, на своей карточке ${stamped.filter((one) => one.onDecided).length}`,
    );
    // then it leaves, and only then the next one opens — and its keys wake a moment later
    const next = after.find((one) => one.open.some((id) => id !== decided));
    const stoodFrom = after.find((one) => one.held)?.at ?? -1;
    const heldTill = stoodFrom < 0 ? -1 : (after.find((one) => one.at > stoodFrom && !one.held)?.at ?? -1);
    const woke = next ? after.find((one) => one.at > next.at && one.waits === 0) : undefined;
    record("принять: решённая стоит ~0,3 с, следующая раскрывается после её ухода", next !== undefined && !next.held && heldTill >= 250 && next.at - heldTill >= 100, `стояла до ${heldTill} мс, следующая раскрылась на ${next?.at ?? -1} мс`);
    record("принять: кнопки раскрывшейся карточки ~0,6 с не принимают касание", next !== undefined && next.waits > 0 && woke !== undefined && woke.at - next.at >= 500 && waitsNow > 0 && leftAfter === leftBefore, `ждали ${woke && next ? woke.at - next.at : -1} мс, касание в это время: решений ${leftBefore} → ${leftAfter}`);
    record("принять: карточка ушла, вердикт пересчитан", (await until(async () => (await page.getByTestId("head-decision").count()) === before - 1)) && (await text(page, "head-headline")) === "3 ждут решения, 1 не принята давно", (await text(page, "head-headline")) ?? "");
    record("принять: «Отменить» на пять секунд", await until(async () => (await page.getByRole("button", { name: "Отменить" }).count()) > 0, 2_000));
    await shot(page, "act-accept");
    await close();
  });

  // ---- his own order from the director: its card with its keys among his moves, one tap ----------------
  await run("своё поручение", async () => {
    const { page, close } = await open(browser, "own");
    await settle(page, 1_600);
    const slot = page.getByTestId("head-own-call");
    const lifted = slot.getByTestId("home-lifted");
    const accept = lifted.getByTestId("task-action-accept");
    const box = (await accept.count()) === 1 ? await accept.boundingBox() : null;
    const bar = await barTop(page);
    record("своё поручение: «Принял» на первом экране над панелью, карточкой среди его ходов", box !== null && box.y + box.height <= bar - OVER_BAR, box ? `низ ${Math.round(box.y + box.height)}, панель ${bar}` : "нет кнопки");
    // his own order calls: the screen is not green, the line says so before the department's state
    record("своё поручение: вердикт не зелёный — «ждут вас лично», отдел — строкой под ним", (await page.getByTestId("home-head").getAttribute("data-verdict")) === "move" && /Отдел в порядке/.test((await text(page, "head-verdict")) ?? ""), (await text(page, "head-verdict")) ?? "");
    const id = (await lifted.locator("[data-task]").count()) > 0 ? await lifted.locator("[data-task]").first().getAttribute("data-task") : null;
    record("своё поручение: карточка на экране одна, с тремя кнопками самое большее", id !== null && (await page.locator(`[data-task="${id}"]`).count()) === 1 && (await lifted.first().locator("[data-testid^='task-action-']").count()) <= 3);
    // every order of his own that calls is a card on top, in the order of what waits longest for a tap
    const stages = await slot.locator("[data-task]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-stage")));
    const slotBottom = (await bottomOf(page, "[data-testid='head-own-call']")) ?? -1;
    const tilesAt = (await page.getByTestId("head-tiles").boundingBox())?.y ?? -1;
    record("своё поручение: новое, доработка и близкий срок — карточками наверху, над плитками отдела", stages.join(",") === "waiting,rework,soon" && slotBottom > 0 && slotBottom < tilesAt, `${stages.join(",")} · низ ${slotBottom}, плитки ${Math.round(tilesAt)}`);
    // «Ваши дела» is a folded row here: what waits for him is on top, the row says so; opened, it repeats none of them
    const ownHint = (await text(page, "head-own-fold-hint")) ?? "";
    const ownOpened = await unfold(page, "head-own-fold");
    await slot.scrollIntoViewIfNeeded();
    const belowIds = await page.locator("#head-own-work [data-task]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
    const liftedNow = await slot.locator("[data-task]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
    record("своё поручение: в «Ваших делах» — одно спокойное, карточки сверху в них не повторяются", ownOpened && ownHint === "1 в работе" && belowIds.length === 1 && belowIds.every((one) => !liftedNow.includes(one)), `«${ownHint}» · ниже ${belowIds.length}`);
    // what he handed in lives in «Сдано директору»: a folded row while his orders call him
    const handedRow = page.getByTestId("head-relay-handed");
    record("своё поручение: сданное — строкой «Сдано директору · 1», свёрнутой, пока его поручения зовут", (await rowCount(page, "head-relay-handed")) === 1 && (await handedRow.getAttribute("aria-expanded")) === "false" && /Собрать заявки/.test((await text(page, "head-relay-handed-hint")) ?? ""), `${await rowCount(page, "head-relay-handed")} · ${await handedRow.getAttribute("aria-expanded")} · «${(await text(page, "head-relay-handed-hint")) ?? ""}»`);
    // what else waits for his answer stands over the department's numbers, once
    const words = page.getByTestId("home-words");
    const wordsTop = (await words.count()) === 1 ? ((await words.boundingBox())?.y ?? -1) : -1;
    const tilesTop = (await page.getByTestId("head-tiles").boundingBox())?.y ?? -1;
    record("своё поручение: непрочитанное слово директора — над плитками отдела, одно на экране", wordsTop > 0 && wordsTop < tilesTop && (await page.getByTestId("message-row").count()) === 1, `слово ${Math.round(wordsTop)}, плитки ${Math.round(tilesTop)}`);
    await shot(page, "act-own");
    await accept.click();
    record("своё поручение: «Принял» — ответ на месте кнопки", await until(async () => (await slot.getByTestId("order-settled").count()) > 0, 2_000));
    // taken, it gives the first place to the next one that waits for his tap; with its deadline inside a
    // day it stays on top as «Срок близко», otherwise it goes down to his work — on the screen once either way
    const moved = await until(
      async () =>
        (await slot.locator("[data-task]").first().getAttribute("data-stage")) === "rework" &&
        (await slot.locator("[data-task]").first().getByTestId("task-action-complete").count()) === 1 &&
        (await page.locator(`[data-task="${id}"]`).count()) === 1 &&
        ["soon", "working"].includes((await page.locator(`[data-task="${id}"]`).first().getAttribute("data-stage")) ?? ""),
      8_000,
    );
    const where = (await slot.locator(`[data-task="${id}"]`).count()) === 1 ? "наверху, срок близко" : "в «Ваших делах»";
    record("своё поручение: принятое уступило первое место доработке и стоит на экране один раз", moved, `принятое — ${where}; в гнезде ${await slot.locator("[data-task]").count()}`);
    await shot(page, "act-own-taken");
    await close();
  });

  // ---- the evening, his own report not in: a row under his moves, once ---------------------------------
  await run("свой отчёт", async () => {
    const evening = { query: "&evening", at: AT_15 + 3 * 3_600_000 };
    const { page, close } = await open(browser, "quiet", SIZES[0], evening);
    await settle(page, 1_600);
    const bar = await barTop(page);
    const write = await bottomOf(page, "[data-testid='head-report'] [data-testid='report-due-write']");
    record("свой отчёт вечером: «Написать отчёт» на первом экране, над панелью", write !== null && write <= bar - OVER_BAR, `низ ${write}, панель ${bar}`);
    const asked = await drawn(page, "[data-testid='report-due']");
    const cards = await drawn(page, "[data-testid='home-report-call'], [data-testid='home-report-evening']");
    record("свой отчёт вечером: спрошен на экране один раз — строкой, не карточкой главного дела", (await drawn(page, "[data-testid='head-report'] [data-testid='home-report-row']")) === 1 && asked === 1 && cards === 0, `строк ${asked}, карточек ${cards}`);
    await shot(page, "act-own-report");
    await close();
    // the people who wait for his decision come before his own paper
    const busy = await open(browser, "decisions", SIZES[0], evening);
    await settle(busy.page, 1_600);
    const blocks = await standing(busy.page);
    const at = (id: string) => blocks.indexOf(id);
    record("свой отчёт вечером: стоит под «Ждут решения», над плитками", at("head-moves-decisions") >= 0 && at("head-report") > at("head-moves-decisions") && at("head-report") < at("head-tiles"), blocks.join(" → "));
    const twice = await drawn(busy.page, "[data-testid='report-due']");
    record("свой отчёт вечером при решениях: на экране один раз", twice === 1, `строк ${twice}`);
    await shot(busy.page, "act-own-report-decisions", true);
    await busy.close();
    // his own order waits for a tap: the order is the card on top, the report stays a row under his moves
    const own = await open(browser, "own", SIZES[0], evening);
    await settle(own.page, 1_600);
    const ownBlocks = await standing(own.page);
    record("свой отчёт вечером при своём поручении: карточка поручения выше, отчёт — строкой ниже, один раз", ownBlocks.indexOf("head-own-call") >= 0 && ownBlocks.indexOf("head-own-call") < ownBlocks.indexOf("head-report") && (await drawn(own.page, "[data-testid='report-due']")) === 1, ownBlocks.join(" → "));
    await own.close();
    // through the day nothing of it stands among his moves
    const day = await open(browser, "quiet", SIZES[0], { query: "&evening" });
    await settle(day.page, 1_200);
    record("свой отчёт днём: наверху не стоит", (await drawn(day.page, "[data-testid='head-report']")) === 0 && (await drawn(day.page, "[data-testid='head-report'] [data-testid='report-due'], [data-testid='head-own-call'] [data-testid='report-due']")) === 0);
    await day.close();
  });

  // ---- work arrives: said where the state is said -------------------------------------------------------
  await run("пришло", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    await page.getByTestId("sandbox-arrive").evaluate((node) => (node as HTMLElement).click());
    const said = await until(async () => ((await text(page, "head-news")) ?? "").startsWith("На приёмку · "), 3_000);
    record("пришло: новость на месте вердикта", said, (await text(page, "head-news")) ?? "");
    await shot(page, "act-arrive");
    record("пришло: вердикт вернулся с новым числом", await until(async () => (await text(page, "head-headline")) === "5 ждут решения, 1 не принята давно", 10_000), (await text(page, "head-headline")) ?? "");
    await close();
  });

  // ---- «Напомнить»: once ----------------------------------------------------------------------------------
  await run("напомнить", async () => {
    const { page, close } = await open(browser, "overdue");
    await settle(page);
    const press = page.getByTestId("head-nudge-press").first();
    await press.scrollIntoViewIfNeeded();
    await press.click();
    record("напомнить: тому, кто не принял, — кнопка сменилась на «Напомнил»", await until(async () => (await page.getByTestId("head-nudged").count()) > 0, 2_000));
    // the reports of the day are a folded row with «N из M»; «Напомнить · N» is inside it
    const handed = /(\d+) из (\d+)/.exec((await text(page, "head-reports-fold-count")) ?? "");
    const waited = (await text(page, "head-reports-fold-hint")) ?? "";
    record("напомнить: строка «Отчёты за день» говорит, сколько сдали и кого ждём", handed !== null && /^ждём: /.test(waited), `«${(await text(page, "head-reports-fold-count")) ?? ""}» · «${waited}»`);
    await unfold(page, "head-reports-fold");
    const all = page.getByTestId("head-reports-remind");
    record("напомнить: «Напомнить · N» — внутри раскрытой строки отчётов", (await all.count()) === 1);
    if ((await all.count()) > 0) {
      // «Напомнить · N» and those who have not handed in differ: the row says by how many and why
      const owe = handed ? Number(handed[2]) - Number(handed[1]) : -1;
      const asks = Number(/Напомнить · (\d+)/.exec((await all.first().textContent()) ?? "")?.[1] ?? "1");
      const gap = (await text(page, "head-reports-gap")) ?? "";
      const explained = [...gap.matchAll(/(уже напомнили|не сдали|уважительная причина): (\d+)/g)].reduce((sum, match) => sum + Number(match[2]), 0);
      record("напомнить: число на кнопке и число не сдавших сходятся через причину рядом", owe > 0 && asks + explained === owe && (asks === owe || gap.length > 0), `не сдали ${owe}, на кнопке ${asks}, объяснено ${explained}: «${gap}»`);
      await all.first().click();
      record("напомнить: всем, кто не сдал отчёт, — один раз", (await until(async () => (await page.getByTestId("head-reports-told").count()) > 0, 2_000)) && (await all.count()) === 0);
    }
    await shot(page, "act-remind");
    await close();
  });

  // ---- a question is answered, not nudged: «Напомнить» is neither a key of its card nor in «Ещё» ------------
  await run("вопрос", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    const card = page.locator("[data-testid='head-decision'][data-stage='question']").first();
    await card.scrollIntoViewIfNeeded();
    await card.locator("button").first().click();
    const opened = await until(async () => (await card.locator("[data-open]").count()) > 0, 2_000);
    await settle(page, 500);
    const keys = await card.locator("button").allTextContents();
    record("вопрос: на карточке вопроса нет «Напомнить»", opened && keys.every((key) => !/Напомнить/.test(key)), keys.map((key) => key.trim()).filter(Boolean).join(" · "));
    const more = card.getByTestId("head-decision-more");
    if ((await more.count()) > 0) {
      await more.click();
      const sheet = page.locator("[role='dialog']").last();
      await until(async () => (await sheet.locator("button").count()) > 0, 2_000);
      const offered = await sheet.locator("button").allTextContents();
      record("вопрос: и в «Ещё» его нет", offered.length > 0 && offered.every((key) => !/Напомнить/.test(key)), offered.map((key) => key.trim()).filter(Boolean).join(" · "));
    }
    await close();
  });

  // ---- sound and touch: every answer once, the screen silent by itself (D-204, D-147) ----------------------
  await run("звук и отдача", async () => {
    // the script's hand on the sandbox's own keys: no finger, no tick of their own
    const hand = (page: Page, id: string) => page.getByTestId(id).evaluate((node) => (node as HTMLElement).click());

    const first = await open(browser, "decisions");
    await settle(first.page, 1_600);
    const entered = await felt(first.page);
    record("отдача: экран открылся — ни звука, ни вибрации", none(entered), sayFelt(entered));
    // a key that does nothing wakes the audio (`SoundGate`): from here on a cue asked for would be heard
    await first.page.keyboard.press("Shift");
    const rest = await feltDuring(first.page, async () => {}, 3_000);
    record("отдача: три секунды покоя — тихо", none(rest), sayFelt(rest));
    // the sandbox's keys work in memory, so the sound of «Принять» is checked on the real page below
    const accepted = await feltDuring(first.page, () => first.page.locator("[data-testid='head-decision'] button", { hasText: "Принять" }).first().click(), 1_600);
    record("отдача: «Принять» — одна вибрация", accepted.touches.length === 1, sayFelt(accepted));
    await first.close();

    const remind = await open(browser, "overdue");
    await settle(remind.page);
    const press = remind.page.getByTestId("head-nudge-press").first();
    await press.scrollIntoViewIfNeeded();
    const nudged = await feltDuring(remind.page, () => press.click(), 1_600);
    record("отдача: «Напомнить» — одна вибрация и один звук «отправлено»", once(nudged, "send"), sayFelt(nudged));
    await unfold(remind.page, "head-reports-fold");
    const all = remind.page.getByTestId("head-reports-remind").first();
    await all.scrollIntoViewIfNeeded();
    const told = await feltDuring(remind.page, () => all.click(), 1_600);
    record("отдача: «Напомнить · N» всем, кто не сдал отчёт, — одна вибрация и один звук «отправлено»", once(told, "send"), sayFelt(told));
    await remind.close();

    // the other side: one touch for work that has come, never a sound — the phone does not sound by itself
    const { page, close } = await open(browser, "big");
    await settle(page);
    await page.keyboard.press("Shift");
    const came = await feltDuring(page, () => hand(page, "sandbox-arrive"), 2_600);
    record("отдача: пришла работа на приёмку — одна вибрация, звука нет", once(came, null), sayFelt(came));
    const heap = await feltDuring(page, () => hand(page, "sandbox-arrive-3"), 2_600);
    record("отдача: три сдачи разом — одна вибрация", once(heap, null), sayFelt(heap));
    const row = await feltDuring(
      page,
      async () => {
        for (let n = 0; n < 3; n += 1) {
          await hand(page, "sandbox-arrive");
          await page.waitForTimeout(300);
        }
      },
      2_600,
    );
    record("отдача: три сдачи одна за другой — одна вибрация, не очередь", once(row, null), sayFelt(row));
    const own = await feltDuring(page, () => hand(page, "sandbox-arrive-own"), 2_600);
    record("отдача: пришло его собственное поручение — одна вибрация, звука нет", once(own, null), sayFelt(own));
    const both = await feltDuring(
      page,
      async () => {
        await hand(page, "sandbox-arrive");
        await hand(page, "sandbox-arrive-own");
      },
      2_600,
    );
    record("отдача: сдача и своё поручение в один момент — одна вибрация", once(both, null), sayFelt(both));
    await close();
  });

  // ---- a person: their work, «Новая задача» with them chosen ----------------------------------------------
  await run("человек", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    const folded = (await page.getByTestId("head-person").count()) === 0;
    const row = await feltDuring(page, () => unfold(page, "head-people-fold").then(() => undefined), 600);
    record("человек: «Люди отдела» свёрнуты строкой, тап раскрывает кружки на месте — один тик, без звука", folded && (await page.getByTestId("head-person").count()) > 0 && once(row, null), sayFelt(row));
    const first = page.getByTestId("head-person").first();
    await first.scrollIntoViewIfNeeded();
    await first.click();
    record("человек: открылись его задачи", await until(async () => (await page.getByTestId("head-person-task").count()) > 0, 3_000));
    await shot(page, "act-person");
    await page.getByTestId("head-person-give").click();
    const who = page.getByTestId("give-who");
    record("человек: «Новая задача» открыта с ним в «Кому»", (await until(async () => (await who.count()) > 0, 3_000)) && /Айгуль/.test((await who.textContent()) ?? ""), (await who.textContent()) ?? "");
    await shot(page, "act-give");
    await close();
  });

  // ---- «Срок сегодня»: the nearer day leads, the list ---------------------------------------------------
  await run("сроки", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    const count = await tile(page, "burning");
    // one row with a number: the title, the count of today, «завтра ещё N» under the title
    const row = `${(await text(page, "head-burning")) ?? ""}`;
    const hint = (await text(page, "head-burning-hint")) ?? "";
    const next = Number(/завтра ещё (\d+)/.exec(hint)?.[1] ?? "0");
    record("сроки: сегодня есть — ведёт сегодня, завтрашние — «завтра ещё N»", /^Срок сегодня/.test(row) && count > 0 && (await rowCount(page, "head-burning")) === count && next > 0, `${row} · «${hint}»`);
    await page.getByTestId("head-burning").click();
    const opened = await until(async () => (await page.getByTestId("head-burning-row").count()) > 0, 3_000);
    const list = (await text(page, "head-burning-list")) ?? "";
    record("сроки: в списке по дням столько же, сколько в строке", opened && list.includes(`Сегодня · ${count}`) && list.includes(`Завтра · ${next}`) && (await page.getByTestId("head-burning-row").count()) === count + next, `сегодня ${count}, завтра ${next}, строк ${await page.getByTestId("head-burning-row").count()}`);
    await shot(page, "act-burning");
    await close();
  });

  // ---- a tile opens the list of what it counts ---------------------------------------------------------------
  await run("плитки", async () => {
    for (const key of ["late", "untaken", "working", "review"]) {
      const { page, close } = await open(browser, "overdue");
      await settle(page);
      const count = await tile(page, key);
      const press = page.getByTestId(`head-tile-${key}`);
      await press.scrollIntoViewIfNeeded();
      await settle(page, 400);
      const tapped = await feltDuring(page, () => press.click(), 1_200);
      const sheet = page.locator(`[data-testid='head-slice'][data-slice='${key}']`);
      const opened = await until(async () => (await sheet.count()) > 0, 3_000);
      const rows = opened ? await sheet.getByTestId("head-slice-row").count() : -1;
      record(`плитки: «${key}» открывает свой срез — строк столько же, сколько в числе`, opened && count > 0 && Number(await sheet.getAttribute("data-count")) === count && rows === Math.min(count, 20), `в числе ${count}, строк ${rows}`);
      record(`плитки: «${key}» — один тик, без звука, экран на месте`, once(tapped, null) && new URL(page.url()).pathname === "/dev/home-head", sayFelt(tapped));
      if (key === "late") await shot(page, "act-slice");
      await close();
    }
    // a list's titles take two lines instead of being cut (the slices, «Ближайшие сроки»)
    const { page, close } = await open(browser, "big");
    await settle(page);
    await page.getByTestId("head-tile-working").scrollIntoViewIfNeeded();
    await settle(page, 400);
    await page.getByTestId("head-tile-working").click();
    await until(async () => (await page.getByTestId("head-slice-row").count()) > 0, 3_000);
    await settle(page, 500);
    const titles = await page.locator("[data-testid='head-slice-row'] span.text-text").evaluateAll((nodes) => nodes.map((node) => ({ clamp: getComputedStyle(node).webkitLineClamp, cut: node.scrollHeight > node.clientHeight + 2 || node.scrollWidth > node.clientWidth + 1 })));
    record("плитки: названия в срезе — до двух строк, не обрезаны", titles.length > 0 && titles.every((one) => one.clamp === "2" && !one.cut), `строк ${titles.length}, обрезано ${titles.filter((one) => one.cut).length}`);
    await shot(page, "act-slice-working");
    await close();
    const calm = await open(browser, "quiet");
    await settle(calm.page);
    record("плитки: пустая плитка — не кнопка", (await tile(calm.page, "late")) === 0 && (await calm.page.locator("button[data-testid='head-tile-late'], a[data-testid='head-tile-late']").count()) === 0);
    await calm.close();
  });

  // ---- «Новая задача»: the free first, the word of the circle, everybody at work in one tap ------------------------
  await run("кому", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    await unfold(page, "head-people-fold");
    const free = /без дел: ([А-ЯЁа-яё]+)/.exec((await text(page, "head-people-load")) ?? "")?.[1] ?? "";
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 300);
    await page.getByTestId("head-give").click();
    await until(async () => (await page.getByTestId("give-who").count()) > 0, 3_000);
    await page.getByTestId("give-who").click();
    const picker = page.getByTestId("people-picker");
    const people = picker.getByTestId("people-picker-person");
    await until(async () => (await people.count()) > 0, 3_000);
    await settle(page, 500);
    const total = await people.count();
    const notes = await picker.getByTestId("people-picker-note").allTextContents();
    const first = (await people.first().textContent()) ?? "";
    record("кому: под каждым именем — слово его кружка, свободный стоит первым", notes.length === total && notes.includes("дел нет") && free !== "" && first.includes(free) && first.includes("дел нет"), `первый «${first}», без дел на экране: ${free}`);
    record("кому: тот, кто в отпуске, — последним", ((await people.last().textContent()) ?? "").includes("в отпуске"), (await people.last().textContent()) ?? "");
    const group = picker.getByTestId("people-picker-group");
    const said = (await group.count()) === 1 ? ((await group.textContent()) ?? "") : "";
    const size = numberBefore(said, "челов");
    const off = notes.filter((note) => note === "в отпуске" || note === "на больничном").length;
    // the row promises nobody it leaves out: «Весь отдел» only when nobody is on vacation or on sick leave
    const groupLabel = off > 0 ? "Все, кто на работе" : "Весь отдел";
    record(`кому: строка «${groupLabel}» — все, кто на работе`, said.startsWith(groupLabel) && size > 1 && size === total - off, `«${said}» · в списке ${total}, не на работе ${off}`);
    const tapped = await feltDuring(page, () => group.click(), 900);
    const checked = await people.evaluateAll((nodes) => nodes.filter((node) => node.getAttribute("aria-pressed") === "true").length);
    record(`кому: «${groupLabel}» — один тик, без звука, отмечены все, кто на работе`, once(tapped, null) && checked === size, `${sayFelt(tapped)} · отмечено ${checked} из ${size}`);
    await shot(page, "act-give-who");
    await picker.getByTestId("people-picker-done").click();
    const chosen = await until(async () => (await page.locator("[data-testid='give-who'] span.rounded-full").count()) === size, 3_000);
    record("кому: в «Кому» встали все, кого отметила строка", chosen, `в «Кому» ${await page.locator("[data-testid='give-who'] span.rounded-full").count()} из ${size}`);
    await close();
  });

  // ---- «Делегировать»: a person picked — one answer of the phone ----------------------------------------------
  await run("делегировать", async () => {
    const { page, close } = await open(browser, "own");
    await settle(page, 1_600);
    await page.getByTestId("head-own-call").getByTestId("task-action-delegate").first().click();
    const picker = page.getByTestId("people-picker");
    const came = await until(async () => (await picker.getByTestId("people-picker-person").count()) > 0, 3_000);
    await settle(page, 500);
    const picked = await feltDuring(page, () => picker.getByTestId("people-picker-person").first().click(), 1_600);
    record("делегировать: выбор человека — одна вибрация", came && picked.touches.length === 1, sayFelt(picked));
    await close();
  });

  // ---- «Делегировано» (D-269): his orders passed down, each with the step of the work below and its deadline ----
  await run("делегировано", async () => {
    const { page, close } = await open(browser, "relay");
    await settle(page, 1_600);
    const block = page.getByTestId("head-relay");
    record("делегировано: блок на экране — шесть поручений, сданных нет", (await block.count()) === 1 && (await block.getAttribute("data-passed")) === "6" && (await block.getAttribute("data-handed")) === "0", `${await block.getAttribute("data-passed")} / ${await block.getAttribute("data-handed")}`);
    // three stand as cards, the rest is one row of 60 px with its number; the heading says them all
    // (the count is a rolling number — its glyphs are not its text: the chip is there)
    const head = (await text(page, "head-relay-passed")) ?? "";
    const chip = await page.getByTestId("head-relay-passed").locator(".nums").count();
    const moreRow = page.getByTestId("head-relay-more");
    const moreBox = (await moreRow.count()) === 1 ? await moreRow.boundingBox() : null;
    record(
      "делегировано: «Делегировано» с числом, три карточки, остальное — строкой «Ещё делегированные · 3» в 60 px, свёрнутой",
      head.startsWith("Делегировано") && chip > 0 && (await block.getByTestId("head-relay-card").count()) === 3 && (await rowCount(page, "head-relay-more")) === 3 && Math.round(moreBox?.height ?? 0) === 60 && (await moreRow.getAttribute("aria-expanded")) === "false",
      `«${head}», число ${chip}, карточек ${await block.getByTestId("head-relay-card").count()}, строка ${await rowCount(page, "head-relay-more")} · ${Math.round(moreBox?.height ?? 0)} px`,
    );
    await block.scrollIntoViewIfNeeded();
    await settle(page, 500);
    await shot(page, "relay-three-and-more");
    const opened = await unfold(page, "head-relay-more");
    const cards = await block.getByTestId("head-relay-card").evaluateAll((nodes) =>
      nodes.map((node) => ({
        step: node.querySelector("[data-step]")?.getAttribute("data-step") ?? "",
        stage: node.querySelector("[data-testid='head-relay-stage']")?.textContent ?? "",
        detail: (node.querySelector("[data-testid='head-relay-detail']")?.textContent ?? "").replace(/ /g, " "),
        tone: node.querySelector("[data-testid='head-relay-detail']")?.getAttribute("data-tone") ?? "",
        time: node.querySelector("[data-testid='head-relay-time']") !== null,
        none: node.querySelector("[data-testid='head-relay-no-deadline']") !== null,
        href: node.querySelector("a")?.getAttribute("href") ?? "",
      })),
    );
    record("делегировано: «Ещё» открывается на месте — все шесть карточек", opened && cards.length === 6, `карточек ${cards.length}`);
    // what waits for him below first — late, handed in, refused — by deadline; then the nearest deadline
    record("делегировано: впереди то, что зовёт (просрочено, сдано, отказ), дальше — по ближайшему сроку", cards.map((one) => `${one.step}${one.tone === "danger" && one.step === "working" ? "!" : ""}`).join(",") === "working!,handed,refused,rework,untaken,working", cards.map((one) => `${one.step} ${one.tone}`).join(", "));
    record("делегировано: у каждой карточки стадия «Делегирована»", cards.every((one) => one.stage === "Делегирована"), cards.map((one) => one.stage).join(" · "));
    const words: Record<string, RegExp> = { handed: / · сдано · ждёт вашей проверки$/, rework: / · на доработке$/, untaken: / · ждёт принятия$/, working: / · в работе$/, refused: / · отказ · решение за вами$/ };
    record("делегировано: строка — кто и где работа", cards.every((one) => words[one.step]?.test(one.detail)), cards.map((one) => one.detail).join(" · "));
    const tones: Record<string, string> = { handed: "warn", rework: "relay", untaken: "relay", working: "relay", refused: "danger" };
    record("делегировано: цвет — салатовый, сдано — янтарный, отказ и просрочка — красный", cards.every((one, index) => (index === 0 ? one.tone === "danger" : tones[one.step] === one.tone)), cards.map((one) => `${one.step} ${one.tone}`).join(" · "));
    record("делегировано: срок — счётчиком с полосой, без срока — «без срока»", cards.every((one) => (one.step === "refused" ? one.none && !one.time : one.time && !one.none)), cards.map((one) => `${one.step} ${one.time ? "счётчик" : one.none ? "без срока" : "—"}`).join(" · "));
    record("делегировано: тап открывает экран задачи", cards.every((one) => /^\/tasks\/[0-9a-f-]{36}$/.test(one.href)));
    // late, with its subtask late too: one work, one loud card — the subtask's in «Просрочено», with its
    // keys; the order is a red card of the block, never a keyless card on top (H2)
    const ownCalls = await page.locator("[data-testid='head-own-call'] [data-task]").count();
    const lateSub = (await text(page, "head-moves-late")) !== null;
    record("делегировано: просроченное делегированное с просроченной подзадачей — красной карточкой в блоке, наверху не повторяется; ход — карточка подзадачи в «Просрочено»", ownCalls === 0 && lateSub && cards[0]?.tone === "danger", `наверху ${ownCalls}, «Просрочено» ${lateSub ? "есть" : "нет"}`);
    // «Ваши дела» holds none of them
    const ownHint = (await text(page, "head-own-fold-hint")) ?? "";
    // (a row with nothing under it carries no number: -1)
    record("делегировано: «Ваши дела» их не считает", (await rowCount(page, "head-own-fold")) <= 0 && ownHint === "делегированные — выше", `${await rowCount(page, "head-own-fold")} · «${ownHint}»`);
    await settle(page, 500);
    await shot(page, "relay-all-six-open");
    await shot(page, "relay-all-six-open-whole", true);
    await close();
  });

  // ---- «Делегировать»: from the tap the order stands in «Делегировано»; «Отменить» puts it back; the line never empties ----
  await run("делегировать · окно", async () => {
    const watch = (page: Page, id: string) =>
      page.evaluate((order) => {
        type Frame = { at: number; call: boolean; relay: boolean; step: string; line: string };
        const log: Frame[] = [];
        const store = window as unknown as { __chain?: { log: Frame[]; from: number } };
        store.__chain = { log, from: performance.now() };
        let last = "";
        // an unnamed callback (the runner's helper for named functions does not exist on the page); the
        // first frame is the state before the tap — an attribute of the page's own wakes the observer
        new MutationObserver(() => {
          const relay = document.querySelector(`[data-testid='head-relay'] [data-task='${order}']`);
          const frame = {
            at: Math.round(performance.now() - store.__chain!.from),
            call: document.querySelector(`[data-testid='head-own-call'] [data-task='${order}']`) !== null,
            relay: relay !== null,
            step: relay?.getAttribute("data-step") ?? "",
            line: (document.querySelector("[data-testid='head-headline']")?.textContent ?? "").replace(/ /g, " "),
          };
          const said = JSON.stringify({ ...frame, at: 0 });
          if (said === last) return;
          last = said;
          log.push(frame);
        }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
        document.body.setAttribute("data-chain-watch", String(log.length));
      }, id);
    type Frame = { at: number; call: boolean; relay: boolean; step: string; line: string };
    const frames = (page: Page) => page.evaluate(() => (window as unknown as { __chain: { log: Frame[] } }).__chain.log);
    const pick = async (page: Page) => {
      await page.getByTestId("head-own-call").getByTestId("task-action-delegate").first().click();
      const picker = page.getByTestId("people-picker");
      await until(async () => (await picker.getByTestId("people-picker-person").count()) > 0, 3_000);
      await settle(page, 400);
      await picker.getByTestId("people-picker-person").first().click();
    };

    // the tap, then «Отменить» inside the window
    const first = await open(browser, "delegate");
    await settle(first.page, 1_600);
    const order = await first.page.locator("[data-testid='head-own-call'] [data-task]").first().getAttribute("data-task");
    record("делегировать · окно: до тапа поручение наверху, вердикт «1 ждёт вас лично», блока нет", order !== null && (await text(first.page, "head-headline")) === "1 ждёт вас лично" && (await first.page.getByTestId("head-relay").count()) === 0, (await text(first.page, "head-headline")) ?? "");
    await watch(first.page, order ?? "");
    await pick(first.page);
    const stood = await until(async () => (await first.page.locator(`[data-testid='head-relay'] [data-task='${order}']`).count()) === 1, 2_000);
    const line = (await text(first.page, "head-headline")) ?? "";
    record("делегировать · окно: с тапа поручение — карточкой в «Делегировано», «ждёт принятия»", stood && /ждёт принятия$/.test((await text(first.page, "head-relay-detail")) ?? ""), (await text(first.page, "head-relay-detail")) ?? "");
    record("делегировать · окно: строка состояния — «1 делегирована», не «задач нет»", line === "1 делегирована", line);
    await settle(first.page, 600);
    await shot(first.page, "delegate-window");
    const undo = first.page.getByRole("button", { name: "Отменить" });
    record("делегировать · окно: «Отменить» на экране", await until(async () => (await undo.count()) > 0, 2_000));
    await undo.first().click();
    const back = await until(async () => (await first.page.locator(`[data-testid='head-own-call'] [data-task='${order}']`).count()) === 1 && (await first.page.getByTestId("head-relay").count()) === 0, 3_000);
    await settle(first.page, 600);
    record("делегировать · окно: «Отменить» вернул карточку наверх, блок ушёл", back && (await text(first.page, "head-headline")) === "1 ждёт вас лично", (await text(first.page, "head-headline")) ?? "");
    const undone = await frames(first.page);
    const lost = undone.filter((frame) => !frame.call && !frame.relay);
    const empty = undone.filter((frame) => /задач нет/i.test(frame.line));
    record("делегировать · окно: ни одного кадра без карточки и с «задач нет» — тап и «Отменить»", lost.length === 0 && empty.length === 0, `кадров ${undone.length}, без карточки ${lost.map((frame) => frame.at).join(",") || 0}, «задач нет» ${empty.length}`);
    await shot(first.page, "delegate-undone");
    await first.close();

    // the tap, the window runs out, the server makes the subtask, the stand-in goes
    const second = await open(browser, "delegate");
    await settle(second.page, 1_600);
    await watch(second.page, order ?? "");
    await pick(second.page);
    // the window, the call, the read of the subtask: the stand-in leaves only when the subtask is on the screen
    const landed = await until(async () => (await second.page.locator("[data-passing='0']").count()) === 1 && (await second.page.locator(`[data-testid='head-relay'] [data-task='${order}']`).count()) === 1, 14_000);
    await settle(second.page, 900);
    const after = await frames(second.page);
    const gone = after.filter((frame) => !frame.call && !frame.relay);
    const blank = after.filter((frame) => /задач нет/i.test(frame.line));
    record("делегировать · окно: окно прошло, сервер сделал подзадачу — карточка стоит, подмена ушла без пустого кадра", landed && gone.length === 0, `кадров ${after.length}, без карточки ${gone.map((frame) => frame.at).join(",") || 0}`);
    const lineNow = (await text(second.page, "head-headline")) ?? "";
    record("делегировать · окно: единственная задача отдела — делегированная: строка не «задач нет»", blank.length === 0 && !/задач нет/i.test(lineNow) && lineNow !== "", `${lineNow} · за всё время «задач нет» ${blank.length}`);
    record("делегировать · окно: карточка — человек из подзадачи, «ждёт принятия»", /ждёт принятия$/.test((await text(second.page, "head-relay-detail")) ?? ""), (await text(second.page, "head-relay-detail")) ?? "");
    await second.page.getByTestId("head-relay").scrollIntoViewIfNeeded();
    await shot(second.page, "delegate-landed");
    await second.close();
  });

  // ---- work passed down is handed in: the decision is a loud card; «Принять» sends the order up, its card stays ----
  await run("сдано · принять", async () => {
    const { page, close } = await open(browser, "handed");
    await settle(page, 1_600);
    const block = page.getByTestId("head-relay");
    const order = (await block.locator("[data-task]").count()) === 1 ? await block.locator("[data-task]").first().getAttribute("data-task") : null;
    const detail = (await text(page, "head-relay-detail")) ?? "";
    const tone = await page.getByTestId("head-relay-detail").first().getAttribute("data-tone");
    record("сдано: в «Делегировано» — «… · сдано · ждёт вашей проверки», янтарным", order !== null && / · сдано · ждёт вашей проверки$/.test(detail) && tone === "warn", `${detail} · ${tone}`);
    const approve = page.locator("[data-testid='head-decision'] [data-testid='task-action-approve']").first();
    record("сдано: решение — громкой карточкой с «Принять»", (await approve.count()) === 1);
    const bar = await barTop(page);
    const relayTop = (await block.boundingBox())?.y ?? 9_999;
    record("сдано: блок на первом экране, под решением", relayTop < bar && relayTop > ((await page.getByTestId("head-moves-decisions").boundingBox())?.y ?? 9_999), `блок ${Math.round(relayTop)}, панель ${bar}`);
    await shot(page, "handed-before");
    await page.evaluate((id) => {
      type Frame = { relay: boolean; line: string };
      const log: Frame[] = [];
      (window as unknown as { __up: Frame[] }).__up = log;
      let last = "";
      new MutationObserver(() => {
        const frame = { relay: document.querySelector(`[data-testid='head-relay'] [data-task='${id}']`) !== null, line: (document.querySelector("[data-testid='head-headline']")?.textContent ?? "").replace(/ /g, " ") };
        const said = JSON.stringify(frame);
        if (said === last) return;
        last = said;
        log.push(frame);
      }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    }, order ?? "");
    await approve.click();
    const up = await until(async () => (await page.getByTestId("head-handed-card").count()) === 1 && (await page.getByTestId("head-decision").count()) === 0, 5_000);
    await settle(page, 900);
    const stage = (await text(page, "head-handed-stage")) ?? "";
    record("сдано · принять: карточка не пропала — «На проверке у директора» в «Сдано директору»", up && stage === "На проверке у директора" && /Сдано директору/.test((await text(page, "head-relay-handed")) ?? "") && (await block.locator(`[data-task="${order}"]`).count()) === 1, `${stage} · ${(await text(page, "head-relay-handed")) ?? ""}`);
    const line = (await text(page, "head-headline")) ?? "";
    record("сдано · принять: строка — «1 на проверке у директора», не пустота", line === "1 на проверке у директора", line);
    const log = await page.evaluate(() => (window as unknown as { __up: { relay: boolean; line: string }[] }).__up);
    record("сдано · принять: ни одного кадра без карточки поручения и с «задач нет»", log.every((frame) => frame.relay && !/задач нет/i.test(frame.line)), `кадров ${log.length}: ${log.map((frame) => `${frame.relay ? "+" : "−"} ${frame.line}`).join(" | ")}`);
    await shot(page, "handed-accepted-to-director");
    await close();
  });

  // ---- the circles: a deadline asked for is a clock, a question is «?»; nothing turns off the screen ----------
  await run("кружки", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
    await unfold(page, "head-people-fold");
    const people = page.getByTestId("head-people");
    await people.scrollIntoViewIfNeeded();
    await settle(page, 700);
    record("кружки: просьба о сроке — значок часов, не «?»", (await page.getByTestId("head-person-asks-time").count()) === 1);
    const sizes = await page.locator("[data-testid='head-person-name'], [data-testid='head-person-word']").evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fontSize));
    record("кружки: подписи 13 px", sizes.length > 0 && sizes.every((one) => one === "13px"), [...new Set(sizes)].join(", "));
    const words = await page.getByTestId("head-person-word").allTextContents();
    record("кружки: подпись не голое время", words.every((word) => !/^\d{1,2}:\d{2}$/.test(word.trim())), words.join(" · "));
    const tops = await page.getByTestId("head-person-name").evaluateAll((nodes) => nodes.slice(0, 4).map((node) => Math.round(node.getBoundingClientRect().top)));
    record("кружки: имена первого ряда на одной линии", new Set(tops).size === 1, tops.join(", "));
    // a ring that turns is seen turning; scrolled away, nothing of the block turns
    const turning = () => people.evaluate((node) => node.getAnimations({ subtree: true }).filter((one) => one.playState === "running" && (one.effect?.getComputedTiming().iterations ?? 1) > 1).length);
    const near = await turning();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 700);
    const far = await turning();
    record("кружки: на экране кольца крутятся, за экраном — ничего", near > 0 && far === 0, `на экране ${near}, за экраном ${far}`);
    await close();
  });

  // ---- a large branch: groups fold --------------------------------------------------------------------------------
  await run("ветка", async () => {
    const { page, close } = await open(browser, "big");
    await settle(page);
    await unfold(page, "head-people-fold");
    const groups = page.getByTestId("head-people-group");
    record("ветка: группы свёрнуты строками", (await groups.count()) >= 2 && (await page.locator("[data-testid='head-people-group'] [data-testid='head-person']").count()) === 0);
    await groups.first().scrollIntoViewIfNeeded();
    await groups.first().locator("button").first().click();
    record("ветка: тап раскрывает людей группы", await until(async () => (await page.locator("[data-testid='head-people-group'] [data-testid='head-person']").count()) > 0, 2_000));
    await shot(page, "act-group");
    await close();
  });

  // ---- the mark beside the state, and the ring of the day's reports that closes ------------------------
  await run("знак и отчёты", async () => {
    const { page, close } = await open(browser, "quiet");
    await settle(page, 1_200);
    const mark = page.getByTestId("head-mark");
    record("знак маскота стоит перед строкой состояния отдела; в спокойный день не зовёт", (await mark.locator(".mini-mark").count()) === 1 && (await mark.getAttribute("data-live")) === null, `data-tone=${await mark.getAttribute("data-tone")}`);
    const reports = page.getByTestId("head-reports-fold");
    record("отчёты не все сданы: праздника на кольце нет", (await reports.getByTestId("home-ring-party").count()) === 0);
    // the last report of the department lands from the other side
    const feltNow = await feltDuring(page, () => page.getByTestId("sandbox-reports-in").evaluate((node) => (node as HTMLElement).click()), 700);
    const party = await until(async () => (await reports.getByTestId("home-ring-party").count()) === 1, 3_000);
    record("все сдали отчёт: кольцо отчётов замыкается с праздником", party);
    record("праздник пришёл с той стороны: телефон молчит", none(feltNow), sayFelt(feltNow));
    record("праздник разовый: его слой убран, когда доиграл", await until(async () => (await reports.getByTestId("home-ring-party").count()) === 0, 5_000));
    await close();
  });

  // ---- the calm look: one attribute, one card in colour, the tiles one plate (`kit/look`) ---------------------------
  await run("плоский вид", async () => {
    for (const name of ["own", "decisions"]) {
      const { page, close } = await open(browser, name, SIZES[0], { query: "&look=calm" });
      await settle(page);
      const look = await page.evaluate(() => {
        const root = document.querySelector("[data-testid='home-head']");
        const cards = [...(root?.querySelectorAll("[data-tone]") ?? [])].filter((node) => /__card(\s|$)/.test(String(node.className)));
        const lead = cards.filter((card) => card.hasAttribute("data-lead"));
        const tiles = [...(root?.querySelectorAll("[data-testid='head-tiles'] > *") ?? [])].map((tile) => `${getComputedStyle(tile).backgroundColor}|${getComputedStyle(tile).boxShadow}`);
        return {
          attr: root?.getAttribute("data-look"),
          leads: lead.length,
          // the leading card is one that asks for his move: it holds keys
          leadKeys: lead[0]?.querySelectorAll("button").length ?? 0,
          lit: cards.filter((card) => !card.hasAttribute("data-lead") && getComputedStyle(card).boxShadow !== "none").length,
          plates: new Set(tiles).size,
        };
      });
      record(`плоский вид (${name}): атрибут на корне, в цвете одна ведущая карточка — с кнопками, остальные плоские`, look.attr === "calm" && look.leads === 1 && look.leadKeys >= 2 && look.lit === 0, JSON.stringify(look));
      record(`плоский вид (${name}): пять плиток — одна и та же пластина, с числом или с нулём`, look.plates === 1, `разных пластин ${look.plates}`);
      await shot(page, `look-calm-${name}`);
      await close();
    }
    const { page, close } = await open(browser, "own");
    await settle(page);
    record("вид по умолчанию — «как сейчас»", (await page.getByTestId("home-head").getAttribute("data-look")) === "glow", String(await page.getByTestId("home-head").getAttribute("data-look")));
    await close();
  });

  // ---- the real page, the wire answered here ----------------------------------------------------------------------
  await run("настоящая страница", () => live(browser));

  // ---- a card opens into the task's screen and the screen goes back into it (`scripts/lib/card-screen.ts`) ----
  await run("карточка → экран задачи", () => cardOpensTaskScreen(browser, { name: "руководитель", query: "who=head&case=own", nth: 2 }));

  // ---- what the hand opened is there in the first frame after «Назад»; a live update folds none of it ----------
  await run("память", () => remembers(browser));

  await browser.close();

  record("ни один запрос не ушёл в базу и ни одна запись — в API", leaked.length === 0, leaked.slice(0, 4).join(" · "));
  record("ошибок на страницах нет", pageErrors.length === 0, pageErrors.slice(0, 3).join(" · "));
  finish(`скриншоты: ${SHOTS}`);
}

void main();
