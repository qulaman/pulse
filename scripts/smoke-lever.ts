/**
 * Pulse, the mark as a lever (D-212): it is pulled, never held. Down — it listens, and the recording
 * goes on with the finger off the mark (a pull up drops it); up — the typed input; right — the
 * secretary comes out from the right, hidden while at rest; left — nothing; a tap — the balls.
 * Nothing is written round the mark: it answers the pull itself. Nor is a hint line anywhere: a mark
 * at rest rehearses its pulls itself (D-246) — the trace of a finger, the same look as a real pull,
 * each way until it has been done twice; a watchful mark does not rehearse.
 *
 * Read-only: every write of the screen is answered in the browser, the microphone is Chrome's fake
 * one and the one recording made is dropped by the pull up — nothing reaches the base or the AI.
 *   pnpm smoke:lever                                 (against http://localhost:3000)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type CDPSession, type Page } from "playwright";

import { DIRECTOR_EMAIL, IPHONE_UA, demoPassword, readOnly, signIn } from "./lib/login";
import { APP_URL, finish, record, recordError } from "./lib/smoke";

const SHOTS = process.env.SHOTS_DIR ?? join(process.cwd(), ".smoke-ui", "lever");
mkdirSync(SHOTS, { recursive: true });

type Point = { x: number; y: number };

/** A finger: down at `from`, dragged to each of `to` in small steps, then lifted unless `hold`. */
async function drag(cdp: CDPSession, page: Page, from: Point, to: Point[], { hold = false, restMs = 0 }: { hold?: boolean; restMs?: number } = {}) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  if (restMs) await page.waitForTimeout(restMs);
  let at = from;
  for (const next of to) {
    for (let step = 1; step <= 6; step++) {
      const point = { x: at.x + ((next.x - at.x) * step) / 6, y: at.y + ((next.y - at.y) * step) / 6 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
      await page.waitForTimeout(16);
    }
    at = next;
  }
  if (!hold) await lift(cdp);
}

const lift = (cdp: CDPSession) => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

/** The counts of lib/pulse/lessons.ts: pulls done and pulls shown, on this phone. */
const USES = ["pulse.lever.down", "pulse.lever.up", "pulse.lever.right"];
const SHOWN = ["pulse.lever.shown.down", "pulse.lever.shown.up", "pulse.lever.shown.right"];
/** While this key is not set the browser is a director who knows every pull: the mark rehearses nothing. */
const FRESH = "smoke.lever.fresh";

