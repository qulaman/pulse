/**
 * A card of the home opens into the task's screen and the screen goes back into it
 * (`lib/ui/cardScreen.ts`), checked where no sign-in is needed: `/dev/home-task` is a home sandbox
 * whose cards lead to the real task page on the sandbox's own cache. Shared by the smokes of both
 * homes — the employee's and the head's.
 *
 * What it holds: a tap on a card opens that task's screen, its keys take a tap while the card is
 * still growing, the layer of the move is gone when it is over, «Назад» brings the home back at the
 * scroll it was left at, nothing is said to the console, and nothing leaves for the database.
 */
import type { Browser } from "playwright";

import { IPHONE_UA } from "./login";
import { APP_URL, record } from "./smoke";

const SANDBOX = "/dev/home-task";

async function until(check: () => Promise<boolean>, ms = 6_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return true;
    await new Promise((done) => setTimeout(done, 60));
  }
  return false;
}

/**
 * `name` — how the checks are called («сотрудник», «руководитель»); `query` — the day of the sandbox;
 * `nth` — which link to a task is tapped: one far enough down for the home to be scrolled.
 */
export async function cardOpensTaskScreen(browser: Browser, { name, query, nth }: { name: string; query: string; nth: number }): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: "ru-RU", colorScheme: "dark" });
  const page = await context.newPage();
  const errors: string[] = [];
  const leaks: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  page.on("console", (message) => {
    // the root layout's own reads answer 401 without a session: the browser says so, the page does not
    if (message.type() === "error" && !/401|Failed to load resource/.test(message.text())) errors.push(message.text().slice(0, 200));
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/rest/v1/") || url.pathname.startsWith("/storage/v1/") || (url.pathname.startsWith("/api/") && request.method() !== "GET")) leaks.push(`${request.method()} ${url.pathname}`);
  });
  try {
    await page.goto(`${APP_URL}${SANDBOX}?${query}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.locator(".app-shell").first().waitFor({ state: "visible", timeout: 60_000 });
    const link = page.locator("a[href^='/tasks/']").nth(nth);
    await link.waitFor({ state: "visible", timeout: 20_000 });
    // the home's entrance is over: the card is tapped where it stands
    await page.waitForTimeout(1_500);
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const taskId = ((await link.getAttribute("href")) ?? "").split("/").pop() ?? "";
    const layer = page.locator("[data-card-screen]");
    const status = page.locator("main [data-testid='task-screen']");

    // one trip there and back; the dev server recompiling under a neighbour's save remounts the page
    // and loses the scroll, so a trip that came back elsewhere is taken once more and said so
    const trip = async () => {
      const before = await page.evaluate(() => Math.round(window.scrollY));
      await link.tap();
      const opened = await until(async () => new URL(page.url()).pathname === `${SANDBOX}/${taskId}` && (await status.count()) === 1, 20_000);
      const title = opened ? ((await status.locator("h1").first().textContent()) ?? "").trim() : "";
      // a key of the screen under the finger at once: the layer of the move takes no taps
      const key = status.locator("button").first();
      const hit = opened
        ? await key.evaluate((node) => {
            const box = node.getBoundingClientRect();
            const under = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return Boolean(under && node.contains(under));
          })
        : false;
      const cleared = await until(async () => (await layer.count()) === 0, 3_000);
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Назад" }).first().tap();
      const home = await until(async () => new URL(page.url()).pathname === SANDBOX && (await link.isVisible()), 10_000);
      // come back to by the history, the home stands ready (`useStand`): no entrance plays a second time
      const stood = await page.evaluate(() => {
        const root = document.querySelector("main");
        const rising = [...document.querySelectorAll("main *")].some((node) => node.getAnimations().some((animation) => animation instanceof CSSAnimation && animation.animationName === "rise" && animation.playState === "running"));
        return Boolean(root?.hasAttribute("data-stand")) && !rising;
      });
      await until(async () => (await layer.count()) === 0, 3_000);
      await page.waitForTimeout(600);
      const after = await page.evaluate(() => Math.round(window.scrollY));
      const left = await layer.count();
      // …and the mark of that return is gone by itself: what comes later plays as it always does
      const released = await until(async () => page.evaluate(() => !document.querySelector("main")?.hasAttribute("data-stand")), 4_000);
      return { before, after, opened, title, hit, cleared, home, left, stood, released };
    };
    let went = await trip();
    let again = false;
    if (went.home && Math.abs(went.after - went.before) > 2) {
      again = true;
      await page.evaluate((y) => window.scrollTo(0, y), went.before);
      await page.waitForTimeout(400);
      went = await trip();
    }

    record(`карточка → экран задачи (${name}): тап по карточке открывает экран этой задачи`, went.opened && went.title.length > 0, went.title ? `«${went.title.slice(0, 40)}»` : new URL(page.url()).pathname);
    record(`карточка → экран задачи (${name}): кнопка экрана под пальцем сразу, слой перехода тапов не берёт`, went.hit);
    record(`карточка → экран задачи (${name}): слой перехода убран, когда движение кончилось`, went.cleared && went.left === 0, `осталось слоёв: ${went.left}`);
    record(`карточка → экран задачи (${name}): «Назад» возвращает главный экран на то же место`, went.home && Math.abs(went.after - went.before) <= 2, `прокрутка ${went.before} → ${went.after}${again ? " (со второй попытки)" : ""}`);
    record(`карточка → экран задачи (${name}): по «Назад» главный экран стоит готовым — входной каскад второй раз не играет, метка возврата снята`, went.stood && went.released, `стоит: ${went.stood}, снята: ${went.released}`);
    record(`карточка → экран задачи (${name}): страница не жалуется в консоль`, errors.length === 0, errors.slice(0, 2).join(" · "));
    record(`карточка → экран задачи (${name}): ни один запрос не ушёл в базу`, leaks.length === 0, leaks.slice(0, 3).join(" · "));
  } finally {
    await context.close();
  }
}
