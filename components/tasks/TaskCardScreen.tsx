"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { isIosWeb } from "@/lib/haptics";
import { findCachedTask } from "@/lib/tasks/thread-queries";
import { foldCard, landCard, takeCard, type CardSide } from "@/lib/ui/cardScreen";

/**
 * A card of a task opens into the task's screen and folds back (`lib/ui/cardScreen.ts`): this file
 * says what a «card of a task» and «the task's screen» are on the page.
 *
 *  - `TaskCardsOpen` stands on a screen whose cards should grow (the home dashboards): any link to
 *    `/tasks/<id>` there is a way in, whatever draws it — a card, a row, a day of the week strip.
 *    The cards themselves know nothing of it and stay plain links.
 *  - `useTaskLanding` stands on the task's own page: it says «the screen is here» in the commit
 *    that first paints it, and gives the page what to call when «Назад» is pressed.
 */

const TASK_PATH = /^\/tasks\/([^/?#]+)$/;

/** The task a link leads to, when it is a plain way to the task's screen in this tab. */
function taskIdOf(link: HTMLAnchorElement): string | null {
  if (link.target && link.target !== "_self") return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.search !== "") return null;
  return TASK_PATH.exec(url.pathname)?.[1] ?? null;
}

/** The tasks the links inside `node` lead to. */
function tasksIn(node: Element): Set<string> {
  const ids = new Set<string>();
  for (const link of node.querySelectorAll<HTMLAnchorElement>("a[href^='/tasks/']")) {
    const id = taskIdOf(link);
    if (id) ids.add(id);
  }
  return ids;
}

/** Something drawn as a surface of its own: rounded, with a ground or a shadow. */
function isSurface(node: HTMLElement): boolean {
  if (node.hasAttribute("data-open-card")) return true;
  const style = getComputedStyle(node);
  if ((parseFloat(style.borderTopLeftRadius) || 0) < 12) return false;
  const ground = style.backgroundColor;
  return style.backgroundImage !== "none" || style.boxShadow !== "none" || (ground !== "transparent" && ground !== "rgba(0, 0, 0, 0)");
}

/**
 * The surface a link to a task belongs to: the largest one around it that is about this task alone.
 * A card of one order is that card; a row among the rows of other tasks, or a day of the week
 * strip, is only itself. `data-open-card` on an element names it outright.
 */
function cardOf(link: HTMLAnchorElement): HTMLElement {
  const named = link.closest<HTMLElement>("[data-open-card]");
  if (named) return named;
  let best: HTMLElement = link;
  let node = link.parentElement;
  for (let up = 0; node && up < 10; up += 1, node = node.parentElement) {
    if (node === document.body || node.tagName === "MAIN" || node.getAttribute("role") === "dialog") break;
    if (tasksIn(node).size > 1) break;
    if (isSurface(node)) best = node;
  }
  return best;
}

/** Where the task's title is written on a card: the element whose own words are exactly the title. */
function titleIn(card: HTMLElement, text: string | null): HTMLElement | null {
  const named = card.querySelector<HTMLElement>("[data-open-title]");
  if (named) return named;
  if (text) {
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue?.trim() === text && node.parentElement) return node.parentElement;
    }
  }
  return card.querySelector<HTMLElement>("[role='heading']");
}

const sideOf = (link: HTMLAnchorElement, text: string | null): CardSide => {
  const card = cardOf(link);
  return { card, title: titleIn(card, text) };
};

/** The tab bar floats over every screen of the phone and stays as it is through the move. */
const tabBar = () => document.querySelector("nav[aria-label='Основная навигация']");

/**
 * The screen a card stands on, with its head — a home under a card that grows, the task's screen
 * under one that folds: what stays on show for the first part of the move and clears. A card in a
 * sheet has none — the sheet floats over the layer of the move and leaves by itself.
 */
const groundOf = (card: HTMLElement): HTMLElement | null => card.closest<HTMLElement>("main")?.parentElement ?? null;

