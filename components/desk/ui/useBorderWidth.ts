"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * How wide an element stands on the screen — its border box (`getBoundingClientRect`), measured
 * before the paint and again whenever it resizes; 0 until measured. `round` — in whole pixels.
 */
export function useBorderWidth(ref: RefObject<HTMLElement | null>, { round = false }: { round?: boolean } = {}): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const box = node.getBoundingClientRect().width;
      setWidth(round ? Math.round(box) : box);
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, round]);
  return width;
}
