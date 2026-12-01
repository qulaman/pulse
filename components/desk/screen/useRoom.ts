"use client";

import { useLayoutEffect, useState } from "react";

/**
 * How tall a list of the remote's panel may be: down to where the panel ends at the bottom of the
 * window — the room under the list's top, less what stands after it in the panel («Вид на стене») and
 * the page's own bottom margin — so on a tall monitor the whole panel fits and nothing scrolls but the
 * list, with its own scrollbar. Never under `min`: on a low window the list keeps its rows and the
 * page scrolls instead. Measured from the screen's top (`#desk-main` scrolled or not); every change of
 * the window, the screen or the panel measures again. Null until the first measure — the list is as
 * tall as its rows.
 */
export function useRoom<T extends HTMLElement>(min: number): [(node: T | null) => void, number | null] {
  const [node, setNode] = useState<T | null>(null);
  const [room, setRoom] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!node) return;
    const main = document.getElementById("desk-main");
    const panel = node.closest<HTMLElement>("[data-testid=desk-screen-panel]");
    const page = node.closest<HTMLElement>(".desk-page");
    const measure = () => {
      const at = node.getBoundingClientRect();
      const top = main ? at.top - main.getBoundingClientRect().top + main.scrollTop : at.top + window.scrollY;
      const height = main ? main.clientHeight : window.innerHeight;
      // what follows the list inside the panel: the card's bottom and «Вид на стене» under it
      const after = panel ? Math.max(0, panel.getBoundingClientRect().bottom - at.bottom) : 0;
      const margin = page ? Number.parseFloat(getComputedStyle(page).paddingBottom) || 0 : 0;
      setRoom(Math.max(min, Math.floor(height - top - after - margin)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    if (panel) watch.observe(panel);
    if (main) watch.observe(main);
    return () => watch.disconnect();
  }, [node, min]);

  return [setNode, room];
}
