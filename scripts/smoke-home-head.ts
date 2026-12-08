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
 * a department with nobody · loading. The clock of every page is 15:00 of today (Asia/Aqtobe).
 *
 * What it holds the screen to: the line of the verdict, the heads of «Просрочено» and «Ждут решения»,
 * their cards and the tiles say one word and one number, in one order — the late first; his own
 * orders that call stand on top and are said in the verdict, the week of points is the last block;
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
 * and no sound — three at once too, and his own «Отменить» is not news (D-204, D-147).
 *   node node_modules/tsx/dist/cli.mjs scripts/smoke-home-head.ts   (APP_URL to override the address)
 * Screenshots land in SHOTS_DIR (default ./.smoke-ui/home-head).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page, type Route } from "playwright";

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
  nobody: "Открытых задач нет",
  loading: null,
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
const numberBefore = (line: string, word: string) => Number(new RegExp(`(\\d+) ${word}`).exec(line)?.[1] ?? "0");
/** The gap the first screen keeps between a key and the tab bar. */
const OVER_BAR = 40;
/** The blocks of the screen, top to bottom, as the home orders them; the week of points closes it. */
const ORDER = ["home-ether", "head-verdict", "head-actions", "head-own-call", "head-moves-late", "head-moves-decisions", "head-report", "home-words", "head-tiles", "head-signals", "head-people", "home-my-work", "home-my-day", "head-rating"];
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

/** Polls until the check holds: the screen's answers are animated, not instant. */
async function until(check: () => Promise<boolean>, ms = 6_000): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return true;
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

