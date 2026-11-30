/**
 * The arrows over a picture instead of a list (D-221, «Структура»): the next thing is the nearest
 * one that way on the screen. ←/→ keep to the line — the next circle, then the next column at the
 * same height; ↑/↓ keep to the column — the next level down or up. Pure: the screen measures.
 */
export type Box = { key: string; left: number; top: number; width: number; height: number };
export type Way = "left" | "right" | "up" | "down";

/** How much a step off the line costs against a step along it: off the line without touching it — dearer. */
const ACROSS_TOUCHING = 1;
const ACROSS_APART = 4;

function overlaps(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/**
 * The key the arrow goes to from `current`; nothing chosen — the first box (→, ↓) or the last (←, ↑).
 * At the edge the arrow stays where it is.
 */
export function stepSpatial(boxes: readonly Box[], current: string | null, way: Way): string | null {
  if (boxes.length === 0) return null;
  const from = current ? boxes.find((box) => box.key === current) : undefined;
  if (!from) return way === "right" || way === "down" ? boxes[0].key : boxes[boxes.length - 1].key;
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  const sideways = way === "left" || way === "right";
  let best: string | null = null;
  let bestScore = Infinity;
  for (const box of boxes) {
    if (box.key === from.key) continue;
    const dx = box.left + box.width / 2 - cx;
    const dy = box.top + box.height / 2 - cy;
    const along = way === "right" ? dx : way === "left" ? -dx : way === "down" ? dy : -dy;
    if (along <= 1) continue;
    const touching = sideways
      ? overlaps(from.top, from.top + from.height, box.top, box.top + box.height)
      : overlaps(from.left, from.left + from.width, box.left, box.left + box.width);
    const across = Math.abs(sideways ? dy : dx) * (touching ? ACROSS_TOUCHING : ACROSS_APART);
    const score = along + across;
    if (score < bestScore) {
      bestScore = score;
      best = box.key;
    }
  }
  return best ?? from.key;
}
