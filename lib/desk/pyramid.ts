/**
 * The geometry of «Структура» as a pyramid (D-221): who answers to whom, top down. A node's children
 * stand in rows of equal columns under it; the row is joined by a bar, the node above drops a line
 * to it, and a trunk goes on down through a gap between columns to the next row. A box too narrow
 * for two columns stacks its children one under another on a line at the left instead. Pure: the
 * screen measures the width and draws what this returns.
 */
export type PyramidRow = {
  /** Indices of the items in this row. */
  items: number[];
  /** Each item's column middle, px from the box's left edge. */
  centers: number[];
  /** The bar over the row: from its leftmost line to its rightmost. */
  bar: { left: number; width: number };
  /** The trunk goes on from this row's bar down to the next row's. */
  trunk: boolean;
};

export type PyramidLayout =
  | { mode: "stack" }
  | { mode: "rows"; columns: number; colWidth: number; trunkX: number; rows: PyramidRow[] };

/**
 * Lays `count` items in rows under a node `width` px wide: as many equal columns of at least
 * `minCol` as fit, a last short row in the middle. The line from above comes in at the middle; the
 * trunk runs through the gap left of the middle column (the middle itself when the columns are even).
 */
export function pyramidLayout(width: number, count: number, { minCol, gap }: { minCol: number; gap: number }): PyramidLayout {
  if (count === 0) return { mode: "rows", columns: 0, colWidth: 0, trunkX: 0, rows: [] };
  const fit = width > 0 ? Math.max(1, Math.floor((width + gap) / (minCol + gap))) : 1;
  const columns = Math.min(fit, count);
  if (columns === 1 && count > 1) return { mode: "stack" };
  // whole pixels: a fraction over the box would scroll the page sideways
  const colWidth = Math.max(0, Math.floor((width - (columns - 1) * gap) / columns));
  const used = columns * colWidth + (columns - 1) * gap;
  const pad = (width - used) / 2;
  const trunkX = pad + Math.floor(columns / 2) * (colWidth + gap) - (columns > 1 ? gap / 2 : -colWidth / 2);
  const rows: PyramidRow[] = [];
  for (let at = 0; at < count; at += columns) {
    const items = Array.from({ length: Math.min(columns, count - at) }, (_, i) => at + i);
    const span = items.length * colWidth + (items.length - 1) * gap;
    const start = (width - span) / 2;
    const centers = items.map((_, i) => start + i * (colWidth + gap) + colWidth / 2);
    const last = at + columns >= count;
    const first = at === 0;
    const points = [...centers, first ? width / 2 : trunkX, ...(last ? [] : [trunkX])];
    const left = Math.min(...points);
    rows.push({ items, centers, bar: { left, width: Math.max(...points) - left }, trunk: !last });
  }
  return { mode: "rows", columns, colWidth, trunkX, rows };
}
