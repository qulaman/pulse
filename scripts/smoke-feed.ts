/**
 * The home dashboard of an employee (D-264, D-173, D-167) in a real browser (system Chrome via
 * Playwright) against the dev server — with NOTHING read from the database or written to it. It
 * drives `/dev/home?case=…`: the very `EmployeeHome` of `/feed` on made-up days, where the sandbox
 * answers every network call of the screen in the browser (`app/dev/home/shim.ts`) and keeps a list
 * of the writes the screen tried to make (`window.__homeCalls`). No sign-in, no account, nobody's
 * phone wakes; the smoke also watches the wire and fails if a request does reach the API.
 *
 * The days (`app/dev/home/fixtures.ts`): no orders · one new · in work · due in two hours · overdue ·
 * back for rework · all handed in · a bit of everything in the evening with the report not in ·
 * loading · no network. The clock of every page is set to 15:00 of today (Asia/Aqtobe), so the run
 * sees the same day at any hour.
 *
 * What it holds the screen to: «Принял» is on the first screen above the tab bar and takes one tap
 * (D-173, principle 1); a second tap sends nothing (principle 7); a card has three keys at most
 * (principle 2); «Нужно больше времени» opens the deadline's own sheet; «Эфир» stands first only
 * while unread; the ring and the tiles count; the director's side — a new order, a return,
 * «принял», a recall, a moved deadline — is played on the screen; the skeleton has the page's boxes
 * (D-122); without the network a tap is kept, not lost; and what the phone is asked to play
 * (`scripts/lib/feel.ts` counts instead of playing): a key answers with one vibration and one sound,
 * the screen is silent when it opens and while it rests, what comes from the other side is one touch
 * and no sound — three orders at once too (D-204, D-147). And what the screen says is what its
 * cards say: a deadline hours away is in the words on top, in amber; the first piece of those words
 * is the main deed's; a tile counts the cards of its part and opens them in a sheet;
 * the figures of a deadline carry their units, its bar is the time left with both ends named; one key
 * of the first screen wears the accent; a phone no push reaches says so right under the words; a tap
 * moves nothing under the thumb; work handed in is answered where the key was. Last, on
 * `/dev/home-task`: a card opens into the task's screen and «Назад» brings the home back where it
 * was left (`scripts/lib/card-screen.ts`).
 *
 * The phone of a page is the one of the first day — no push reaches it — unless the page is opened
 * with `push=on`.
 *   pnpm smoke:feed            (against http://localhost:3000, APP_URL to override)
 * Screenshots land in SHOTS_DIR (default ./.smoke-ui/feed).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright";

import { DRAFT_KEY } from "../lib/daily-report/draft";

import { cardOpensTaskScreen } from "./lib/card-screen";
import { felt, feltDuring, sayFelt, spyFeel, type Felt } from "./lib/feel";
import { IPHONE_UA } from "./lib/login";
import { APP_URL, finish, record, recordError } from "./lib/smoke";

const SHOTS = process.env.SHOTS_DIR ?? join(process.cwd(), ".smoke-ui", "feed");
/** The phones the screen is made for (D-136): iPhone 16 and a flagship Android. */
const IPHONE = { width: 393, height: 852 };
const ANDROID = { width: 412, height: 915 };
/** Aqtobe is UTC+5 all year. */
const AQTOBE_MS = 5 * 3_600_000;
const TODAY = new Date(Date.now() + AQTOBE_MS).toISOString().slice(0, 10);
const AT_15 = new Date(`${TODAY}T15:00:00+05:00`).getTime();

mkdirSync(SHOTS, { recursive: true });

type Call = { method: string; path: string; body: unknown };
type Opened = { page: Page; errors: string[]; leaks: string[]; close: () => Promise<void> };

/** Every request that left the browser for the API or the database: the sandbox answers them all before the wire. */
const leaked: string[] = [];
const pageErrors: string[] = [];