async function run(name: string, body: () => Promise<void>) {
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
    ],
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
    record("настоящая страница: плитки считают те же задачи", (await tile(page, "late")) === 1 && (await tile(page, "decisions")) === 1 && (await tile(page, "review")) === 1 && (await tile(page, "untaken")) === 1 && (await tile(page, "working")) === 1);
    record("настоящая страница: люди отдела — без него самого и без директора", (await page.getByTestId("head-person").count()) === 4);
    record("настоящая страница: его собственные дела стоят под отделом", await until(async () => (await page.getByTestId("home-my-work").count()) > 0, 12_000));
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
  }
  await context.close();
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
              away || ((await tile(page, "late")) === late && (await headOf("late")) === late && lateCards === late && (await tile(page, "decisions")) === waits && (await headOf("decisions")) === waits && waitCards === waits),
              `просрочено: вердикт ${late}, заголовок ${await headOf("late")}, карточек ${lateCards}, плитка ${await tile(page, "late")} · решения: вердикт ${waits}, заголовок ${await headOf("decisions")}, карточек ${waitCards}, плитка ${await tile(page, "decisions")}`,
            );
            record(`${name} · ${size.name}: плитка зовёт решения тем же словом, что вердикт`, /Жд[ёу]т решения/.test((await text(page, "head-tile-decisions")) ?? ""), (await text(page, "head-tile-decisions")) ?? "");
            if (late > 0 && waits > 0) {
              // the order of the cards is the order of the words: the late first, and the first decision stands open
              const lateTop = (await page.getByTestId("head-moves-late").boundingBox())?.y ?? -1;
              const waitTop = (await page.getByTestId("head-moves-decisions").boundingBox())?.y ?? -1;
              record(`${name} · ${size.name}: просрочка стоит над решениями — как в вердикте`, said.indexOf("просроч") < said.indexOf("решения") && lateTop > 0 && lateTop < waitTop, `${Math.round(lateTop)} / ${Math.round(waitTop)}`);
              record(`${name} · ${size.name}: первая карточка решения открыта — «Принять» в один тап`, (await page.locator("[data-testid='head-decision']:not([data-stage='overdue']) [data-testid^='task-action-']").count()) > 0);
            }
            const clipped = await page.evaluate(() => Array.from(document.querySelectorAll("[data-testid='head-tiles'] .truncate, [data-testid='head-person-name']")).filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent));
            record(`${name} · ${size.name}: ни одна подпись плитки и ни одно имя под кружком не обрезаны`, clipped.length === 0, clipped.join(" · "));
            record(`${name} · ${size.name}: «В работе» считает задачи, занятость людей — над кружками`, !/занят/.test((await text(page, "head-tile-working")) ?? "") && /заняты/.test((await text(page, "head-people-load")) ?? ""), (await text(page, "head-people-load")) ?? "");
          }
          // top to bottom by what asks for him first; the week of points closes the screen
          const blocks = await standing(page);
          const inOrder = blocks.every((id, index) => index === 0 || ORDER.indexOf(blocks[index - 1]) < ORDER.indexOf(id));
          record(`${name} · ${size.name}: блоки стоят по порядку, пьедестал недели — последним`, inOrder && (!blocks.includes("head-rating") || blocks.at(-1) === "head-rating"), blocks.join(" → "));
          // the first screen, with the brand bar over it and the tab bar under it
          const bar = await barTop(page);
          const give = await bottomOf(page, "[data-testid='head-give']");
          record(`${name} · ${size.name}: «Новая задача» на первом экране, над панелью`, name === "nobody" || (give !== null && give <= bar - OVER_BAR), `низ ${give}, панель ${bar}`);
          // the first card under his moves is whole on the first screen; its key too — except for the
          // day when an unread «Эфир» and the late tasks both stand over the first decision
          const firstCard = await bottomOf(page, "[data-testid='head-own-call'] [data-task], [data-testid='head-decision']");
          const firstKey = await bottomOf(page, "[data-testid='head-own-call'] [data-testid^='task-action-'], [data-testid='head-decision'] [data-testid^='task-action-']");
          if (firstCard !== null) {
            const crowded = blocks.includes("home-ether") && blocks.includes("head-moves-late");
            record(`${name} · ${size.name}: первая карточка целиком на первом экране${crowded ? "" : ", её главная кнопка над панелью"}`, firstCard <= bar - OVER_BAR && (crowded || (firstKey !== null && firstKey <= bar - OVER_BAR)), `низ карточки ${firstCard}, кнопки ${firstKey}, панель ${bar}`);
          }
          record(`${name} · ${size.name}: на карточке решения не больше трёх кнопок`, (await page.locator("[data-testid='head-decision'] [data-testid^='task-action-']").count()) <= 3);
          // a slot nothing is drawn into holds no room, and a card in it is never repeated below
          const slotBox = await page.getByTestId("head-own-call").boundingBox();
          const liftedIds = await page.locator("[data-testid='head-own-call'] [data-task]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-task")));
          const twice = await page.evaluate((ids) => ids.some((id) => document.querySelectorAll(`[data-task="${id}"]`).length !== 1), liftedIds);
          record(`${name} · ${size.name}: своё поручение наверху стоит один раз, пустое место не держит`, !twice && (liftedIds.length > 0 || slotBox === null || slotBox.height === 0), `карточек ${liftedIds.length}`);
          // everything of his own that calls stands on top; «Ваши дела» below keeps what goes in time and what is handed in
          const calling = await page.locator("#head-own-work [data-task][data-stage]").evaluateAll((nodes, stages) => nodes.filter((node) => stages.includes(node.getAttribute("data-stage") ?? "")).length, CALLING);
          record(`${name} · ${size.name}: всё своё зовущее — наверху, в «Ваших делах» только спокойное`, calling === 0, `зовущих ниже ${calling}, наверху ${liftedIds.length}`);
        }
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        record(`${name} · ${size.name}: ничего не шире телефона`, !wide);
        await shot(page, `${name}-${size.name}-fold`);
        await shot(page, `${name}-${size.name}`, true);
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
    await accept.click();
    record("принять: ответ играет поверх", await until(async () => (await page.getByTestId("home-stamp").count()) > 0, 1_500));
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
    record("своё поручение: в «Ваших делах» эти карточки не повторяются", (await page.locator("#head-own-work [data-task]").count()) === 0, `ниже ${await page.locator("#head-own-work [data-task]").count()}`);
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
    const all = page.getByTestId("head-reports-remind");
    if ((await all.count()) > 0) {
      // «Напомнить · N» and those who have not handed in differ: the row says by how many and why
      const handed = /сдали (\d+) из (\d+)/.exec((await text(page, "head-reports")) ?? "");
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
    const row = (await text(page, "head-tile-burning")) ?? "";
    const next = Number(/завтра ещё (\d+)/.exec(row)?.[1] ?? "0");
    record("сроки: сегодня есть — ведёт сегодня, завтрашние — «завтра ещё N»", /Срок сегодня/.test(row) && count > 0 && next > 0, row);
    await page.getByTestId("head-tile-burning").click();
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
    // «Ждут решения» brings its cards under the thumb; a tile with nothing in it is not a key
    const { page, close } = await open(browser, "overdue");
    await settle(page);
    const decisions = page.getByTestId("head-tile-decisions");
    await decisions.scrollIntoViewIfNeeded();
    await settle(page, 400);
    await decisions.click();
    const under = await until(async () => {
      const at = await page.getByTestId("head-moves-decisions").boundingBox();
      return at !== null && at.y >= 0 && at.y < 300;
    }, 3_000);
    record("плитки: «Ждут решения» приводит к карточкам решений, список не открывает", under && (await page.getByTestId("head-slice").count()) === 0);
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
    const free = /без дел: ([А-ЯЁа-яё]+)/.exec((await text(page, "head-people-load")) ?? "")?.[1] ?? "";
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

  // ---- the circles: a deadline asked for is a clock, a question is «?»; nothing turns off the screen ----------
  await run("кружки", async () => {
    const { page, close } = await open(browser, "decisions");
    await settle(page);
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
    const groups = page.getByTestId("head-people-group");
    record("ветка: группы свёрнуты строками", (await groups.count()) >= 2 && (await page.locator("[data-testid='head-people-group'] [data-testid='head-person']").count()) === 0);
    await groups.first().scrollIntoViewIfNeeded();
    await groups.first().locator("button").first().click();
    record("ветка: тап раскрывает людей группы", await until(async () => (await page.locator("[data-testid='head-people-group'] [data-testid='head-person']").count()) > 0, 2_000));
    await shot(page, "act-group");
    await close();
  });

  // ---- the real page, the wire answered here ----------------------------------------------------------------------
  await run("настоящая страница", () => live(browser));

  await browser.close();

  record("ни один запрос не ушёл в базу и ни одна запись — в API", leaked.length === 0, leaked.slice(0, 4).join(" · "));
  record("ошибок на страницах нет", pageErrors.length === 0, pageErrors.slice(0, 3).join(" · "));
  finish(`скриншоты: ${SHOTS}`);
}

void main();
