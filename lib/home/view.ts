/**
 * Whether a box of the home stands on the free part of the screen (D-268) — between the screen's
 * top and the top of the bar at its foot: where a move may be played to. The copy of a card taken
 * in hand flies into the «В работе» tile only when the tile is there to receive it; a tile scrolled
 * above the screen or lying under the bar gets no flight — the card's own receipt is the answer.
 * By the box's middle: a tile half under the bar is not a place to land. Pure — the caller measures.
 */
export function standsInView(box: { top: number; bottom: number }, view: { top: number; bottom: number }): boolean {
  if (box.bottom <= box.top) return false;
  const middle = (box.top + box.bottom) / 2;
  return middle >= view.top && middle <= view.bottom;
}