async function open(
  browser: Browser,
  query: string,
  { size = IPHONE, draft = false, watch = false }: { size?: { width: number; height: number }; draft?: boolean; /** count every frame «Дел нет» stood on, from the first */ watch?: boolean } = {},
): Promise<Opened> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  // the phone's motor and speaker are counters here: every page of the run says what it would have played
  await spyFeel(context);
  if (watch) {
    // from before the app's first frame: every change of the page that leaves «Дел нет» standing is counted (D-269, М-4)
    await context.addInitScript(() => {
      const seen = { empty: 0 };
      (window as unknown as { __emptySeen: typeof seen }).__emptySeen = seen;
      new MutationObserver(() => {
        if (document.querySelector("[data-testid='home-empty']")) seen.empty += 1;
      }).observe(document, { subtree: true, childList: true });
    });
  }
  // the words of today's report typed on /report and not handed in: «Сдать» is then one tap (D-183).
  // The profile is this run's own: nobody's real draft is touched.
  if (draft) {
    await context.addInitScript(
      ([key, date]) => {
        window.localStorage.setItem(key, JSON.stringify({ date, summary: "Сверил счета, заказал каски." }));
      },
      [DRAFT_KEY, TODAY] as const,
    );
  }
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
  await page.clock.install({ time: AT_15 });
  // a full load: the sandbox takes the network over before the app's first read
  await page.goto(`${APP_URL}/dev/home?${query}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.getByTestId("home-sandbox").waitFor({ state: "visible", timeout: 60_000 });
  return {
    page,
    errors,
    leaks,
    close: async () => {
      pageErrors.push(...errors.map((text) => `${query}: ${text}`));
      leaked.push(...leaks.map((text) => `${query}: ${text}`));
      await context.close();
    },
  };
}

const calls = (page: Page) => page.evaluate(() => (window.__homeCalls ?? []) as Call[]);
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const settle = (page: Page, ms = 900) => page.waitForTimeout(ms);
const attr = async (locator: Locator, name: string) => (await locator.count()) > 0 ? locator.first().getAttribute(name) : null;
const tile = (page: Page, name: "mine" | "work" | "review") => attr(page.getByTestId(`home-tile-${name}`), "data-value");

/** Polls until the check holds: the screen's answers are animated, not instant. */
async function until(check: () => Promise<boolean>, ms = 6_000): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await check().catch(() => false)) return true;
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

/** Puts a sheet away: Escape, and a tap on its dim only while the dim is still there (a tap on the page would open a card). */
async function closeSheet(page: Page, sheet: Locator) {
  await page.keyboard.press("Escape");
  if (!(await until(async () => !(await sheet.isVisible()), 1_500))) {
    await page.mouse.click(196, 24);
    await until(async () => !(await sheet.isVisible()), 3_000);
  }
  // the dim leaves a moment after the sheet
  await page.waitForTimeout(350);
}

/** Where a block stands on the page (not on the screen: a scroll does not move it). */
const place = (page: Page, id: string) =>
  page.evaluate((name) => {
    const rect = document.querySelector(`[data-testid="${name}"]`)?.getBoundingClientRect();
    return rect ? { top: Math.round(rect.top + window.scrollY), bottom: Math.round(rect.bottom + window.scrollY), height: Math.round(rect.height) } : null;
  }, id);

/**
 * The orders of each part of the screen, as the tiles count them: an order stands on the screen once —
 * as a card, or inside a folded row («В работе · 3»), which says how many it holds.
 */
const cardsBySlice = (page: Page) =>
  page.evaluate(() => {
    const slice: Record<string, "mine" | "work" | "review"> = { waiting: "mine", rework: "mine", overdue: "mine", working: "work", soon: "work", review: "review" };
    const count = { mine: 0, work: 0, review: 0, twice: 0 };
    const seen = new Set<string>();
    for (const card of document.querySelectorAll("[data-testid='home-my-work'] [data-task][data-stage]")) {
      const id = card.getAttribute("data-task") ?? "";
      if (seen.has(id)) count.twice += 1;
      seen.add(id);
      count[slice[card.getAttribute("data-stage") ?? ""] ?? "work"] += 1;
    }
    for (const part of ["work", "review"] as const) {
      const row = document.querySelector(`[data-testid="home-fold-${part}"]`);
      if (row && row.getAttribute("aria-expanded") === "false") count[part] += Number(row.getAttribute("data-count") ?? "0");
    }
    return count;
  });

/** A folded row of the home: whether it is open and what it says. */
const fold = async (page: Page, name: "work" | "review" | "meetings") => {
  const row = page.getByTestId(`home-fold-${name}`);
  if ((await row.count()) === 0) return null;
  return { open: (await row.getAttribute("aria-expanded")) === "true", count: Number(await row.getAttribute("data-count")), hint: (await row.getByTestId(`home-fold-${name}-hint`).count()) > 0 ? (await row.getByTestId(`home-fold-${name}-hint`).innerText()).trim() : "", box: await row.boundingBox() };
};

/** The sheet a tile opens: which part, how many it says, how many cards it holds, the most keys on one card. */
const sliceSheet = (page: Page) =>
  page.evaluate(() => {
    const sheet = document.querySelector("[data-testid='home-slice']");
    if (!sheet) return null;
    const cards = [...sheet.querySelectorAll("[data-testid='home-order']")];
    return {
      slice: sheet.getAttribute("data-slice"),
      count: Number(sheet.getAttribute("data-count")),
      cards: cards.length,
      title: (sheet.closest("[data-sheet]")?.querySelector("h2")?.textContent ?? "").trim(),
      keys: Math.max(0, ...cards.map((card) => card.querySelectorAll("[data-testid^='task-action-']").length)),
      links: cards.filter((card) => /^\/tasks\/[^/?]+$/.test(card.querySelector("a[data-testid='order-open']")?.getAttribute("href") ?? "")).length,
    };
  });

/**
 * The keys of the first screen that wear the brand's accent — a gradient of it, as the product draws
 * its main key. A key in the neutral plate (`data-key` on it or on the wrapper round it, `KeyLook`)
 * has a sheen of its own and is not one of them.
 */
const accentKeys = (page: Page, floor: number) =>
  page.evaluate((bottom) => {
    const out: string[] = [];
    for (const key of document.querySelectorAll("button, a")) {
      const rect = key.getBoundingClientRect();
      if (rect.height < 40 || rect.bottom <= 0 || rect.top >= bottom) continue;
      const style = getComputedStyle(key);
      if (!key.classList.contains("btn-primary") || !style.backgroundImage.includes("gradient") || key.closest("[data-key]")) continue;
      out.push(key.getAttribute("data-testid") ?? (key.textContent ?? "").trim().slice(0, 20));
    }
    return out;
  }, floor);

/** Counts the copies of cards that take off (`lib/ui/flyAway` opens a layer for each flight): read with `flights`. */
const watchFlights = (page: Page) =>
  page.evaluate(() => {
    const seen = { count: 0 };
    (window as unknown as { __flights: { count: number } }).__flights = seen;
    new MutationObserver((records) => {
      for (const item of records) for (const node of item.addedNodes) if (node instanceof HTMLElement && node.hasAttribute("data-fly-layer")) seen.count += 1;
    }).observe(document.body, { childList: true });
  });
const flights = (page: Page) => page.evaluate(() => (window as unknown as { __flights?: { count: number } }).__flights?.count ?? -1);
/** Whether the «В работе» tile stands where it is seen: on the screen, over the bar of tabs (by its middle). */
const workTileSeen = (page: Page) =>
  page.evaluate(() => {
    const tile = document.querySelector("[data-testid='home-tile-work']")?.getBoundingClientRect();
    const bar = document.querySelector("nav[aria-label='Основная навигация']")?.getBoundingClientRect();
    if (!tile) return false;
    const middle = (tile.top + tile.bottom) / 2;
    return middle >= 0 && middle <= (bar ? bar.top : window.innerHeight);
  });

/** No card carries more than three keys (principle 2). */
async function maxKeys(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(0, ...[...document.querySelectorAll('[data-testid="home-focus"], [data-testid="home-order"], [data-testid="home-deadline"]')].map((card) => card.querySelectorAll('[data-testid^="task-action-"]').length)),
  );
}

/**
 * The way to an order's screen and back, on `/dev/home-task` (the home and the real task page as two
 * routes, no sign-in): a row opened by hand is open in the first frame the home is back in the page
 * — read from the memory during render, not in an effect — so the page is as tall as it was left
 * and the browser brings its scroll back.
 */
async function rememberedAfterBack(browser: Browser) {
  const context = await browser.newContext({ viewport: IPHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/rest/v1/") || url.pathname.startsWith("/storage/v1/") || (url.pathname.startsWith("/api/") && request.method() !== "GET")) leaked.push(`память: ${request.method()} ${url.pathname}`);
  });
  await page.addInitScript(() => {
    const seen = window as unknown as { __back?: { armed: boolean; first: { open: string | null; height: number } | null } };
    seen.__back = { armed: false, first: null };
    new MutationObserver(() => {
      const row = document.querySelector("[data-testid='home-fold-work']");
      if (row && seen.__back?.armed && !seen.__back.first) seen.__back.first = { open: row.getAttribute("aria-expanded"), height: document.documentElement.scrollHeight };
    }).observe(document, { childList: true, subtree: true });
  });
  try {
    await page.goto(`${APP_URL}/dev/home-task?case=mix`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.locator(".app-shell").first().waitFor({ state: "visible", timeout: 60_000 });
    const row = page.getByTestId("home-fold-work");
    await row.waitFor({ state: "visible", timeout: 20_000 });
    await page.waitForTimeout(1_500);
    const byRule = await row.getAttribute("aria-expanded");
    await row.click();
    const link = page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working'] a[href^='/tasks/']").last();
    await link.waitFor({ state: "visible", timeout: 5_000 });
    // the word of «Эфир» opened in full is remembered the same way
    const word = page.getByTestId("home-ether").locator("button[aria-expanded]");
    const hasWord = (await word.count()) === 1;
    if (hasWord) await word.click();
    await page.waitForTimeout(700);
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);

    // one trip there and back; the dev server recompiling under a neighbour's save remounts the page
    // and loses everything, so a trip that came back to a fresh page is taken once more
    const trip = async () => {
      const before = await page.evaluate(() => ({ y: Math.round(window.scrollY), height: document.documentElement.scrollHeight }));
      await link.click();
      await page.locator("main [data-testid='task-screen']").waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(700);
      await page.evaluate(() => {
        const seen = window as unknown as { __back: { armed: boolean; first: unknown } };
        seen.__back.armed = true;
        seen.__back.first = null;
      });
      await page.getByRole("button", { name: "Назад" }).first().click();
      await row.waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(1_200);
      const first = await page.evaluate(() => (window as unknown as { __back: { first: { open: string | null; height: number } | null } }).__back.first);
      const after = await page.evaluate(() => ({ y: Math.round(window.scrollY), height: document.documentElement.scrollHeight }));
      return { before, first, after, open: await row.getAttribute("aria-expanded"), word: hasWord ? await word.getAttribute("aria-expanded") : "true" };
    };
    let went = await trip();
    if (went.after.y !== went.before.y || went.first?.open !== "true") went = await trip();
    record("память: по правилу строка «В работе» была свёрнута, раскрыта рукой", byRule === "false");
    record(
      "«Назад» с экрана задачи: раскрытая рукой строка раскрыта уже в первом кадре, страница той же высоты",
      went.first?.open === "true" && went.first.height === went.before.height && went.open === "true",
      `первый кадр ${JSON.stringify(went.first)}, было ${went.before.height} px`,
    );
    record("«Назад» с экрана задачи: прокрутка там же, где была", went.after.y === went.before.y && went.before.y > 300, `${went.before.y} → ${went.after.y}`);
    record("«Назад» с экрана задачи: раскрытое слово «Эфира» осталось раскрытым", went.word === "true", String(went.word));
  } finally {
    pageErrors.push(...errors.map((text) => `память: ${text}`));
    await context.close();
  }
}

async function run(name: string, body: () => Promise<void>) {
  try {
    await body();
  } catch (error) {
    recordError(name, error);
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });

  // ---- nothing in hand --------------------------------------------------------------------------
  await run("дел нет", async () => {
    const { page, close } = await open(browser, "case=empty&bare");
    const empty = page.getByTestId("home-empty");
    await empty.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    record("дел нет: спокойное слово на месте главного дела", (await empty.innerText()).includes("Дел нет"), (await empty.innerText()).replace(/\s+/g, " "));
    record("дел нет: «Главного сейчас» и карточки «Эфира» нет", (await page.getByTestId("home-focus").count()) === 0 && (await page.getByTestId("home-ether").count()) === 0);
    // a day with nothing in it shows no sheet of zeros: the calm card stands alone, in the colour of «всё в порядке»
    record(
      "дел нет: ни пустого кольца, ни плиток с нулями — одно спокойное слово",
      (await page.getByTestId("home-day-ring").count()) === 0 && (await page.getByTestId("home-numbers").count()) === 0 && (await page.getByTestId("home-tile-mine").count()) === 0 && (await empty.locator("[data-tone='ok']").count()) > 0,
      `колец ${await page.getByTestId("home-day-ring").count()}, плиток дел ${await page.getByTestId("home-tile-mine").count()}`,
    );
    // no push reaches this phone: the screen does not promise to call, and says how to turn the calls on right under its words
    const promise = ((await page.getByTestId("home-empty-promise").innerText()) ?? "").trim();
    const verdict = await place(page, "home-verdict");
    const setup = await place(page, "home-setup-top");
    const calm = await place(page, "home-empty");
    record("дел нет, уведомления не включены: экран не обещает «позову»", !promise.includes("позову") && promise.length > 0, promise);
    record(
      "уведомления не включены: строка «Настроить телефон» стоит сразу под словами сверху, над делами",
      Boolean(verdict && setup && calm && (await page.getByTestId("home-setup-top").getByTestId("setup-entry").count()) === 1 && setup.top >= verdict.bottom && setup.top - verdict.bottom <= 16 && setup.bottom <= calm.top),
      `слова до ${verdict?.bottom}, строка ${setup?.top}–${setup?.bottom}, дела с ${calm?.top}`,
    );
    record("уведомления не включены: строка о телефоне на экране одна", (await page.getByTestId("setup-entry").count()) === 1, `строк ${await page.getByTestId("setup-entry").count()}`);
    await shot(page, "empty");
    await close();

    // the phone gets pushes: «я позову» is true, and no line stands over the work
    const on = await open(browser, "case=empty&bare&push=on");
    await on.page.getByTestId("home-empty").waitFor({ state: "visible", timeout: 20_000 });
    const called = await until(async () => ((await on.page.getByTestId("home-empty-promise").innerText()) ?? "").includes("позову"), 10_000);
    record("уведомления включены: «Придёт задача — я позову», строки о телефоне под словами нет", called && (await on.page.getByTestId("home-setup-top").count()) === 0, ((await on.page.getByTestId("home-empty-promise").innerText()) ?? "").trim());
    await shot(on.page, "empty-push-on");
    await on.close();
  });

  // ---- one new order: «Принял» in one tap, on the first screen (D-173) ---------------------------
  for (const [label, size] of [
    ["iPhone 16", IPHONE],
    ["Android", ANDROID],
  ] as const) {
    await run(`новая задача · ${label}`, async () => {
      const { page, close } = await open(browser, "case=new&bare", { size });
      const focus = page.getByTestId("home-focus");
      await focus.waitFor({ state: "visible", timeout: 20_000 });
      await settle(page);
      record(`${label}: новая задача стоит «Главным сейчас»`, (await focus.getAttribute("data-stage")) === "waiting", `стадия ${await focus.getAttribute("data-stage")}`);
      const accept = focus.getByTestId("task-action-accept");
      const key = await accept.boundingBox();
      const bar = await page.locator("nav").last().boundingBox();
      const visible = Boolean(key && bar && key.y > 0 && key.y + key.height <= bar.y);
      record(`${label}: «Принял» на первом экране над панелью вкладок, без прокрутки`, visible, key && bar ? `низ кнопки ${Math.round(key.y + key.height)}, панель с ${Math.round(bar.y)}` : "нет кнопки");
      record(`${label}: «Принял» — крупная кнопка`, Boolean(key && key.height >= 52 && key.width >= 240), key ? `${Math.round(key.width)}×${Math.round(key.height)}` : "");
      record(`${label}: на карточке не больше трёх кнопок`, (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
      await shot(page, `new-${size.width}`);
      if (label !== "iPhone 16") return close();

      // the words on top are about the card under them, and the line about the phone stands between them
      const headline = ((await page.getByTestId("home-headline").innerText()) ?? "").replace(/\s+/g, " ").trim();
      record("новая задача: слова сверху начинаются с неё", headline.startsWith("1 новая"), headline);
      const wordsBox = await place(page, "home-verdict");
      const setupBox = await place(page, "home-setup-top");
      const focusBox = await place(page, "home-focus");
      record("уведомления не включены: строка о телефоне — между словами и главным делом", Boolean(wordsBox && setupBox && focusBox && setupBox.top >= wordsBox.bottom && setupBox.bottom <= focusBox.top), `слова до ${wordsBox?.bottom}, строка ${setupBox?.top}–${setupBox?.bottom}, дело с ${focusBox?.top}`);
      record("новая задача: бирюзовая главная кнопка на первом экране одна — «Принял»", (await accentKeys(page, bar?.y ?? size.height)).join(" ") === "task-action-accept", (await accentKeys(page, bar?.y ?? size.height)).join(" "));
      const underWords = focusBox?.top ?? -1;
      const underCard = (await place(page, "home-numbers"))?.top ?? -1;

      // one tap: written at once, the card says so where the key was, the numbers follow
      const before = (await calls(page)).length;
      const taskId = await focus.getAttribute("data-task");
      await watchFlights(page);
      const tileSeen = await workTileSeen(page);
      await accept.click();
      // a second tap on the same spot lands on nothing
      if (key) await page.mouse.click(key.x + key.width / 2, key.y + key.height / 2);
      // the «В работе» tile is under the bar of tabs: the copy of the card has nowhere to land and does not take off
      await settle(page, 300);
      record("«Принял»: плитка «В работе» не на виду (под панелью вкладок) — копия карточки не летит", !tileSeen && (await flights(page)) === 0, `плитка на виду: ${tileSeen}, полётов ${await flights(page)}`);
      const said = await until(async () => (await page.getByTestId("order-settled").count()) > 0, 1_200);
      record("«Принял»: ответ «Принято · в работе» встал на место кнопки сразу", said && (await page.getByTestId("order-settled").innerText()).includes("Принято"), said ? (await page.getByTestId("order-settled").innerText()).trim() : "нет");
      // nothing moves under the thumb: the card is as tall with the answer as it was with the keys, the words keep their room
      const held = { words: (await place(page, "home-focus"))?.top ?? -99, card: (await place(page, "home-numbers"))?.top ?? -99 };
      record("«Принял»: карточка и блок под ней не сдвинулись, пока стоит ответ", Math.abs(held.words - underWords) <= 2 && Math.abs(held.card - underCard) <= 2, `дело ${underWords} → ${held.words}, блок под карточкой ${underCard} → ${held.card}`);
      await shot(page, "new-accepted");
      const sent = (await calls(page)).slice(before).filter((call) => call.path.includes("/transition") || call.path.includes("transition_task"));
      record("«Принял»: один вызов, и он про эту задачу", sent.length === 1 && JSON.stringify(sent[0]).includes("accepted"), `вызовов ${sent.length}${sent[0] ? ` · ${sent[0].path}` : ""}`);
      const moved = await until(async () => (await tile(page, "work")) === "1" && (await tile(page, "mine")) === "0");
      record("«Принял»: плитки пересчитались — «Ждут вас» 0, «В работе» 1", moved, `ждут ${await tile(page, "mine")}, в работе ${await tile(page, "work")}`);
      const after = await until(async () => (await page.getByTestId("order-settled").count()) === 0 && (await page.locator(`[data-task="${taskId}"]`).first().getAttribute("data-stage")) !== "waiting", 5_000);
      record("«Принял»: карточка сменила стадию и снова с кнопками", after, `стадия ${await attr(page.locator(`[data-task="${taskId}"]`), "data-stage")}`);
      await settle(page, 900);
      const rested = { words: (await place(page, "home-focus"))?.top ?? -99, card: (await place(page, "home-numbers"))?.top ?? -99 };
      record("«Принял»: и когда кнопки вернулись — карточка и блок под ней там же (≤ 2 px)", Math.abs(rested.words - underWords) <= 2 && Math.abs(rested.card - underCard) <= 2, `дело ${underWords} → ${rested.words}, блок под карточкой ${underCard} → ${rested.card}`);
      await shot(page, "new-after");
      await close();
    });
  }

  // ---- in work: «Выполнено» and «Нужно больше времени» -------------------------------------------
  await run("в работе", async () => {
    const { page, close } = await open(browser, "case=work&bare");
    const focus = page.getByTestId("home-focus");
    await focus.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    record("в работе: главным стоит задача в работе с ближайшим сроком", (await focus.getAttribute("data-stage")) === "working", `стадия ${await focus.getAttribute("data-stage")}`);
    record("в работе: на карточках не больше трёх кнопок", (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
    // the ring says what it counts, and does not say the closed day's «всё сдано» while something is in hand
    const caption = ((await page.getByTestId("home-day-caption").innerText()) ?? "").replace(/\s+/g, " ").trim();
    record("в работе: подпись кольца называет, что оно считает; «всё сдано» не сказано", caption.length > 0 && caption !== "всё сдано" && (await page.getByTestId("home-day-ring").getAttribute("data-closed")) === null, caption);
    // nothing waits for a tap: the work going in time is open by itself, not a shut row
    const calmWork = await fold(page, "work");
    record("в работе: ничего не ждёт — строка «В работе» раскрыта сама, карточки под ней", Boolean(calmWork?.open) && (await page.locator("[data-testid='home-order'][data-stage='working']").count()) === calmWork?.count, JSON.stringify(calmWork && { open: calmWork.open, count: calmWork.count }));
    // the meeting of a day with orders is a row with the hour and the name; a tap opens it in place
    const meetingsRow = await fold(page, "meetings");
    record("в работе: встреча без приглашения — свёрнутой строкой с часом и названием", Boolean(meetingsRow && !meetingsRow.open && /\d{2}:\d{2} · /.test(meetingsRow.hint)) && (await page.getByTestId("event-row").count()) === 0, meetingsRow?.hint ?? "нет строки");
    await page.getByTestId("home-fold-meetings").click();
    record("в работе: тап по строке «Встречи» раскрывает встречу на месте, с дорогой в календарь", (await until(async () => (await page.getByTestId("home-meetings").getByTestId("event-row").count()) === 1, 3_000)) && (await page.getByTestId("home-meetings-calendar").count()) === 1);
    await page.getByTestId("home-fold-meetings").click();
    await until(async () => (await page.getByTestId("event-row").count()) === 0, 3_000);
    // today asks for nothing more (the work in hand is due on other days): the ring is not a key, and
    // the tiles that count nothing show no «0» — a sign and a word, muted
    await page.evaluate(() => window.scrollTo(0, 0));
    const ringKey = page.getByTestId("home-ring-go");
    const ringBox = await ringKey.boundingBox();
    if (ringBox) await page.mouse.click(ringBox.x + ringBox.width / 2, ringBox.y + ringBox.height / 2);
    await settle(page, 500);
    record("в работе: на сегодня ничего не осталось — кольцо не кнопка, тап ничего не открывает", (await ringKey.isDisabled()) && (await ringKey.getAttribute("data-left")) === "0" && (await page.getByTestId("home-slice").count()) === 0, `осталось ${await ringKey.getAttribute("data-left")}`);
    const blank = await page.getByTestId("home-tile-review").evaluate((node) => {
      const figure = node.querySelector("[data-testid='tile-blank']");
      return { zero: node.getAttribute("data-value"), figure: figure ? getComputedStyle(figure).opacity : "нет", tick: node.querySelectorAll("[data-testid='tile-calm']").length };
    });
    record("в работе: плитка с нулём («На проверке») — без цифры «0» и без галочки", blank.zero === "0" && blank.figure === "0" && blank.tick === 0, JSON.stringify(blank));
    await settle(page, 300);
    await shot(page, "work");

    // «Нужно больше времени»: the deadline's own sheet, time only (D-187)
    await focus.getByTestId("order-more-time").click();
    const sheet = page.getByTestId("cant-sheet");
    const opened = await until(async () => sheet.isVisible(), 4_000);
    record("«Нужно больше времени» открывает лист просьбы о сроке", opened);
    await settle(page, 500);
    await shot(page, "work-more-time");
    await closeSheet(page, sheet);

    // «Выполнено»: the report sheet, then the order goes to review and the ring counts it
    const taskId = await focus.getAttribute("data-task");
    const ringBefore = Number(await attr(page.getByTestId("home-day-ring"), "data-done"));
    const before = (await calls(page)).length;
    await focus.getByTestId("task-action-complete").click();
    const send = page.locator('button:not([data-testid="task-action-complete"])', { hasText: "Выполнено" }).last();
    await send.waitFor({ state: "visible", timeout: 5_000 });
    await settle(page, 500);
    await shot(page, "work-report-sheet");
    await send.click();
    const handedIn = await until(async () => (await attr(page.locator(`[data-task="${taskId}"]`), "data-stage")) === "review");
    record("«Выполнено»: задача ушла на проверку", handedIn, `стадия ${await attr(page.locator(`[data-task="${taskId}"]`), "data-stage")}`);
    // the hand-in is answered where the key was — the family of «Принял»: the card stays for a moment and says so
    const receipt = page.locator(`[data-testid="home-focus"][data-task="${taskId}"]`).getByTestId("order-settled");
    const answered = await until(async () => (await receipt.count()) === 1, 1_500);
    record("«Выполнено»: на месте кнопки — «Сдано · ждёт…», карточка осталась под пальцем", answered && (await receipt.innerText()).includes("Сдано · ждёт"), answered ? (await receipt.innerText()).trim() : "нет ответа");
    await shot(page, "work-handed-answer");
    // …and then goes to the handed-in: a row with a number, folded — work still in hand is what stands open
    const handedRow = await until(async () => (await page.getByTestId("order-settled").count()) === 0 && (await fold(page, "review"))?.count === 1, 5_000);
    record("«Выполнено»: ответ постоял и ушёл, задача встала в строку «На проверке · 1»", handedRow && (await page.locator(`[data-testid="home-focus"][data-task="${taskId}"]`).count()) === 0, JSON.stringify(await fold(page, "review")));
    const sent = (await calls(page)).slice(before).filter((call) => JSON.stringify(call).includes("pending_review"));
    record("«Выполнено»: один вызов сдачи", sent.length === 1, `вызовов ${sent.length}`);
    const counted = await until(async () => (await tile(page, "review")) === "1");
    record("«Выполнено»: плитка «На проверке» — 1", counted, `на проверке ${await tile(page, "review")}`);
    // read at once, before any re-read of the day: the ring adds on the tap itself (principle 1a)
    const ring = Number(await attr(page.getByTestId("home-day-ring"), "data-done"));
    record("«Выполнено»: кольцо дня прибавило сданное сразу", ring === ringBefore + 1, `было ${ringBefore}, стало ${ring}`);
    await settle(page, 900);
    await shot(page, "work-handed-in");
    await close();
  });

  // ---- the stages by their look ------------------------------------------------------------------
  for (const [which, stage, words] of [
    ["soon", "soon", "Срок близко"],
    ["overdue", "overdue", "Просрочено"],
    ["rework", "rework", "Доработка"],
  ] as const) {
    await run(which, async () => {
      const { page, close } = await open(browser, `case=${which}&bare`);
      const focus = page.getByTestId("home-focus");
      await focus.waitFor({ state: "visible", timeout: 20_000 });
      await settle(page);
      const label = (await focus.getByTestId("order-stage").innerText()).trim();
      record(`${which}: «Главное сейчас» в стадии «${words}»`, (await focus.getAttribute("data-stage")) === stage && label === words, `стадия ${await focus.getAttribute("data-stage")} · «${label}»`);
      record(`${which}: на карточках не больше трёх кнопок`, (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
      if (which !== "rework") {
        // the figures carry their units: «2 ч 13 мин» cannot be read as minutes and seconds
        const clock = focus.getByTestId("home-countdown");
        const said = async () => (await clock.innerText()).replace(/\s+/g, " ").trim();
        const first = await said();
        record(`${which}: отсчёт с единицами — часы и минуты`, /^\d+ ч \d{2} мин$/.test(first), first);
        const deadline = focus.getByTestId("focus-deadline");
        const words = ((await deadline.getByTestId("home-time-words").innerText()) ?? "").trim();
        record(`${which}: рядом с числом сказано, что оно значит`, words === (which === "overdue" ? "просрочено" : "до срока"), words);
        const ends = ((await focus.getByTestId("home-time-ends").innerText()) ?? "").replace(/\s+/g, " ").trim();
        const due = ((await deadline.getByTestId("home-time-due").innerText()) ?? "").replace(/\s+/g, " ").trim();
        record(`${which}: сам срок — цифрой рядом с отсчётом, день над часом; когда выдана — последней строкой карточки`, /^выдана .+\d{2}:\d{2}/.test(ends) && /^\S+ \d{2}:\d{2}$/.test(due), `${ends} | ${due}`);
        const bar = await deadline.getByTestId("home-timebar").evaluate((track) => {
          const fill = track.querySelector(":scope > span > span") ?? track.querySelector(":scope > span");
          const box = track.getBoundingClientRect();
          const part = fill?.getBoundingClientRect();
          const run = fill?.getAnimations().flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes().map((frame) => String(frame.transform))) ?? [];
          return { share: part ? part.width / box.width : -1, atEnd: part ? Math.abs(part.right - box.right) < 1.5 : false, marks: track.querySelectorAll("i, [class*='Tick']").length, run: run.join(" → "), late: track.querySelector("[data-late]") !== null };
        });
        if (which === "soon") {
          // 2 h 13 min left of some 9 h: the bar is what is left, it stands at the deadline's end and runs out to nothing
          record("soon: полоса — оставшееся время, тает к сроку, без делений", bar.share > 0.1 && bar.share < 0.45 && bar.atEnd && bar.marks === 0 && bar.run.includes("scaleX(0)"), `доля ${bar.share.toFixed(2)}, у конца ${bar.atEnd}, делений ${bar.marks}, ход ${bar.run}`);
        } else {
          record("overdue: полоса срока вышла — заштрихована целиком, не тает", bar.late && bar.share > 0.98 && bar.marks === 0, `доля ${bar.share.toFixed(2)}`);
        }
        // the count goes: a minute on, the figures are other
        await page.clock.fastForward(61_000);
        await settle(page, 300);
        record(`${which}: отсчёт идёт`, first !== (await said()), `${first} → ${await said()}`);
      } else {
        record("rework: слова директора на карточке", (await focus.innerText()).includes("вернул"));
      }
      if (which === "overdue") {
        record("overdue: плитка «Ждут вас» говорит о просрочке", ((await page.getByTestId("home-tile-mine").innerText()) ?? "").includes("просроч"));
      }
      if (which === "soon") {
        // a deadline hours away is said on top, in amber — and the tile does not answer it with a green tick
        const line = ((await page.getByTestId("home-headline").innerText()) ?? "").trim();
        const mine = page.getByTestId("home-tile-mine");
        record("soon: слова сверху — про срок, янтарём", /^Срок /.test(line) && (await page.getByTestId("home-verdict").getAttribute("data-tone")) === "warn", `«${line}» · ${await page.getByTestId("home-verdict").getAttribute("data-tone")}`);
        record("soon: плитка «Ждут вас» без зелёной галочки и без «ничего не ждёт»", (await mine.getByTestId("tile-calm").count()) === 0 && !((await mine.innerText()) ?? "").includes("ничего не ждёт"), ((await mine.innerText()) ?? "").replace(/\s+/g, " "));
      }
      // every order is counted in one tile, and a tile's number is the cards of its part
      const parts = await cardsBySlice(page);
      record(
        `${which}: плитки считают карточки своей части экрана, задача стоит один раз`,
        parts.twice === 0 && Number(await tile(page, "mine")) === parts.mine && Number(await tile(page, "work")) === parts.work && Number(await tile(page, "review")) === parts.review,
        `плитки ${await tile(page, "mine")}/${await tile(page, "work")}/${await tile(page, "review")}, карточек ${parts.mine}/${parts.work}/${parts.review}`,
      );
      if (which === "soon") {
        // the deadline passes under the eyes: the card, its words and its figures turn together, with no reload
        await shot(page, "soon");
        const taskId = (await focus.getAttribute("data-task")) ?? "";
        const dueIso = await page.evaluate((id) => String(window.__homeDay?.tasks.find((row) => row.id === id)?.deadline ?? ""), taskId);
        const leftMs = new Date(dueIso).getTime() - (await page.evaluate(() => Date.now()));
        await page.clock.fastForward(leftMs - 5_000);
        await settle(page, 400);
        const before = { stage: await focus.getAttribute("data-stage"), figures: await focus.getByTestId("home-countdown").innerText() };
        record("soon: за секунды до срока карточка ещё «Срок близко», отсчёт в секундах", before.stage === "soon" && /^\d с$/.test(before.figures.replace(/\s+/g, " ").trim()), `${before.stage} · ${before.figures.replace(/\s+/g, " ")}`);
        // the real seconds go by: the page's own timers bring the deadline, nothing is pushed from here
        await page.waitForTimeout(6_500);
        const turned = {
          stage: await focus.getAttribute("data-stage"),
          label: (await focus.getByTestId("order-stage").innerText()).trim(),
          late: (await focus.getByTestId("home-countdown").getAttribute("data-late")) !== null,
          words: ((await focus.getByTestId("home-time-words").innerText()) ?? "").trim(),
          hatched: (await focus.locator("[data-testid='home-timebar'] [data-late]").count()) === 1,
        };
        record(
          "soon: срок прошёл на глазах — карточка, слова, отсчёт и полоса стали «просрочено» разом, без перезагрузки",
          turned.stage === "overdue" && turned.label === "Просрочено" && turned.late && turned.words === "просрочено" && turned.hatched,
          JSON.stringify(turned),
        );
        record("soon → просрочено: слова сверху и плитка «Ждут вас» сказали то же", await until(async () => /просроч/.test((await page.getByTestId("home-headline").innerText()) ?? "") && (await tile(page, "mine")) === "1", 3_000), `«${((await page.getByTestId("home-headline").innerText()) ?? "").trim()}», ждут ${await tile(page, "mine")}`);
      }
      const dots = await page.locator('[data-testid="home-week"] [data-dots]:not([data-dots="0"])').count();
      record(`${which}: срок стоит точкой на неделе`, dots > 0, `дней с точками ${dots}`);
      await shot(page, which === "soon" ? "soon-passed" : which);
      await close();
    });
  }

  // ---- all handed in -----------------------------------------------------------------------------
  await run("всё сдано", async () => {
    const { page, close } = await open(browser, "case=review&bare");
    await page.getByTestId("home-order").first().waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    record("всё сдано: главного дела нет, кнопок на карточках нет", (await page.getByTestId("home-focus").count()) === 0 && (await maxKeys(page)) === 0);
    const ring = page.getByTestId("home-day-ring");
    record("всё сдано: кольцо дня закрыто", (await ring.getAttribute("data-closed")) !== null, `${await ring.getAttribute("data-done")} из ${await ring.getAttribute("data-total")}`);
    record("всё сдано: плитка «На проверке» считает сданное", Number(await tile(page, "review")) === (await page.getByTestId("home-order").count()), `на проверке ${await tile(page, "review")}`);
    // nothing waits and nothing is in hand: the handed-in stands open by itself — the day is not one shut row
    record("всё сдано: строка «На проверке» раскрыта сама", Boolean((await fold(page, "review"))?.open));
    await shot(page, "review");
    // the tile shows its orders in a sheet over this very page; handed-in work has no keys there either
    await page.getByTestId("home-tile-review").click();
    const reviewSheet = page.getByTestId("home-slice");
    const reviewOpened = await until(async () => reviewSheet.isVisible(), 3_000);
    const reviewSlice = await sliceSheet(page);
    record("всё сдано: тап по плитке «На проверке» открывает шторку со сданным, на этой странице", reviewOpened && new URL(page.url()).pathname === "/dev/home" && reviewSlice?.slice === "review" && reviewSlice.cards === Number(await tile(page, "review")) && reviewSlice.keys === 0, JSON.stringify(reviewSlice));
    await shot(page, "review-sheet");
    await closeSheet(page, reviewSheet);
    await close();
  });

  // ---- a bit of everything, the evening, the report not in ---------------------------------------
  await run("всего понемногу", async () => {
    const { page, close } = await open(browser, "case=mix&bare", { draft: true });
    const ether = page.getByTestId("home-ether");
    await ether.waitFor({ state: "visible", timeout: 20_000 });
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    // no named helper inside `evaluate`: the runner's wrapper for it does not exist in the page
    const tops = await page.evaluate(
      (ids) => ids.map((id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().top ?? -1),
      ["home-ether", "home-verdict", "home-focus", "home-day-ring", "home-words", "home-meetings", "home-week", "home-my-day"],
    );
    const order = { ether: tops[0], verdict: tops[1], focus: tops[2], ring: tops[3], words: tops[4], meetings: tops[5], week: tops[6], day: tops[7] };
    record(
      "порядок: «Эфир» → слова → «Главное сейчас» → числа → что ещё ждёт ответа (слово директора, приглашение) → неделя → день",
      order.ether >= 0 &&
        order.ether < order.verdict &&
        order.verdict < order.focus &&
        order.focus < order.ring &&
        order.ring < order.words &&
        order.words < order.meetings &&
        order.meetings < order.week &&
        order.week < order.day,
      JSON.stringify(Object.fromEntries(Object.entries(order).map(([key, value]) => [key, Math.round(value)]))),
    );
    const key = await page.getByTestId("home-focus").getByTestId("task-action-accept").boundingBox();
    const bar = await page.locator("nav").last().boundingBox();
    // the compact card of «Эфир» leaves the main key real room over the tab bar, not a hair of it
    record("с карточкой «Эфира» сверху «Принял» всё равно на первом экране, с запасом", Boolean(key && bar && key.y + key.height + 40 <= bar.y), key && bar ? `низ кнопки ${Math.round(key.y + key.height)}, панель с ${Math.round(bar.y)}` : "нет кнопки");
    record("на карточках не больше трёх кнопок", (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
    // the words on top are said in the order of the cards: the main deed's piece first, the late one red beside it
    const line = ((await page.getByTestId("home-headline").innerText()) ?? "").replace(/\s+/g, " ").trim();
    const tones = await page.getByTestId("home-headline").evaluate((node) => [...node.querySelectorAll("[data-tone]")].map((piece) => piece.getAttribute("data-tone")).join(" "));
    record("слова сверху — в порядке карточек: новая задача первой, просрочка красным рядом", (await page.getByTestId("home-focus").getAttribute("data-stage")) === "waiting" && /^1 новая задача, 1 просрочена$/.test(line), `«${line}» · ${tones}`);
    // one key of the first screen wears the accent: the main deed's
    const teal = await accentKeys(page, bar?.y ?? IPHONE.height);
    record("на первом экране бирюзовая главная кнопка одна — у главного дела", teal.join(" ") === "task-action-accept", teal.join(" ") || "нет");
    // every order is counted in one tile, and a tile's number is the cards of its part
    const parts = await cardsBySlice(page);
    record(
      "плитки считают карточки своей части экрана, каждая задача стоит один раз",
      parts.twice === 0 && Number(await tile(page, "mine")) === parts.mine && Number(await tile(page, "work")) === parts.work && Number(await tile(page, "review")) === parts.review,
      `плитки ${await tile(page, "mine")}/${await tile(page, "work")}/${await tile(page, "review")}, карточек ${parts.mine}/${parts.work}/${parts.review}`,
    );
    // the row that only said «встреч нет» is not there
    record("строки «Календарь · встреч нет» на экране нет", !((await page.getByTestId("home-my-day").innerText()) ?? "").includes("встреч нет") && (await page.getByTestId("home-link-calendar").count()) === 0);
    await shot(page, "mix");

    // the quiet is folded while something waits for a tap: rows with a number and a hint, no cards under them
    const workRow = await fold(page, "work");
    const reviewRow = await fold(page, "review");
    record(
      "что-то ждёт нажатия — «В работе» и «На проверке» свёрнуты в строки с числом и намёком",
      Boolean(workRow && reviewRow && !workRow.open && !reviewRow.open && workRow.count > 0 && reviewRow.count > 0 && workRow.hint.length > 0 && reviewRow.hint.length > 0) &&
        (await page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working'], [data-testid='home-my-work'] [data-testid='home-order'][data-stage='review']").count()) === 0,
      `в работе ${workRow?.count} «${workRow?.hint}» · на проверке ${reviewRow?.count} «${reviewRow?.hint}»`,
    );
    record("свёрнутая строка — крупная: не ниже 52 px", Boolean(workRow?.box && reviewRow?.box && workRow.box.height >= 52 && reviewRow.box.height >= 52), `${workRow?.box?.height} / ${reviewRow?.box?.height}`);
    // a heavy day: one large card — the main deed's; whatever else calls is a compact card, the quiet is rows
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    record("тяжёлый день со всем сразу — не длиннее трёх экранов", tall / IPHONE.height <= 3.05, `${tall} px · ${(tall / IPHONE.height).toFixed(2)} экрана`);
    const compact = "[data-testid='home-my-work'] [data-testid='home-order'][data-compact]";
    const rows = await page.evaluate((selector) => {
      return [...document.querySelectorAll(selector)].map((card) => {
        const box = card.getBoundingClientRect();
        const key = card.querySelector("[data-testid^='task-action-']")?.getBoundingClientRect();
        const back = card.querySelector("[data-testid='order-back-words']");
        return {
          stage: card.getAttribute("data-stage") ?? "",
          word: (card.querySelector("[data-testid='order-stage']")?.textContent ?? "").trim(),
          due: (card.querySelector("[data-testid='order-due']")?.textContent ?? "").replace(/\s+/g, " ").trim(),
          height: Math.round(box.height),
          keys: card.querySelectorAll("[data-testid^='task-action-']").length,
          key: key ? `${Math.round(key.width)}×${Math.round(key.height)}` : "",
          keyAtRight: Boolean(key && key.left > box.left + box.width / 2 && key.height >= 44),
          backLines: back ? Math.round(back.getBoundingClientRect().height / parseFloat(getComputedStyle(back).lineHeight)) : 0,
        };
      });
    }, compact);
    const stageWords: Record<string, string> = { overdue: "Просрочено", soon: "Срок близко", waiting: "Ожидает принятия", rework: "Доработка", working: "Принято · в работе" };
    record(
      "«Ещё ждут вас» — компактными карточками: просрочка первой; слово стадии, срок и одна кнопка не ниже 44 px справа",
      rows.length === 2 && rows[0].stage === "overdue" && rows[1].stage === "rework" && rows.every((row) => stageWords[row.stage] === row.word && row.due.length > 0 && row.keys === 1 && row.keyAtRight),
      JSON.stringify(rows.map((row) => `${row.word} ${row.due} · кнопка ${row.key}`)),
    );
    record(
      "компактная карточка — 72–84 px; с цитатой возврата — она одной строкой, карточка не выше 108 px",
      rows.every((row) => (row.stage === "rework" ? row.backLines === 1 && row.height <= 108 : row.height >= 72 && row.height <= 84)),
      rows.map((row) => `${row.stage} ${row.height}`).join(" · "),
    );
    record("зовущее поручение не стоит второй крупной карточкой: карточки ближайшего срока на экране нет", (await page.getByTestId("home-deadline-order").count()) === 0);
    // the hint of a folded row runs under its number, to the sign at the right — not cut short of it
    const hintRuns = await page.getByTestId("home-fold-work").evaluate((row) => {
      const hint = row.querySelector("[data-testid='home-fold-work-hint']")?.getBoundingClientRect();
      const count = row.querySelector("[data-testid='home-fold-work-count']")?.getBoundingClientRect();
      return hint && count ? { hint: Math.round(hint.right), count: Math.round(count.right), under: hint.top >= count.bottom - 4 } : null;
    });
    record("намёк свёрнутой строки идёт на всю ширину — под числом, до знака справа", Boolean(hintRuns && hintRuns.hint >= hintRuns.count - 1 && hintRuns.under), JSON.stringify(hintRuns));
    // the letters of the week's days are read, not guessed
    const letters = await page.getByTestId("home-week").evaluate((week) => Math.min(...[...week.querySelectorAll("span")].filter((node) => /^[А-Яа-я]{2}$/.test((node.textContent ?? "").trim())).map((node) => parseFloat(getComputedStyle(node).fontSize))));
    record("буквы дней недели — не мельче 12 px", letters >= 12, `${letters} px`);

    // a tap on the card — not on its key — unfolds it in place into the whole card; «⌄» at its corner folds it back
    const firstRow = page.locator(compact).first();
    const rowTask = await firstRow.getAttribute("data-task");
    await firstRow.scrollIntoViewIfNeeded();
    await settle(page, 300);
    const whole = page.locator(`[data-testid='home-my-work'] [data-testid='home-order'][data-task="${rowTask}"]`);
    const topOf = async () => Math.round(((await whole.boundingBox())?.y ?? -99) + (await page.evaluate(() => window.scrollY)));
    const rowTop = await topOf();
    await firstRow.getByTestId("order-unfold").click({ position: { x: 90, y: 16 } });
    const unfoldedRow = await until(async () => (await whole.getAttribute("data-compact")) === null && (await whole.locator("[data-testid^='task-action-']").count()) === 3, 3_000);
    await settle(page, 600);
    record("тап по компактной карточке раскрывает её на месте в полную: «Выполнено», «Уточнить», «Не могу» — три кнопки", unfoldedRow && (await maxKeys(page)) <= 3 && Math.abs((await topOf()) - rowTop) <= 1, `кнопок ${await whole.locator("[data-testid^='task-action-']").count()}, верх ${rowTop} → ${await topOf()}`);
    await shot(page, "mix-row-unfolded");
    await whole.getByTestId("order-fold").click();
    record("«⌄» в углу раскрытой карточки сворачивает её обратно", await until(async () => (await whole.getAttribute("data-compact")) !== null, 3_000));
    await settle(page, 600);

    // a tile is a filter: its tap shows exactly the orders it counts, in a sheet, each with its keys
    for (const [name, label] of [
      ["work", "В работе"],
      ["review", "На проверке"],
      ["mine", "Ждут вас"],
    ] as const) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page, 250);
      await page.getByTestId(`home-tile-${name}`).scrollIntoViewIfNeeded();
      const from = await page.evaluate(() => window.scrollY);
      await page.getByTestId(`home-tile-${name}`).click();
      const sheet = page.getByTestId("home-slice");
      const up = await until(async () => sheet.isVisible(), 3_000);
      await settle(page, 400);
      const slice = await sliceSheet(page);
      const number = Number(await tile(page, name));
      record(
        `плитка «${label}»: тап открывает шторку с её делами — число на плитке, в заголовке и число карточек одно`,
        up && new URL(page.url()).pathname === "/dev/home" && slice?.slice === name && slice.count === number && slice.cards === number && slice.title.endsWith(`· ${number}`) && (await page.evaluate(() => window.scrollY)) === from,
        JSON.stringify(slice),
      );
      record(`плитка «${label}»: в шторке на карточке не больше трёх кнопок, тап по карточке ведёт на экран задачи`, Boolean(slice && slice.keys <= 3 && slice.links === slice.cards && (name === "review" ? slice.keys === 0 : slice.keys >= 1)), `кнопок ${slice?.keys}, ссылок ${slice?.links}`);
      if (name === "mine") {
        // the sheet is the tile's: its name, the late order first, and the side keys are keys — not bare words
        const inSheet = await sheet.evaluate((node) => {
          const cards = [...node.querySelectorAll("[data-testid='home-order']")];
          const side = [...(cards[0]?.querySelectorAll("[data-testid='task-action-ask'], [data-testid='task-action-cant']") ?? [])];
          return {
            first: cards[0]?.getAttribute("data-stage") ?? "",
            side: side.map((key) => {
              const style = getComputedStyle(key);
              const plate = style.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(style.borderTopWidth) > 0;
              return `${Math.round(key.getBoundingClientRect().height)}${plate ? " кнопка" : " текст"}`;
            }),
          };
        });
        record("шторка «Ждут вас»: названа как плитка, просрочка первой, «Уточнить» и «Не могу» — кнопками", Boolean(slice?.title.startsWith("Ждут вас ·")) && inSheet.first === "overdue" && inSheet.side.length === 2 && inSheet.side.every((key) => /^(4[4-9]|[5-9]\d) кнопка$/.test(key)), JSON.stringify(inSheet));
        await shot(page, "mix-sheet-mine");
      }
      await closeSheet(page, sheet);
    }
    // the ring is a filter too: what today still asks for — the orders it counts and has not got yet
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 250);
    const ringKey = page.getByTestId("home-ring-go");
    await ringKey.scrollIntoViewIfNeeded();
    const dayRing = page.getByTestId("home-day-ring");
    const lacks = Number(await dayRing.getAttribute("data-total")) - Number(await dayRing.getAttribute("data-done"));
    await ringKey.click();
    const daySheet = page.getByTestId("home-slice");
    const dayUp = await until(async () => daySheet.isVisible(), 3_000);
    await settle(page, 400);
    const daySlice = await sliceSheet(page);
    record("тап по кольцу дня открывает шторку «На сегодня · осталось N» — столько карточек, сколько кольцу не хватает", dayUp && lacks > 0 && daySlice?.slice === "day" && daySlice.title === `На сегодня · осталось ${lacks}` && daySlice.cards === lacks, JSON.stringify(daySlice));
    await shot(page, "mix-sheet-day");
    await closeSheet(page, daySheet);
    // the main key of every other card is drawn in its card's colour, not in the accent
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 400);
    const others = await page.evaluate(() => {
      const keys = [...document.querySelectorAll("[data-testid='home-order'] .btn-primary, [data-testid='home-deadline-order'] .btn-primary, [data-testid='home-report-evening'] .btn-primary, [data-testid='home-ether'] .btn-primary")];
      // a key in the neutral plate says so itself (`data-key`, on it or on the wrapper round it)
      return { count: keys.length, teal: keys.filter((key) => !key.closest("[data-key]") && getComputedStyle(key).backgroundImage.includes("gradient")).length };
    });
    record("главные кнопки остальных карточек — нейтральные, не бирюзовые", others.count >= 2 && others.teal === 0, `кнопок ${others.count}, бирюзовых ${others.teal}`);

    // «Ознакомился» right on the card: one write, the card leaves, nothing else is asked
    let before = (await calls(page)).length;
    await page.getByTestId("home-ether-ack").click();
    const gone = await until(async () => (await ether.count()) === 0);
    const acks = (await calls(page)).slice(before).filter((call) => call.path.includes("announcement_acks"));
    record("«Ознакомился»: карточка «Эфира» ушла, запись одна", gone && acks.length === 1, `записей ${acks.length}`);

    // the evening's report with the words typed: «Сдать» in one tap
    const evening = page.getByTestId("home-report-evening");
    await evening.scrollIntoViewIfNeeded();
    await settle(page, 400);
    await shot(page, "mix-report");
    before = (await calls(page)).length;
    const send = evening.getByTestId("report-due-send");
    record("вечер: отчёт не сдан — строка с «Сдать» под неделей", (await send.count()) === 1);
    await send.click();
    const sentReport = await until(async () => (await evening.getByTestId("report-due-sent").count()) > 0 || (await evening.getByTestId("report-due-done").count()) > 0);
    // the day is re-read through an RPC (a POST that writes nothing): only the hand-in itself is counted
    const reports = (await calls(page)).slice(before).filter((call) => call.path.endsWith("/api/daily-report"));
    record("«Сдать»: отчёт ушёл одним вызовом", sentReport && reports.length === 1, `вызовов ${reports.length}`);

    // what else waits for an answer stands with the work that calls, over the week — once on the screen
    const day = page.getByTestId("home-my-day");
    const words = page.getByTestId("home-words");
    const meetings = page.getByTestId("home-meetings");
    record("ждёт ответа: непрочитанное слово директора — одно на экране, не в «дне» внизу", (await words.count()) === 1 && (await words.getByTestId("message-row").count()) >= 1 && (await day.getByTestId("message-row").count()) === 0);
    // the head over them names the director only while every unread word is the giver's (`unreadTitle`)
    const wordsHead = ((await words.textContent()) ?? "").slice(0, 40);
    record("ждёт ответа: над словом того, кто дал поручение, — «Слово директора»", wordsHead.includes("Слово директора"), wordsHead);
    record("ждёт ответа: встреча с приглашением — одна на экране, не в «дне» внизу", (await meetings.count()) === 1 && (await meetings.getByTestId("event-row").count()) >= 1 && (await day.getByTestId("event-row").count()) === 0);
    await day.scrollIntoViewIfNeeded();
    record("день: очки и серия", (await day.getByTestId("home-tile-points").count()) === 1 && (await day.getByTestId("home-tile-streak").count()) === 1);
    before = (await calls(page)).length;
    const going = meetings.getByTestId("event-row").getByRole("button", { name: "Буду", exact: true }).first();
    await going.scrollIntoViewIfNeeded();
    const place = (await meetings.boundingBox())?.y ?? -1;
    const scrolled = await page.evaluate(() => window.scrollY);
    await going.click();
    const answered = await until(async () => (await calls(page)).slice(before).some((call) => call.path.includes("respond_event")), 4_000);
    record("«Буду» на приглашении: один ответ", answered && (await calls(page)).slice(before).filter((call) => call.path.includes("respond_event")).length === 1);
    await settle(page, 500);
    // answered, the row stays where the thumb is: the block does not jump down into the quiet part
    const after = (await meetings.count()) === 1 ? ((await meetings.boundingBox())?.y ?? -1) + (await page.evaluate(() => window.scrollY)) - scrolled : -1;
    record("«Буду»: встреча осталась на месте под пальцем", after >= 0 && Math.abs(after - place) < 4 && (await day.getByTestId("event-row").count()) === 0, `было ${Math.round(place)}, стало ${Math.round(after)}`);
    await shot(page, "mix-day");

    // a folded row opens in place by a tap: its cards come under it, the row stays where the thumb is
    const rowBefore = await fold(page, "work");
    await page.getByTestId("home-fold-work").scrollIntoViewIfNeeded();
    const rowAt = (await page.getByTestId("home-fold-work").boundingBox())?.y ?? -1;
    await page.getByTestId("home-fold-work").click();
    const unfolded = await until(async () => (await page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working']").count()) === rowBefore?.count, 3_000);
    await settle(page, 600);
    const rowNow = await fold(page, "work");
    record("тап по строке «В работе» раскрывает её на месте: карточек столько, сколько сказано, строка не сдвинулась", unfolded && Boolean(rowNow?.open) && Math.abs((rowNow?.box?.y ?? -99) - rowAt) < 2 && rowNow?.box?.height === rowBefore?.box?.height, `карточек ${await page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working']").count()} из ${rowBefore?.count}, строка ${Math.round(rowAt)} → ${Math.round(rowNow?.box?.y ?? -1)}`);
    record("раскрытая строка не повторяет намёк — под ней сами карточки", rowNow?.hint === "");
    await shot(page, "mix-fold-open");
    // work handed in from a card of the list: the card leaves for «На проверке», a stamp stands where it was
    const listKey = page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working'] [data-testid='task-action-complete']").first();
    await listKey.scrollIntoViewIfNeeded();
    await settle(page, 300);
    const reviewBefore = Number(await tile(page, "review"));
    await listKey.click();
    const handIn = page.locator('button:not([data-testid="task-action-complete"])', { hasText: "Выполнено" }).last();
    await handIn.waitFor({ state: "visible", timeout: 5_000 });
    await settle(page, 400);
    await handIn.click();
    record("«Выполнено» на карточке списка: штамп на её месте, «На проверке» +1", (await until(async () => (await page.getByTestId("home-stamp").count()) > 0, 1_500)) && (await until(async () => Number(await tile(page, "review")) === reviewBefore + 1, 3_000)), `на проверке ${reviewBefore} → ${await tile(page, "review")}`);

    // the way «плитка → Принял» is as short as it was: the tile, then the key — and the sheet answers where the key was
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId("home-tile-mine").click();
    const mineSheet = page.getByTestId("home-slice");
    await until(async () => mineSheet.isVisible(), 3_000);
    await settle(page, 400);
    const waitingBefore = Number(await tile(page, "mine"));
    const acceptsBefore = (await calls(page)).length;
    const sheetOrder = await mineSheet.getByTestId("home-order").evaluateAll((cards) => cards.map((card) => card.getAttribute("data-task")).join(" "));
    await mineSheet.getByTestId("task-action-accept").first().click();
    const sheetAnswered = await until(async () => (await mineSheet.getByTestId("order-settled").count()) === 1, 2_000);
    const sheetHeld = await mineSheet.getByTestId("home-order").evaluateAll((cards) => cards.map((card) => card.getAttribute("data-task")).join(" "));
    record("«Принял» в шторке плитки: два тапа от экрана, ответ на месте кнопки, список под пальцем не перестроился", sheetAnswered && sheetHeld === sheetOrder, sheetAnswered ? (await mineSheet.getByTestId("order-settled").innerText()).trim() : "нет ответа");
    const acceptedInSheet = (await calls(page)).slice(acceptsBefore).filter((call) => call.path.includes("/transition") || call.path.includes("transition_task"));
    record("«Принял» в шторке: один вызов, плитка «Ждут вас» −1", acceptedInSheet.length === 1 && (await until(async () => Number(await tile(page, "mine")) === waitingBefore - 1, 3_000)), `вызовов ${acceptedInSheet.length}, ждут ${await tile(page, "mine")}`);
    // the receipt has stood: the card leaves the sheet for its new part, the sheet holds what still waits
    record("«Принял» в шторке: карточка ушла из «Ждут вас», в шторке осталось то, что ждёт", await until(async () => (await sliceSheet(page))?.cards === waitingBefore - 1 && (await mineSheet.getByTestId("order-settled").count()) === 0, 4_000), JSON.stringify(await sliceSheet(page)));
    await closeSheet(page, mineSheet);
    await close();
  });

  // ---- a busy day: the nearest deadline of work in hand has its own card ---------------------------
  await run("плотный день", async () => {
    const { page, close } = await open(browser, "case=busy&bare&push=on");
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    // the card says its order's stage — the word of its colour — and the clock says the time; it is work in hand, never an order that calls
    const deadlineCard = page.getByTestId("home-deadline-order");
    const deadlineStage = (await attr(deadlineCard, "data-stage")) ?? "";
    const deadlineWord = (await deadlineCard.count()) === 1 ? (await deadlineCard.getByTestId("home-deadline-stage").innerText()).trim() : "";
    record("карточка ближайшего срока — у работы в руках, говорит слово своей стадии", ({ soon: "Срок близко", working: "Принято · в работе" } as Record<string, string>)[deadlineStage] === deadlineWord && deadlineWord.length > 0, `${deadlineStage} · «${deadlineWord}»`);
    const more = page.getByTestId("home-more-time");
    record("ближайший срок — своей карточкой с «Нужно больше времени»", (await more.count()) === 1);
    await more.scrollIntoViewIfNeeded();
    await more.click();
    const sheet = page.getByTestId("cant-sheet");
    record("«Нужно больше времени» на карточке срока открывает тот же лист", await until(async () => sheet.isVisible(), 4_000));
    await closeSheet(page, sheet);
    await shot(page, "busy");
    await close();
  });

  // ---- an order that comes while the screen is looked at does not take the main key from under the thumb ----
  await run("новая задача при открытом экране", async () => {
    const { page, close } = await open(browser, "case=work&push=on");
    const work = page.getByTestId("home-my-work");
    const focus = page.getByTestId("home-focus");
    await focus.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    const lead = async () => `${await work.getAttribute("data-hero")} ${await focus.getAttribute("data-task")} ${await focus.locator("[data-testid^='task-action-']").first().getAttribute("data-testid")}`;
    const stood = await lead();
    await page.getByTestId("sandbox-+ задача").click();
    const came = await until(async () => (await tile(page, "mine")) === "1");
    await settle(page, 900);
    record("новая задача при открытом экране: «Главное сейчас» и его кнопка «Выполнено» остались на месте", came && (await lead()) === stood && stood.endsWith("task-action-complete"), `${stood} → ${await lead()}`);
    const row = page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-compact]").first();
    const rowTask = (await attr(row, "data-task")) ?? "";
    record("новая задача при открытом экране: встала первой строкой «Ждут вас» со своей кнопкой «Принял»", (await attr(row, "data-stage")) === "waiting" && (await row.getByTestId("task-action-accept").count()) === 1 && rowTask !== stood.split(" ")[1], `${await attr(row, "data-stage")} · ${rowTask}`);
    await shot(page, "push-row");

    // «Принял» there is still one tap: one call, the receipt where the key was, the row under the thumb; the tile is on view — the copy flies into it
    await row.getByTestId("task-action-accept").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 160));
    await settle(page, 300);
    await watchFlights(page);
    const tileSeen = await workTileSeen(page);
    const before = (await calls(page)).length;
    const key = await row.getByTestId("task-action-accept").boundingBox();
    await row.getByTestId("task-action-accept").click();
    // a drumming finger: the second tap on the same spot presses nothing
    if (key) await page.mouse.click(key.x + key.width / 2, key.y + key.height / 2);
    const held = page.locator(`[data-testid='home-my-work'] [data-testid='home-order'][data-compact][data-task="${rowTask}"]`);
    const answered = await until(async () => (await held.getByTestId("order-settled").count()) === 1, 1_500);
    const sentAccept = (await calls(page)).slice(before).filter((call) => call.path.includes("/transition") || call.path.includes("transition_task"));
    record("«Принял» в строке — один тап: один вызов, расписка на месте кнопки, строка осталась под пальцем", answered && sentAccept.length === 1 && (await held.getByTestId("order-stage").innerText()).trim() === "Принято · в работе", `вызовов ${sentAccept.length}, «${answered ? (await held.getByTestId("order-stage").innerText()).trim() : "нет ответа"}»`);
    record("«Принял» в строке: плитка «В работе» на виду — копия карточки летит в неё", tileSeen && (await until(async () => (await flights(page)) === 1, 1_000)), `плитка на виду: ${tileSeen}, полётов ${await flights(page)}`);
    await shot(page, "push-row-accepted");
    record("«Принял» в строке: расписка постояла, строка ушла из «Ждут вас»", await until(async () => (await held.count()) === 0 && (await tile(page, "mine")) === "0", 5_000), `ждут ${await tile(page, "mine")}`);
    await settle(page, 600);

    // the person comes back to the screen: the order that came meanwhile is the main deed now
    const settledLead = await lead();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId("sandbox-+ задача").click();
    await until(async () => (await tile(page, "mine")) === "1");
    await settle(page, 900);
    const whileSeen = await lead();
    // (no function with a name inside `evaluate`: the runner's wrapper for it does not exist in the page)
    await page.evaluate(() => {
      for (const state of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    const cameBack = await until(async () => (await focus.getAttribute("data-stage")) === "waiting" && (await focus.getByTestId("task-action-accept").count()) === 1, 3_000);
    record("вернулся на экран: пришедшая задача стала «Главным сейчас» со своим «Принял»", whileSeen === settledLead && cameBack, `на виду: ${whileSeen === settledLead ? "стояло прежнее" : "сменилось"} · после возврата: ${await focus.getAttribute("data-stage")}`);
    await shot(page, "push-came-back");
    await close();
  });

  // ---- the words about a deadline: the line on top and the card's figures say one number ----------------
  await run("слова о сроке", async () => {
    for (const [due, figures, line] of [
      // ten minutes to an hour: whole minutes, no seconds; the last ten minutes: the seconds run
      ["50m", /^49 мин$/, "Срок через 49 мин"],
      ["8m", /^7 мин \d{2} ?с?$/, "Срок через 7 мин"],
    ] as const) {
      const { page, close } = await open(browser, `case=soon&bare&push=on&due=${due}`);
      const focus = page.getByTestId("home-focus");
      await focus.waitFor({ state: "visible", timeout: 20_000 });
      await settle(page, 1_500);
      const said = (await focus.getByTestId("home-countdown").innerText()).replace(/\s+/g, " ").trim();
      const top = ((await page.getByTestId("home-headline").innerText()) ?? "").replace(/\s+/g, " ").trim();
      record(`срок через ${due}: отсчёт карточки «${said}» и строка состояния «${top}» — одно число, секунды только в последние десять минут`, figures.test(said) && top === line, `${said} · ${top}`);
      await close();
    }
    // past the deadline the figures count whole minutes up, with no seconds
    const late = await open(browser, "case=overdue&bare&push=on");
    await late.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(late.page);
    const lateSaid = (await late.page.getByTestId("home-focus").getByTestId("home-countdown").innerText()).replace(/\s+/g, " ").trim();
    record("после срока — «просрочено на … мин», без секунд", /^(\d+ ч )?\d{1,2} мин$/.test(lateSaid) && !/ с$/.test(lateSaid), lateSaid);
    await late.close();

    // the day closed under the eyes: the line on top says so in green, with the ring's own count; the ring is not a key
    const last = await open(browser, "case=last&push=on");
    await last.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(last.page, 1_200);
    await last.page.getByTestId("sandbox-сдал").click();
    const closedLine = await until(async () => /^Всё сдано · \d+ из \d+$/.test(((await last.page.getByTestId("home-headline").innerText()) ?? "").replace(/\s+/g, " ").trim()), 6_000);
    const ring = last.page.getByTestId("home-day-ring");
    const count = `${await ring.getAttribute("data-done")} из ${await ring.getAttribute("data-total")}`;
    const topLine = ((await last.page.getByTestId("home-headline").innerText()) ?? "").replace(/\s+/g, " ").trim();
    record("день закрыт: строка состояния зелёным «Всё сдано · N из N» — счёт кольца", closedLine && topLine === `Всё сдано · ${count}` && (await last.page.getByTestId("home-verdict").getAttribute("data-tone")) === "ok", `«${topLine}» · кольцо ${count}`);
    record("день закрыт: кольцо не кнопка", await last.page.getByTestId("home-ring-go").isDisabled());
    await last.close();
  });

  // ---- the director's side, played on the screen -------------------------------------------------
  await run("события директора", async () => {
    const { page, close } = await open(browser, "case=mix");
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    const event = (label: string) => page.getByTestId(`sandbox-${label}`).click();
    const stages = () => page.evaluate(() => [...document.querySelectorAll("[data-task]")].map((card) => `${card.getAttribute("data-task")}:${card.getAttribute("data-stage")}`).join(" "));

    await event("принял");
    const done = await until(async () => (await page.getByTestId("home-farewell").count()) > 0, 4_000);
    record("директор принял работу: «Готово» сказано на экране", done && (await page.getByTestId("home-farewell").first().innerText()).includes("Готово"), done ? (await page.getByTestId("home-farewell").first().innerText()).replace(/\s+/g, " ") : "");
    await shot(page, "event-approved");
    record("директор принял: слова сверху говорят новость", (await page.getByTestId("home-news").count()) === 1, await attr(page.getByTestId("home-news"), "data-tone") ?? "");
    /** the news in its place: the words, and whether the place cut any of them */
    const news = () =>
      page.getByTestId("home-news").evaluate((node) => {
        const cut = [node, ...node.querySelectorAll("*")].some((part) => {
          const style = getComputedStyle(part);
          return (style.overflow !== "visible" || style.webkitLineClamp !== "none") && (part.scrollHeight > part.clientHeight + 1 || part.scrollWidth > part.clientWidth + 1);
        });
        return { text: (node.textContent ?? "").replace(/\s+/g, " ").trim(), cut };
      });
    const approvedNews = await news();
    record("директор принял: новость сказана целиком, не обрезана", !approvedNews.cut && approvedNews.text.length > 0, approvedNews.text);

    const waitingBefore = Number(await tile(page, "mine"));
    await event("+ задача");
    const came = await until(async () => Number(await tile(page, "mine")) === waitingBefore + 1);
    record("новая задача от директора: встала на экран, «Ждут вас» +1", came, `было ${waitingBefore}, стало ${await tile(page, "mine")}`);
    await settle(page, 700);
    await shot(page, "event-new");

    let before = await stages();
    await event("вернул");
    record("директор вернул на доработку: карточка сменила стадию", await until(async () => (await stages()) !== before && (await stages()).split(":rework").length > before.split(":rework").length));
    await settle(page, 700);
    await shot(page, "event-rework");

    const dueBefore = await page.evaluate(() => [...document.querySelectorAll('[data-testid="home-order"], [data-testid="home-focus"]')].map((card) => (card as HTMLElement).innerText).join("|"));
    await event("срок +3 ч");
    const movedNews = await until(async () => /Срок/.test((await news()).text), 3_000);
    record("директор перенёс срок: новость «Срок перенесён» целиком, название задачи — тихой строкой под ней", movedNews && !(await news()).cut && /перенес|перенёс/.test((await news()).text), (await news()).text);
    record(
      "директор перенёс срок: время на карточке другое",
      await until(async () => (await page.evaluate(() => [...document.querySelectorAll('[data-testid="home-order"], [data-testid="home-focus"]')].map((card) => (card as HTMLElement).innerText).join("|"))) !== dueBefore),
    );

    before = await stages();
    await page.waitForTimeout(5_600);
    await event("отозвал");
    const revoked = await until(async () => (await page.getByTestId("home-farewell").count()) > 0 && (await stages()) !== before, 4_000);
    record("директор отозвал: карточка ушла, сказано «Отозвано»", revoked && (await page.getByTestId("home-farewell").first().innerText()).includes("Отозван"), revoked ? (await page.getByTestId("home-farewell").first().innerText()).replace(/\s+/g, " ") : "");
    await shot(page, "event-revoked");

    await event("+ эфир");
    record("новое объявление: карточка «Эфира» встала первой", await until(async () => (await page.getByTestId("home-ether").count()) === 1, 5_000));
    await settle(page, 600);
    await shot(page, "event-ether");
    await close();
  });

  // ---- what the hand opened stays open (the homes' memory, `kit/memory`) ---------------------------
  await run("память экрана", async () => {
    const hand = (page: Page, label: string) => page.getByTestId(`sandbox-${label}`).evaluate((node) => (node as HTMLElement).click());
    const workCards = (page: Page) => page.locator("[data-testid='home-my-work'] [data-testid='home-order'][data-stage='working'], [data-testid='home-my-work'] [data-testid='home-order'][data-stage='soon']").count();

    // a live update folds nothing the person opened: a new order comes while «В работе» is open by hand
    const { page, close } = await open(browser, "case=mix");
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    await page.getByTestId("home-fold-work").click();
    await until(async () => Boolean((await fold(page, "work"))?.open), 3_000);
    const waiting = Number(await tile(page, "mine"));
    await hand(page, "+ задача");
    await until(async () => Number(await tile(page, "mine")) === waiting + 1);
    await settle(page, 900);
    const kept = await fold(page, "work");
    record("раскрытое рукой не схлопывается от живого обновления: пришла новая задача — «В работе» раскрыта", Boolean(kept?.open) && (await workCards(page)) === kept?.count, JSON.stringify(kept && { open: kept.open, count: kept.count }));
    await close();

    // the rule itself is live: on a calm day the work stands open, and a new order folds it — what waits is on top…
    const calm = await open(browser, "case=work");
    await calm.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(calm.page);
    const openCalm = Boolean((await fold(calm.page, "work"))?.open);
    await hand(calm.page, "+ задача");
    const folded = await until(async () => (await fold(calm.page, "work"))?.open === false, 4_000);
    // the cards leave with their own short exit: the row is folded when the last of them is gone
    const gone = await until(async () => (await workCards(calm.page)) === 0, 3_000);
    record(
      "правило живое: в спокойный день «В работе» раскрыта, пришла новая задача — свернулась в строку с числом",
      openCalm && folded && gone,
      JSON.stringify({ openCalm, folded, cards: await workCards(calm.page), row: await fold(calm.page, "work") }),
    );
    // …and the hand's own tap stands over the rule: opened again, the next order leaves it open
    await calm.page.getByTestId("home-fold-work").click();
    await until(async () => Boolean((await fold(calm.page, "work"))?.open), 3_000);
    const waitingCalm = Number(await tile(calm.page, "mine"));
    await hand(calm.page, "+ задача");
    await until(async () => Number(await tile(calm.page, "mine")) === waitingCalm + 1);
    await settle(calm.page, 900);
    record("выбор руки сильнее правила: раскрыл сам — следующая новая задача строку не сворачивает", Boolean((await fold(calm.page, "work"))?.open));
    await calm.close();

    // «Назад» from an order's screen: the row opened by hand is open in the very first frame, the page
    // is as tall as it was and stands at the same scroll
    await rememberedAfterBack(browser);
  });

  // ---- sound and touch: every answer once, the screen silent by itself (D-204, D-147) ------------
  await run("звук и отдача", async () => {
    const none = (now: Felt) => now.touches.length === 0 && now.sounds.length === 0;
    /** one vibration and exactly this sound — or, with `cue` null, no sound at all */
    const once = (now: Felt, cue: string | null) => now.touches.length === 1 && now.sounds.join(" ") === (cue ?? "");

    for (const which of ["new", "mix"] as const) {
      const { page, close } = await open(browser, `case=${which}&bare`);
      await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
      await settle(page, 1_600);
      const entered = await felt(page);
      record(`отдача · ${which}: экран открылся — ни звука, ни вибрации`, none(entered), sayFelt(entered));
      // a key that does nothing wakes the audio (`SoundGate`): from here on a cue asked for would be heard
      await page.keyboard.press("Shift");
      const rest = await feltDuring(page, async () => {}, 3_000);
      record(`отдача · ${which}: три секунды покоя — тихо`, none(rest), sayFelt(rest));
      if (which === "new") {
        const accepted = await feltDuring(page, () => page.getByTestId("home-focus").getByTestId("task-action-accept").click(), 2_600);
        record("отдача: «Принял» — одна вибрация и один звук «принял»", once(accepted, "accept"), sayFelt(accepted));
      } else {
        const marked = await feltDuring(page, () => page.getByTestId("home-ether-ack").click(), 1_800);
        record("отдача: «Ознакомился» — одна вибрация и один звук отметки", once(marked, "check"), sayFelt(marked));
      }
      await close();
    }

    // «Выполнено»: the key only opens the sheet; the hand-in answers once
    const work = await open(browser, "case=work&bare");
    await work.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(work.page);
    const sheet = await feltDuring(work.page, () => work.page.getByTestId("home-focus").getByTestId("task-action-complete").click(), 900);
    record("отдача: «Выполнено» открывает лист — тик нажатия, без звука", once(sheet, null), sayFelt(sheet));
    const handed = await feltDuring(work.page, () => work.page.locator('button:not([data-testid="task-action-complete"])', { hasText: "Выполнено" }).last().click(), 2_400);
    record("отдача: работа сдана — одна вибрация и один звук «сдал»", once(handed, "handIn"), sayFelt(handed));
    await work.close();

    // the other side: a touch for what lands in the hands, never a sound — the phone does not sound by itself
    const { page, close } = await open(browser, "case=mix");
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    await page.keyboard.press("Shift");
    // the strip's keys are pressed by script: no finger, no tick of their own
    const hand = (label: string) => page.getByTestId(`sandbox-${label}`).evaluate((node) => (node as HTMLElement).click());
    const came = await feltDuring(page, () => hand("+ задача"), 2_600);
    record("отдача: пришла новая задача — одна вибрация, звука нет", once(came, null), sayFelt(came));
    const heap = await feltDuring(page, () => hand("+ 3 задачи"), 2_600);
    record("отдача: три задачи разом — одна вибрация", once(heap, null), sayFelt(heap));
    const row = await feltDuring(
      page,
      async () => {
        for (let n = 0; n < 3; n += 1) {
          await hand("+ задача");
          await page.waitForTimeout(300);
        }
      },
      2_600,
    );
    record("отдача: три задачи одна за другой — одна вибрация, не очередь", once(row, null), sayFelt(row));
    const approved = await feltDuring(page, () => hand("принял"), 2_600);
    record("отдача: директор принял работу — одна вибрация, звука нет", once(approved, null), sayFelt(approved));
    const back = await feltDuring(page, () => hand("вернул"), 2_600);
    record("отдача: директор вернул на доработку — одна вибрация, звука нет", once(back, null), sayFelt(back));
    const moved = await feltDuring(page, () => hand("срок +3 ч"), 2_600);
    record("отдача: директор сдвинул срок — тихо", none(moved), sayFelt(moved));
    const revoked = await feltDuring(page, () => hand("отозвал"), 2_600);
    record("отдача: директор отозвал — тихо", none(revoked), sayFelt(revoked));
    const ether = await feltDuring(page, () => hand("+ эфир"), 2_600);
    record("отдача: пришёл «Эфир» — тихо", none(ether), sayFelt(ether));
    await close();
  });

  // ---- the head holds the same block -------------------------------------------------------------
  await run("руководитель", async () => {
    const { page, close } = await open(browser, "case=mix&bare&role=manager");
    await page.getByTestId("home-my-work").waitFor({ state: "visible", timeout: 20_000 });
    await page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    // the order passed down goes in time: it is under the row «В работе», opened by a tap
    await page.getByTestId("home-fold-work").click();
    const doing = page.getByTestId("card-doing");
    await until(async () => (await doing.count()) >= 1, 3_000);
    // the holder's words of the chain (D-269): «Делегирована» on the card, who does it and where the work is in the keys' place
    const relayCard = page.locator("[data-testid='home-order']").filter({ has: doing });
    record(
      "руководитель: делегированная — «Делегирована», вместо кнопок «Айгуль · в работе» в салатовом",
      (await doing.count()) >= 1 && (await doing.first().innerText()).trim() === "Айгуль · в работе" && (await relayCard.first().getByTestId("order-stage").innerText()).trim() === "Делегирована" && (await relayCard.first().locator("[data-tone='relay']").count()) > 0,
      (await doing.count()) > 0 ? `${(await relayCard.first().getByTestId("order-stage").innerText()).trim()} · ${(await doing.first().innerText()).trim()}` : "нет",
    );
    record("руководитель: «Делегировать» на своей задаче", (await page.getByTestId("task-action-delegate").count()) >= 1, `кнопок ${await page.getByTestId("task-action-delegate").count()}`);
    record("руководитель: на карточках не больше трёх кнопок", (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
    await doing.first().scrollIntoViewIfNeeded();
    await shot(page, "manager");
    await close();
  });

  // ---- the skeleton has the page's boxes (D-122) -------------------------------------------------
  await run("скелет", async () => {
    const box = (page: Page, id: string) => page.evaluate((name) => {
      const rect = document.querySelector(`[data-testid="${name}"]`)?.getBoundingClientRect();
      return rect ? { top: Math.round(rect.top), height: Math.round(rect.height) } : null;
    }, id);
    // the boxes are compared on a phone that gets its pushes; one that does not has the line about it over the work
    const skeleton = await open(browser, "case=new&bare&skeleton&push=on");
    await skeleton.page.getByTestId("home-bones").waitFor({ state: "visible", timeout: 20_000 });
    const routeVerdict = await box(skeleton.page, "home-bones-verdict");
    const routeHero = await box(skeleton.page, "home-bones-hero");
    await shot(skeleton.page, "skeleton");
    await skeleton.close();

    const loading = await open(browser, "case=loading&bare&push=on");
    await loading.page.getByTestId("home-bones-hero").waitFor({ state: "visible", timeout: 20_000 });
    await settle(loading.page, 500);
    const pageHero = await box(loading.page, "home-bones-hero");
    record("скелет маршрута и страница, пока читает дела, — одни и те же коробки", Boolean(routeHero && pageHero && routeHero.top === pageHero.top && routeHero.height === pageHero.height), `маршрут ${JSON.stringify(routeHero)} · страница ${JSON.stringify(pageHero)}`);
    record("пока дела читаются, приветствие уже сказано", ((await loading.page.getByTestId("home-verdict").innerText()) ?? "").trim().length > 0);
    await shot(loading.page, "loading");
    await loading.close();

    // the read of the orders failed and nothing is kept: said so, not «Дел нет»; «Повторить» reads them
    const failed = await open(browser, "case=failed&bare");
    const said = failed.page.locator("[data-testid='home-my-work'][data-state='failed']");
    const told = await until(async () => (await said.count()) === 1, 15_000);
    record("дела не прочитались: экран так и говорит, а не «Дел нет»", told && (await failed.page.getByTestId("home-empty").count()) === 0 && (await failed.page.getByTestId("home-focus").count()) === 0);
    record("дела не прочитались: знак — оборванная связь, не перечёркнутый колокольчик", (await said.locator("[data-icon='signalOff']").count()) === 1 && (await said.locator("[data-icon='bellOff']").count()) === 0);
    await shot(failed.page, "failed");
    await settle(failed.page, 1_200);
    record("дела не прочитались: экран сам не делает вид, что всё прочиталось", (await said.count()) === 1);
    if (told) await said.getByRole("button", { name: "Повторить" }).click();
    record("дела не прочитались: «Повторить» поднимает дела", await until(async () => (await failed.page.getByTestId("home-focus").count()) === 1, 8_000));
    await failed.close();

    const loaded = await open(browser, "case=new&bare&push=on");
    await loaded.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(loaded.page);
    const realVerdict = await box(loaded.page, "home-verdict");
    const realHero = await box(loaded.page, "home-focus");
    record(
      "данные приходят в коробки скелета: слова и главное дело стоят там же",
      Boolean(routeVerdict && routeHero && realVerdict && realHero && Math.abs(realVerdict.top - routeVerdict.top) <= 2 && realVerdict.height === routeVerdict.height && Math.abs(realHero.top - routeHero.top) <= 2),
      `слова ${routeVerdict?.top} (${routeVerdict?.height}) → ${realVerdict?.top} (${realVerdict?.height}), дело ${routeHero?.top} → ${realHero?.top}`,
    );
    // the words keep one room whatever they say: one line here, two lines and «и ещё» on a loud day
    const loud = await open(browser, "case=mix&bare&push=on");
    await loud.page.getByTestId("home-focus").waitFor({ state: "visible", timeout: 20_000 });
    await settle(loud.page);
    const loudVerdict = await box(loud.page, "home-verdict");
    record("место слов сверху одной высоты — и для одной строки, и для двух с «и ещё»", Boolean(realVerdict && loudVerdict && realVerdict.height === loudVerdict.height && (await loud.page.getByTestId("home-rest").count()) === 1), `одна строка ${realVerdict?.height}, две с «и ещё» ${loudVerdict?.height}`);
    await loud.close();
    await loaded.close();
  });

  // ---- no network: the screen keeps the day, a tap is kept -----------------------------------------
  await run("нет связи", async () => {
    const { page, errors, close } = await open(browser, "case=offline&bare");
    const focus = page.getByTestId("home-focus");
    await focus.waitFor({ state: "visible", timeout: 20_000 });
    // the sandbox drops the network a moment after the first read
    await page.waitForTimeout(2_600);
    record("нет связи: день остаётся на экране", (await focus.isVisible()) && (await page.locator("[data-testid='home-my-work'] [data-task]").count()) > 1 && (await fold(page, "work")) !== null);
    const accept = page.getByTestId("task-action-accept").first();
    const taskId = await accept.evaluate((node) => node.closest("[data-task]")?.getAttribute("data-task") ?? "");
    await accept.scrollIntoViewIfNeeded();
    await accept.click();
    const kept = await until(async () => (await attr(page.locator(`[data-task="${taskId}"]`), "data-stage")) !== "waiting", 5_000);
    record("нет связи: «Принял» отмечен на экране сразу, тап не потерян", kept, `стадия ${await attr(page.locator(`[data-task="${taskId}"]`), "data-stage")}`);
    record("нет связи: экран не упал", errors.length === 0, errors[0] ?? "");
    await settle(page, 1_800);
    await shot(page, "offline");
    await close();
  });

  // ---- the calm look: one attribute, one card in colour (`kit/look`) -----------------------------------
  await run("плоский вид", async () => {
    const { page, close } = await open(browser, "case=mix&bare&look=calm");
    const focus = page.getByTestId("home-focus");
    await focus.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    const look = await page.evaluate(() => {
      const root = document.querySelector("[data-testid='home-employee']");
      // no named helper in here: the bundler's name-keeping wrapper does not exist in the page
      const cards = [...(root?.querySelectorAll("[data-tone]") ?? [])].filter((node) => /__card(\s|$)/.test(String(node.className)));
      const lead = cards.filter((card) => card.hasAttribute("data-lead"));
      const plain = cards.filter((card) => !card.hasAttribute("data-lead"));
      // a card of somebody's work that does not lead: flat, no rail on its edge — its state is the coloured chip of its sign
      const railed = plain.find((card) => card.closest("[data-testid='home-order']"));
      const rail = railed ? getComputedStyle(railed, "::before") : null;
      const chip = railed?.querySelector("[data-look='solid'], [data-look='soft']");
      const chipPaint = chip ? getComputedStyle(chip).backgroundColor : "";
      return {
        attr: root?.getAttribute("data-look"),
        leads: lead.length,
        leadInFocus: lead.length === 1 && Boolean(lead[0].closest("[data-testid='home-focus']")),
        leadShadow: lead[0] ? getComputedStyle(lead[0]).boxShadow !== "none" : false,
        plain: plain.length,
        lit: plain.filter((card) => getComputedStyle(card).boxShadow !== "none").length,
        rail: rail ? `${rail.content !== "none" ? rail.width : "нет"}` : "нет карточки",
        chip: chipPaint,
      };
    });
    record("плоский вид: атрибут вида на корне экрана", look.attr === "calm", String(look.attr));
    record("плоский вид: в цвете одна ведущая карточка — «Главное сейчас»", look.leads === 1 && look.leadInFocus && look.leadShadow, JSON.stringify(look));
    record("плоский вид: остальные карточки — плоские, рельса нет, стадию несёт цветная фишка значка", look.plain >= 3 && look.lit === 0 && look.rail === "нет" && look.chip !== "" && look.chip !== "rgba(0, 0, 0, 0)", JSON.stringify(look));
    record("плоский вид: на карточках не больше трёх кнопок", (await maxKeys(page)) <= 3, `кнопок ${await maxKeys(page)}`);
    await shot(page, "look-calm");
    await close();
  });

  // ---- the live deadline: the last hour and the turn at the deadline (`kit/time`) -----------------------
  await run("живой срок", async () => {
    const { page, close } = await open(browser, "case=soon&bare&due=50m");
    const focus = page.getByTestId("home-focus");
    await focus.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    record("вид по умолчанию — «как сейчас»", (await page.getByTestId("home-employee").getAttribute("data-look")) === "glow", String(await page.getByTestId("home-employee").getAttribute("data-look")));
    const bar = focus.getByTestId("home-timebar");
    const live = await bar.evaluate((track) => {
      const card = track.closest("[data-testid='home-focus']");
      // what each of the three animates: the bar itself, the red layer over its fill, the red copy of the figures
      const [pulse, heat, figures] = [track, track.querySelector("[data-testid='home-timebar-heat']"), card?.querySelector("[data-testid='home-countdown-heat']") ?? null].map((node) =>
        [...new Set((node?.getAnimations() ?? []).flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes().flatMap((frame) => Object.keys(frame).filter((key) => !["offset", "easing", "composite", "computedOffset"].includes(key)))))].sort().join(","),
      );
      return { hot: track.getAttribute("data-hot"), pulse, heat, figures };
    });
    const calmFigures = ((await focus.getByTestId("home-countdown").innerText()) ?? "").replace(/\s+/g, " ").trim();
    record("последний час до десяти минут: полоса не бьётся, секунд нет, красное приходит прозрачностью второго слоя — на дорожке полосы и на цифре", live.hot === null && live.pulse === "" && live.heat === "opacity" && live.figures === "opacity" && !/\d\s*с(\s|$)/.test(calmFigures), `${JSON.stringify(live)} «${calmFigures}»`);
    await page.clock.fastForward(41 * 60_000);
    await settle(page, 300);
    const ten = await bar.getAttribute("data-hot");
    const tenPulse = await bar.evaluate((track) => [...new Set(track.getAnimations().flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes().flatMap((frame) => Object.keys(frame).filter((key) => !["offset", "easing", "composite", "computedOffset"].includes(key)))))].join(","));
    const tenFigures = ((await focus.getByTestId("home-countdown").innerText()) ?? "").replace(/\s+/g, " ").trim();
    record("последние десять минут: полоса бьётся трансформом, в цифрах пошли секунды", ten === "1" && tenPulse === "transform" && /\d\s*с(\s|$)/.test(tenFigures), `data-hot=${ten} ${tenPulse} «${tenFigures}»`);
    await page.clock.fastForward(8 * 60_000 + 20_000);
    await settle(page, 300);
    record("последний час: пульс учащается в последние десять минут и в последнюю минуту", ten === "1" && (await bar.getAttribute("data-hot")) === "2", `${ten} → ${await bar.getAttribute("data-hot")}`);
    // the deadline itself: the page's own timers bring it, and the card turns over once
    const taskId = (await focus.getAttribute("data-task")) ?? "";
    const dueIso = await page.evaluate((id) => String(window.__homeDay?.tasks.find((row) => row.id === id)?.deadline ?? ""), taskId);
    await page.clock.fastForward(new Date(dueIso).getTime() - (await page.evaluate(() => Date.now())) - 3_000);
    await settle(page, 300);
    const heightBefore = (await focus.boundingBox())?.height ?? 0;
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __turns: string[] }).__turns = seen;
      new MutationObserver(() => {
        const card = document.querySelector("[data-testid='home-focus']");
        const state = `${card?.getAttribute("data-turn") ?? "-"}:${card?.getAttribute("data-stage")}`;
        if (seen[seen.length - 1] !== state) seen.push(state);
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-turn", "data-stage"] });
    });
    await page.waitForTimeout(4_600);
    const turns = await page.evaluate(() => (window as unknown as { __turns: string[] }).__turns);
    const heightAfter = (await focus.boundingBox())?.height ?? 0;
    // the old face falls back while it is still «срок близко», the new one comes down already «просрочено», then rest
    record("срок наступил: карточка перевернулась один раз — старое лицо уходит, новое встаёт уже красным, покой", turns.join(" → ") === "out:soon → in:overdue → -:overdue", turns.join(" → "));
    record("срок наступил: высота карточки та же, отсчёт идёт вверх красным", Math.abs(heightAfter - heightBefore) < 1 && (await focus.getByTestId("home-countdown").getAttribute("data-late")) !== null && (await focus.getByTestId("home-countdown-heat").count()) === 0, `${heightBefore} → ${heightAfter}`);
    await shot(page, "deadline-turned");
    await close();
  });

  // ---- the mascot's mark beside the state, and the day that closes -----------------------------------
  await run("знак и закрытый день", async () => {
    const calling = await open(browser, "case=mix&bare");
    const mark = calling.page.getByTestId("home-mark");
    await settle(calling.page, 1_200);
    record("знак маскота стоит перед строкой состояния и зовёт, пока день зовёт", (await mark.locator(".mini-mark").count()) === 1 && (await mark.getAttribute("data-live")) !== null, `data-tone=${await mark.getAttribute("data-tone")}`);
    await calling.close();

    const closed = await open(browser, "case=review&bare");
    await settle(closed.page, 1_200);
    const ring = closed.page.getByTestId("home-day-ring");
    record("день уже закрыт при открытии: кольцо стоит замкнутым с галочкой, праздник не играет", (await ring.getAttribute("data-full")) !== null && (await closed.page.getByTestId("home-day-tick").count()) === 1 && (await closed.page.getByTestId("home-ring-party").count()) === 0);
    record("день закрыт и спокоен: знак стоит, не зовёт", (await closed.page.getByTestId("home-mark").getAttribute("data-live")) === null);
    await closed.close();

    const last = await open(browser, "case=last&push=on");
    await settle(last.page, 1_500);
    const lastRing = last.page.getByTestId("home-day-ring");
    const openBefore = (await lastRing.getAttribute("data-full")) === null;
    await last.page.evaluate(() => {
      // when the ring's share changes and when its celebration and the mark's come, from the hand-in
      const seen: { what: string; at: number }[] = [];
      (window as unknown as { __close: typeof seen }).__close = seen;
      const from = performance.now();
      // no named helper in here: the bundler's name-keeping wrapper does not exist in the page
      new MutationObserver(() => {
        for (const [what, selector] of [
          ["ring", "[data-testid='home-ring-go'] [data-share='1.00']"],
          ["party", "[data-testid='home-ring-party']"],
          ["cheer", "[data-testid='home-mark-cheer']"],
        ]) {
          if (document.querySelector(selector) && !seen.some((item) => item.what === what)) seen.push({ what, at: Math.round(performance.now() - from) });
        }
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await last.page.getByTestId("sandbox-сдал").click();
    const party = await until(async () => (await last.page.getByTestId("home-ring-party").count()) === 1, 3_000);
    const tick = await until(async () => (await last.page.getByTestId("home-day-tick").count()) === 1 && (await lastRing.getAttribute("data-full")) !== null, 3_000);
    record("последнее сдано: кольцо дня замыкается с праздником и встаёт с галочкой", openBefore && party && tick, `до: открыто=${openBefore}, праздник=${party}, галочка=${tick}`);
    const over = await until(async () => (await last.page.getByTestId("home-ring-party").count()) === 0, 5_000);
    record("праздник закрытия разовый: его слой убран, когда доиграл", over);
    const closing = await last.page.evaluate(() => (window as unknown as { __close: { what: string; at: number }[] }).__close);
    const at = (what: string) => closing.find((item) => item.what === what)?.at ?? -1;
    record("закрытие дня по порядку: кольцо держит прежнюю долю, пока страница встаёт, затем замыкается с праздником, знак строки состояния празднует", at("ring") >= 250 && at("party") >= at("ring") && at("cheer") >= 250, JSON.stringify(closing));
    record("закрытый день: знак доиграл и стоит", await until(async () => (await last.page.getByTestId("home-mark-cheer").count()) === 0, 4_000));
    await shot(last.page, "day-closed");
    await last.close();
  });

  // ---- the chain above the person's work (D-269): handed in → accepted by the head → the director ----
  await run("цепочка: проверка руководителя, затем директора", async () => {
    const { page, close } = await open(browser, "case=checking", { watch: true });
    const id = "5e000000-0000-0000-0000-00000000002a";
    const card = page.locator(`[data-testid='home-my-work'] [data-task='${id}']`);
    await card.waitFor({ state: "visible", timeout: 20_000 });
    await settle(page);
    const label = () => card.getByTestId("order-stage").innerText().then((text) => text.replace(/\s+/g, " ").trim());
    const verdict = () => page.getByTestId("home-verdict").innerText().then((text) => text.replace(/\s+/g, " ").trim());
    const emptySeen = () => page.evaluate(() => (window as unknown as { __emptySeen: { empty: number } }).__emptySeen.empty);
    record("последнее сдано руководителю: «Дел нет» не стояло ни кадра", (await emptySeen()) === 0 && (await page.getByTestId("home-empty").count()) === 0, `кадров с «Дел нет»: ${await emptySeen()}`);
    record("сдано руководителю: карточка «Ждёт проверки руководителя»", (await label()) === "Ждёт проверки руководителя", await label());
    record("сдано руководителю: слова сверху говорят то же", (await verdict()).includes("Ждёт проверки руководителя"), await verdict());
    await card.scrollIntoViewIfNeeded();
    await shot(page, "chain-1-handed-waits-head");

    // the moment the head accepts: the card keeps its place, its words turn; no goodbye, no «Дел нет»
    await page.evaluate((taskId) => {
      const seen = { gone: 0, farewell: 0, empty: 0 };
      (window as unknown as { __chainSeen: typeof seen }).__chainSeen = seen;
      new MutationObserver(() => {
        if (!document.querySelector(`[data-testid='home-my-work'] [data-task='${taskId}']`)) seen.gone += 1;
        if (document.querySelector("[data-testid='home-farewell']")) seen.farewell += 1;
        if (document.querySelector("[data-testid='home-empty']")) seen.empty += 1;
      }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    }, id);
    await page.getByTestId("sandbox-рук. принял").click();
    const turned = await until(async () => (await label()) === "Ждёт проверки директора", 4_000);
    await settle(page, 1_500);
    const moment = await page.evaluate(() => (window as unknown as { __chainSeen: { gone: number; farewell: number; empty: number } }).__chainSeen);
    record("руководитель принял: карточка на месте, «Ждёт проверки директора»", turned, await label());
    record("руководитель принял: тихая строка «Руководитель принял работу»", (await card.getByTestId("order-check").innerText()).includes("Руководитель принял работу"), await card.getByTestId("order-check").innerText());
    record("руководитель принял: карточка не исчезала ни на кадр, прощания и «Дел нет» не было", moment.gone === 0 && moment.farewell === 0 && moment.empty === 0, JSON.stringify(moment));
    record("руководитель принял: слова сверху — «Ждёт проверки директора»", await until(async () => (await verdict()).includes("Ждёт проверки директора"), 8_000), await verdict());
    await card.scrollIntoViewIfNeeded();
    await shot(page, "chain-2-head-accepted-waits-director");

    await page.getByTestId("sandbox-дир. вернул выше").click();
    record("директор вернул руководителю: «Возвращена на доработку», оранжевая", await until(async () => (await label()) === "Возвращена на доработку" && (await card.locator("[data-tone='redo']").count()) > 0, 4_000), await label());
    record("возвращена выше: у сотрудника ни одной кнопки на карточке", (await card.locator("button, [data-testid^='task-action']").count()) === 0);
    await settle(page);
    await card.scrollIntoViewIfNeeded();
    await shot(page, "chain-3-returned-above");

    await page.getByTestId("sandbox-дир. принял выше").click();
    const farewell = await until(async () => (await page.getByTestId("home-farewell").count()) > 0, 4_000);
    record("цепочка закрылась: прощание «Готово»", farewell && (await page.getByTestId("home-farewell").first().innerText()).includes("Готово"), farewell ? (await page.getByTestId("home-farewell").first().innerText()).replace(/\s+/g, " ") : "");
    record("цепочка закрылась: карточка ушла", await until(async () => (await card.count()) === 0, 4_000));
    if (farewell) await page.getByTestId("home-farewell").first().scrollIntoViewIfNeeded();
    await shot(page, "chain-4-chain-closed-farewell");
    await close();

    // opened on the next stage straight away: the words and colours of the chain, nothing to press
    const above = await open(browser, "case=above&bare", { watch: true });
    const aboveCard = above.page.locator("[data-testid='home-my-work'] [data-task='5e000000-0000-0000-0000-00000000002b']");
    await aboveCard.waitFor({ state: "visible", timeout: 20_000 });
    await settle(above.page);
    const aboveSeen = await above.page.evaluate(() => (window as unknown as { __emptySeen: { empty: number } }).__emptySeen.empty);
    record(
      "принято руководителем: «Ждёт проверки директора», серая, «Дел нет» ни кадра",
      (await aboveCard.getByTestId("order-stage").innerText()).trim() === "Ждёт проверки директора" && (await aboveCard.locator("[data-tone='muted']").count()) > 0 && aboveSeen === 0,
      `${(await aboveCard.getByTestId("order-stage").innerText()).trim()}, кадров с «Дел нет»: ${aboveSeen}`,
    );
    record("принято руководителем: на плитке «На проверке» — 1, «Ждут вас» — 0", (await tile(above.page, "review")) === "1" && (await tile(above.page, "mine")) === "0", `проверка ${await tile(above.page, "review")}, ждут ${await tile(above.page, "mine")}`);
    await shot(above.page, "chain-above-waits-director");
    await above.close();

    const back = await open(browser, "case=returned&bare");
    const backCard = back.page.locator("[data-testid='home-my-work'] [data-task='5e000000-0000-0000-0000-00000000002c']");
    await backCard.waitFor({ state: "visible", timeout: 20_000 });
    await settle(back.page);
    record(
      "возвращена выше: «Возвращена на доработку» и «Что делать дальше, скажет руководитель»",
      (await backCard.getByTestId("order-stage").innerText()).trim() === "Возвращена на доработку" && (await backCard.getByTestId("order-check").innerText()).includes("скажет руководитель"),
      (await backCard.innerText()).replace(/\s+/g, " ").slice(0, 160),
    );
    await shot(back.page, "chain-returned-above");
    await back.close();
  });

  // ---- one transaction, two writes: the socket's fold lands the row's last state only (М-3) ----
  await run("свёртка двух записей", async () => {
    const id = "5e000000-0000-0000-0000-000000000002";
    const watchStages = (page: Page) =>
      // (no named functions inside: the script runner would wrap them in a helper the page does not have)
      page.evaluate((taskId) => {
        const seen: string[] = [];
        (window as unknown as { __stagesSeen: string[] }).__stagesSeen = seen;
        const now = document.querySelector(`[data-task='${taskId}']`)?.getAttribute("data-stage");
        if (now) seen.push(now);
        new MutationObserver(() => {
          for (const node of document.querySelectorAll(`[data-task='${taskId}']`)) {
            const stage = node.getAttribute("data-stage");
            if (stage && seen[seen.length - 1] !== stage) seen.push(stage);
          }
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-stage", "data-task"] });
      }, id);
    const stagesSeen = (page: Page) => page.evaluate(() => (window as unknown as { __stagesSeen: string[] }).__stagesSeen);

    const folded = await open(browser, "case=rework");
    await folded.page.locator(`[data-task='${id}']`).first().waitFor({ state: "visible", timeout: 20_000 });
    await settle(folded.page);
    await watchStages(folded.page);
    await folded.page.getByTestId("sandbox-сдал возврат").click();
    const handedIn = await until(async () => (await tile(folded.page, "review")) === "1", 4_000);
    await settle(folded.page, 600);
    const seenFolded = await stagesSeen(folded.page);
    record("две записи подряд (доработка → в работе → на проверке): карточка сразу «На проверке», середины не было", handedIn && !seenFolded.some((stage) => stage === "working" || stage === "soon" || stage === "overdue"), seenFolded.join(" → "));
    await shot(folded.page, "fold-two-writes-one-change");
    await folded.close();

    // the control: the same two writes landed one by one show the half-way state — the check above can see it
    const unfolded = await open(browser, "case=rework");
    await unfolded.page.locator(`[data-task='${id}']`).first().waitFor({ state: "visible", timeout: 20_000 });
    await settle(unfolded.page);
    await watchStages(unfolded.page);
    await unfolded.page.getByTestId("sandbox-сдал возврат без свёртки").click();
    await until(async () => (await tile(unfolded.page, "review")) === "1", 4_000);
    await settle(unfolded.page, 600);
    const seenUnfolded = await stagesSeen(unfolded.page);
    record("контроль: без свёртки середина «в работе» видна — проверка выше её поймала бы", seenUnfolded.some((stage) => stage === "working" || stage === "soon"), seenUnfolded.join(" → "));
    await unfolded.close();
  });

  // ---- the phone's empty copy is not «Дел нет» before the server has answered (М-4) ----
  await run("пустая копия на телефоне", async () => {
    const { page, close } = await open(browser, "case=kept&bare", { watch: true });
    await page.waitForTimeout(700);
    await shot(page, "kept-copy-waits-for-server");
    const waiting = (await page.getByTestId("home-empty").count()) === 0;
    const card = page.locator("[data-testid='home-my-work'] [data-task='5e000000-0000-0000-0000-00000000002a']");
    const came = await card.waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
    const seen = await page.evaluate(() => (window as unknown as { __emptySeen: { empty: number } }).__emptySeen.empty);
    record("пустая копия: пока сервер не ответил, «Дел нет» не стояло ни кадра, потом пришла сданная работа", waiting && came && seen === 0, `карточка ${came ? "пришла" : "не пришла"}, кадров с «Дел нет»: ${seen}`);
    await settle(page);
    await shot(page, "kept-copy-server-answered");
    await close();
  });

  // ---- a card opens into the task's screen and the screen goes back into it (`scripts/lib/card-screen.ts`) ----
  await run("карточка → экран задачи", () => cardOpensTaskScreen(browser, { name: "сотрудник", query: "case=mix", nth: 1 }));

  await browser.close();

  record("ни один запрос не ушёл в базу и ни одна запись — в API", leaked.length === 0, leaked.slice(0, 4).join(" · "));
  record("ошибок на страницах нет", pageErrors.length === 0, pageErrors.slice(0, 3).join(" · "));
  finish(`скриншоты: ${SHOTS}`);
}

void main();
