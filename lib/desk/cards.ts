/**
 * The grid of cards of «Задачи» (D-233): where every group's head and every card stands. Pure — the
 * screen counts its columns and draws (`components/desk/tasks/TaskCards.tsx`).
 */

/** The least a card may be, and the gap between two — the same numbers as in app/desk/tasks.css (`.tasks-cards`). */
export const CARD_MIN = 208;
export const CARD_GAP = 12;

/** How many cards stand in a line of `width` px; a narrow screen still has one. */
export function cardColumns(width: number): number {
  if (!Number.isFinite(width)) return 1;
  return Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN + CARD_GAP)));
}

export type PlacedGroup = {
  key: string;
  /** the cards' keys, in order */
  ids: readonly string[];
  /** folded: its head stands, its cards are not drawn */
  collapsed?: boolean;
  /** no head — the cards alone */
  headless?: boolean;
  /** a line of its own whatever its size: a department, whose head is a sentence (D-224) */
  wide?: boolean;
};

/** A cell's place: its line, its `grid-column`, and whether it stands on the grid's first line. */
export type Place = { row: number; column: string; first: boolean };

/**
 * Small groups share a line — «На проверке · 3» and «Отказы · 2» side by side, each head over its
 * own cards — so three tasks never take a screen of height. A group too big for one line, a folded
 * one, a `wide` one and a headless one take lines of their own. Keys: `group:<key>` for a head, the
 * card's own key for a card. Empty groups are skipped.
 */
export function placeCards(groups: readonly PlacedGroup[], cols: number): Map<string, Place> {
  const places = new Map<string, Place>();
  if (cols < 1) return places;
  let row = 1;
  let used = 0;
  // the head's line and the cards' line of the groups that shared them are closed
  const nextBand = () => {
    if (used === 0) return;
    row += 2;
    used = 0;
  };
  for (const group of groups) {
    if (group.ids.length === 0) continue;
    const ids = group.collapsed ? [] : group.ids;
    const head = !group.headless;
    if (group.wide || group.collapsed || !head || ids.length > cols) {
      nextBand();
      if (head) places.set(`group:${group.key}`, { row, column: "1 / -1", first: row === 1 });
      const top = row + (head ? 1 : 0);
      ids.forEach((id, index) => places.set(id, { row: top + Math.floor(index / cols), column: String((index % cols) + 1), first: top === 1 && index < cols }));
      row = top + Math.ceil(ids.length / cols);
      continue;
    }
    if (used + ids.length > cols) nextBand();
    places.set(`group:${group.key}`, { row, column: `${used + 1} / span ${ids.length}`, first: row === 1 });
    ids.forEach((id, index) => places.set(id, { row: row + 1, column: String(used + index + 1), first: false }));
    used += ids.length;
    if (used >= cols) nextBand();
  }
  return places;
}