/** The status card of the task's screen and the title on it — the page's own, never a copy in the layer of a move. */
function screenSide(): CardSide | null {
  const card = document.querySelector<HTMLElement>("main .status-screen:not([data-card-screen] *)");
  return card ? { card, title: card.querySelector<HTMLElement>("h1") } : null;
}

/**
 * The cards of this screen open into the task's screen (D-268). One listener on the document, on
 * the way down: it only copies the card the tap landed on — the link navigates by itself, at once
 * (principle 1a). Draws nothing. `cacheOf` — a sandbox's own cache in the place of the app's: the
 * title that flies is read from the tasks the screen already holds.
 */
export function TaskCardsOpen({ cacheOf }: { cacheOf?: () => QueryClient | null }) {
  const own = useQueryClient();
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      const id = link ? taskIdOf(link) : null;
      if (!link || !id) return;
      // a key that sits on a link is the key's own tap, not a way to the screen
      const key = (event.target as Element).closest("button, [role='button']");
      if (key && link.contains(key)) return;
      const title = findCachedTask(cacheOf?.() ?? own, id)?.title ?? null;
      const side = sideOf(link, title);
      takeCard(id, side, tabBar(), groundOf(side.card));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [own, cacheOf]);
  return null;
}

/** The cards of `taskId` on the page now — where its screen may fold back into. */
function cardsOf(taskId: string): CardSide[] {
  const sides: CardSide[] = [];
  const seen = new Set<HTMLElement>();
  let title: string | null = null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href^='/tasks/']")) {
    if (taskIdOf(link) !== taskId || link.closest("[data-card-screen]")) continue;
    const side = sideOf(link, title);
    if (seen.has(side.card)) continue;
    seen.add(side.card);
    title ??= side.title?.textContent?.trim() ?? null;
    sides.push(side);
  }
  return sides;
}

/**
 * The task's own screen as the place a card grows into and folds back from. `shown` — the screen
 * itself is drawn (not its skeleton, not «не найдена») in the page's first commit: only then does a
 * card grow into it. Returns `leaving` — to call when the screen's own «Назад» is pressed, before
 * the history is asked to go back.
 *
 * The system's «назад» (the key, the gesture) is heard here too. One the browser animates itself is
 * left alone: an iPhone slides the page under the finger from the edge, and a second move on top of
 * that would be two.
 */
export function useTaskLanding(taskId: string, shown: boolean): () => void {
  const title = useRef<string | null>(null);
  const shownAtFirst = useRef(shown);
  useLayoutEffect(() => {
    const side = shownAtFirst.current ? screenSide() : null;
    title.current = side?.title?.textContent?.trim() ?? null;
    landCard(taskId, side);
  }, [taskId]);

  const fold = useCallback(
    (how: "press" | "history") => {
      const side = screenSide();
      if (!side) return;
      const text = side.title?.textContent?.trim() ?? title.current;
      foldCard(
        taskId,
        side,
        how,
        () => cardsOf(taskId).map((found) => (found.title ? found : { card: found.card, title: titleIn(found.card, text) })),
        tabBar(),
        groundOf(side.card),
      );
    },
    [taskId],
  );

  useEffect(() => {
    // the browser's own picture of the way back, or an iPhone's swipe from the edge: nothing of ours
    const onBack = (animatedByBrowser: boolean) => {
      if (animatedByBrowser || isIosWeb()) return;
      fold("history");
    };
    // Next takes a step through the history on `navigate`, where the browser has it, before `popstate`
    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    const onNavigate = (event: Event) => {
      const step = event as Event & { navigationType?: string; hasUAVisualTransition?: boolean };
      if (step.navigationType === "traverse") onBack(step.hasUAVisualTransition === true);
    };
    const onPop = (event: PopStateEvent) => onBack((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true);
    navigation?.addEventListener("navigate", onNavigate, true);
    window.addEventListener("popstate", onPop, true);
    return () => {
      navigation?.removeEventListener("navigate", onNavigate, true);
      window.removeEventListener("popstate", onPop, true);
    };
  }, [fold]);

  return useCallback(() => fold("press"), [fold]);
}