async function main() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "ru-RU",
    userAgent: IPHONE_UA,
    permissions: ["microphone"],
  });
  const blocked: string[] = [];
  await readOnly(context, APP_URL, blocked);
  // the pulls below are a real finger's: a rehearsal must not walk into them
  await context.addInitScript(
    ({ uses, fresh }) => {
      try {
        if (window.localStorage.getItem(fresh)) return;
        for (const key of uses) window.localStorage.setItem(key, "9");
      } catch {
        // a page with no storage (about:blank)
      }
    },
    { uses: USES, fresh: FRESH },
  );
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  try {
    await signIn(page, APP_URL, { email: DIRECTOR_EMAIL, password: demoPassword(DIRECTOR_EMAIL) });
    await page.goto(`${APP_URL}/pulse`, { waitUntil: "networkidle" });
    const lever = page.locator('[data-testid="mascot-lever"]');
    await lever.waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    const cdp = await context.newCDPSession(page);
    const face = lever.locator(".mascot").first();
    const slot = page.locator('[data-testid="desk-slot"]');
    const centre = async (): Promise<Point> => {
      const box = await lever.boundingBox();
      if (!box) throw new Error("no mark on the screen");
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const c = await centre();
    await page.screenshot({ path: join(SHOTS, "l0-rest.png") });

    // ---- the secretary: hidden at rest, out on the pull to the right ---------------------------
    const hasSecretary = await page.evaluate(() => document.querySelector('[data-testid="mascot-lever"]')?.getAttribute("aria-label")?.includes("секретарь") ?? false);
    const busyAtRest = (await slot.count()) > 0;
    if (!hasSecretary) console.log("—     в компании нет секретаря: тяга вправо не проверена");
    else if (busyAtRest) console.log("—     у секретаря есть просьба в работе: он на экране, «скрыт в покое» не проверено");
    else record("секретарь в покое скрыт", true);

    if (hasSecretary) {
      await drag(cdp, page, c, [{ x: c.x + 26, y: c.y }], { hold: true });
      await page.waitForTimeout(350);
      record("тянут вправо — секретарь выглядывает", (await slot.count()) === 1);
      record("зрачок смотрит в сторону тяги", (await lever.locator(".bk[data-gaze]").count()) === 1 && (await lever.getAttribute("data-pull")) === "right");
      record("коротко — ещё не взведено", (await lever.getAttribute("data-armed")) !== "1");
      await drag(cdp, page, { x: c.x + 26, y: c.y }, [{ x: c.x + 64, y: c.y }], { hold: true }).catch(() => undefined);
      await lift(cdp);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(SHOTS, "l1-secretary.png") });
      record("отпустили за порогом — карточка секретаря", await page.locator('[data-testid="secretary-card"]').isVisible());
      record("секретарь на экране", (await slot.count()) === 1);
      await page.locator('[data-testid="secretary-close"]').click();
      await page.waitForTimeout(900);
      if (!busyAtRest) record("карточку закрыли — секретарь ушёл", (await slot.count()) === 0);

      // short of the way: he looks out and goes back
      await drag(cdp, page, c, [{ x: c.x + 30, y: c.y }]);
      await page.waitForTimeout(900);
      if (!busyAtRest) record("недотянули — секретарь ушёл обратно", (await slot.count()) === 0 && (await page.locator('[data-testid="secretary-card"]').count()) === 0);
    }

    // ---- up: the typed input -------------------------------------------------------------------
    await drag(cdp, page, c, [{ x: c.x, y: c.y - 64 }], { hold: true });
    await page.waitForTimeout(200);
    const armedUp = (await lever.getAttribute("data-armed")) === "1" && (await lever.locator('.bk[data-glyph="lines"]').count()) === 1;
    await page.screenshot({ path: join(SHOTS, "l3-up-armed.png") });
    await lift(cdp);
    await page.waitForTimeout(700);
    record("вверх за порог — точка стала строками текста", armedUp);
    record("отпустили — поле текста", await page.locator("textarea").first().isVisible());
    await page.screenshot({ path: join(SHOTS, "l4-text.png") });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);

    // ---- left: nothing -------------------------------------------------------------------------
    await drag(cdp, page, c, [{ x: c.x - 70, y: c.y }], { hold: true });
    await page.waitForTimeout(150);
    const leftDead = (await lever.getAttribute("data-armed")) !== "1";
    await lift(cdp);
    await page.waitForTimeout(400);
    record("влево — ничего", leftDead && (await lever.getAttribute("data-recording")) === "0" && (await page.locator("textarea:visible").count()) === 0);

    // ---- down: the voice, the finger off the mark ----------------------------------------------
    await drag(cdp, page, c, [{ x: c.x, y: c.y + 30 }]);
    await page.waitForTimeout(400);
    record("вниз недотянули — записи нет", (await lever.getAttribute("data-recording")) === "0");
    await drag(cdp, page, c, [{ x: c.x, y: c.y + 64 }], { hold: true });
    await page.waitForTimeout(250);
    record("вниз за порог — маскот уже слушает", (await face.getAttribute("data-state")) === "listening" && (await lever.getAttribute("data-recording")) === "0");
    await page.screenshot({ path: join(SHOTS, "l5-down-armed.png") });
    await lift(cdp);
    await page.waitForTimeout(1400);
    record("отпустили — запись идёт без пальца", (await lever.getAttribute("data-recording")) === "1");
    record("под маскотом — как закончить", await page.locator('[data-testid="lever-recording-ways"]').isVisible());
    await page.screenshot({ path: join(SHOTS, "l6-recording.png") });
    // up, far enough: the recording is dropped — nothing leaves the phone
    await drag(cdp, page, c, [{ x: c.x, y: c.y - 84 }], { hold: true });
    await page.waitForTimeout(200);
    const cancelArmed = (await lever.getAttribute("data-armed")) === "1" && (await page.getByText("Отпустите — отменю").count()) === 1;
    await page.screenshot({ path: join(SHOTS, "l7-cancel-armed.png") });
    await lift(cdp);
    await page.waitForTimeout(900);
    record("вверх во время записи — «отмена» взведена", cancelArmed);
    record("отпустили — запись снята", (await lever.getAttribute("data-recording")) === "0");
    record("фраза никуда не ушла", !blocked.some((what) => what.includes("/api/voice") || what.includes("/storage/")), blocked.filter((what) => what.includes("voice") || what.includes("storage")).join(" | "));

    // ---- a tap: the balls ----------------------------------------------------------------------
    await drag(cdp, page, c, []);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, "l8-ring.png") });
    record("тап — шарики вышли", (await page.locator('[data-testid="balls"]').getAttribute("data-show")) === "ring");

    // ---- at rest the mark rehearses its pulls itself (D-246) -----------------------------------
    record("строки-подсказки внизу нет", (await page.locator('[data-testid="lever-hint"]').count()) === 0);
    const visit = async (counts: Record<string, number>) => {
      await page.evaluate(
        ({ fresh, keys, set }) => {
          window.localStorage.setItem(fresh, "1");
          for (const key of keys) window.localStorage.removeItem(key);
          for (const [key, value] of Object.entries(set)) window.localStorage.setItem(key, String(value));
        },
        { fresh: FRESH, keys: [...USES, ...SHOWN], set: counts },
      );
      await page.reload({ waitUntil: "networkidle" });
      await lever.waitFor({ timeout: 20_000 });
    };
    /** The pull the mark starts to rehearse within `ms`, or null. */
    const rehearsed = async (ms: number): Promise<string | null> => {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const way = await lever.getAttribute("data-rehearsal");
        if (way) return way;
        await page.waitForTimeout(50);
      }
      return null;
    };
    const phase = (name: string, ms: number) => page.waitForSelector(`[data-testid="mascot-lever"][data-rehearsal-phase="${name}"]`, { timeout: ms }).then(() => true, () => false);
    const shownCount = (key: string) => page.evaluate((k) => Number(window.localStorage.getItem(k)) || 0, key);

    await visit({});
    const restFace = await face.getAttribute("data-state");
    const first = await rehearsed(7_000);
    if (restFace !== "sleeping" && restFace !== "calm" && restFace !== "happy") {
      console.log(`—     лицо в покое «${restFace}»: репетиция жестов на живом Пульсе не проверена`);
      record("насторожённый маскот жесты не показывает", first === null);
    } else {
      record("в покое маскот сам показывает жест — первым «вниз»", first === "down", String(first));
      record("след пальца на маскоте", (await page.locator('[data-testid="pull-trace"]').count()) === 1);
      const words = page.locator('[data-testid="assistant-line"]');
      record("над маскотом — слова про этот жест", ((await words.first().textContent().catch(() => "")) ?? "").includes("вниз"));
      const armedShow = await phase("armed", 3_000);
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(SHOTS, "l9-rehearsal-down.png") });
      record("за порогом — маскот уже слушает, как под пальцем", armedShow && (await face.getAttribute("data-state")) === "listening");
      record("записи при этом нет", (await lever.getAttribute("data-recording")) === "0");
      await page.waitForSelector('[data-testid="mascot-lever"]:not([data-rehearsal])', { timeout: 4_000 }).catch(() => undefined);
      record("показал — и снова в покое", (await face.getAttribute("data-state")) === restFace && (await page.locator('[data-testid="pull-trace"]').count()) === 0);
      record("показ посчитан", (await shownCount(SHOWN[0]!)) === 1);
      await page.waitForTimeout(1_500);
      record("слова ушли следом", (await words.count()) === 0);

      // the next way comes a long pause later; a finger anywhere takes the mark back at once
      const second = await rehearsed(20_000);
      record("через паузу — следующий жест, «вверх»", second === "up", String(second));
      await phase("armed", 3_000);
      await page.screenshot({ path: join(SHOTS, "l10-rehearsal-up.png") });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 24, y: c.y + 150 }] });
      await page.waitForTimeout(120);
      const cut = (await lever.getAttribute("data-rehearsal")) === null && (await page.locator('[data-testid="pull-trace"]').count()) === 0;
      await lift(cdp);
      record("палец на экране — показ снят сразу", cut);
      await page.waitForTimeout(400);
      record("и слова с ним", (await words.count()) === 0);
      record("прерванный показ не посчитан", (await shownCount(SHOWN[1]!)) === 0);

      // what the director has done twice is not shown any more
      await visit({ [USES[0]!]: 2, [USES[1]!]: 2 });
      const left = await rehearsed(7_000);
      if (hasSecretary) {
        record("освоенные жесты не показывает — остался «вправо»", left === "right", String(left));
        await phase("armed", 3_000);
        await page.waitForTimeout(450);
        await page.screenshot({ path: join(SHOTS, "l11-rehearsal-right.png") });
        if (!busyAtRest) record("на показе «вправо» секретарь выглядывает", (await slot.count()) === 1);
        await page.waitForSelector('[data-testid="mascot-lever"]:not([data-rehearsal])', { timeout: 4_000 }).catch(() => undefined);
        await page.waitForTimeout(700);
        if (!busyAtRest) record("и уходит обратно", (await slot.count()) === 0);
      } else {
        record("освоенные жесты не показывает — без секретаря показывать нечего", left === null, String(left));
      }
      await visit({ [USES[0]!]: 2, [USES[1]!]: 2, [USES[2]!]: 2 });
      record("всё освоено — маскот ничего не показывает", (await rehearsed(6_000)) === null);
    }

    record("без ошибок страницы", errors.length === 0, errors.join(" | "));
  } catch (error) {
    recordError("smoke:lever", error);
  } finally {
    await browser.close();
  }
  finish(`screenshots in ${SHOTS}`);
}

void main();
