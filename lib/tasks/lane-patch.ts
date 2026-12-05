import { isClosed } from "./lifecycle";
import type { TaskRow, TaskWithPeople } from "./query-core";

/**
 * «Задачи» of the director patched from a socket's payload (D-255), the way the board is: a known row
 * takes the changed columns in place, and the list is read again only when the row brings what the
 * payload has not — the names of a new row, of a new assignee, author or the one it was passed to.
 */

/** The columns whose names the list carries joined (`TASK_SELECT`): a change of one needs the read. */
const NAMED = ["assignee_id", "author_id", "passed_to"] as const satisfies readonly (keyof TaskRow)[];

/** The joined names: never in a payload, never overwritten by one. */
const JOINED = new Set(["assignee", "author", "passed"]);

export type LaneChange =
  /** nothing on the list moves */
  | { kind: "none" }
  /** the row is new to the list (or its names changed): read the list again */
  | { kind: "refetch"; closed: boolean }
  /** the list as it is now; `closed` — the count of closed ones may have moved */
  | { kind: "patch"; rows: TaskWithPeople[]; closed: boolean };

/**
 * What a change of `row` does to the list. `inLane` — whether a row belongs to the list (the
 * director's: no department; anybody else's: their own orders). A row too big for the socket comes
 * without its columns: read again.
 */
export function laneChange(
  list: readonly TaskWithPeople[] | undefined,
  row: Partial<TaskRow> | null | undefined,
  inLane: (row: Partial<TaskRow>) => boolean,
): LaneChange {
  if (!list) return { kind: "none" };
  if (!row?.id || !row.status) return { kind: "refetch", closed: true };
  const index = list.findIndex((task) => task.id === row.id);
  if (index === -1) return inLane(row) ? { kind: "refetch", closed: isClosed(row.status) } : { kind: "none" };
  const current = list[index]!;
  const merged = { ...current, ...row };
  if (!inLane(merged)) {
    // the row left the list (a department took it): it goes, and with it maybe a closed one
    return { kind: "patch", rows: list.filter((task) => task.id !== row.id), closed: isClosed(current.status) };
  }
  if (NAMED.some((key) => key in row && row[key] !== current[key])) return { kind: "refetch", closed: isClosed(current.status) || isClosed(row.status) };
  let changed = false;
  const next: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(row)) {
    if (JOINED.has(key) || value === undefined || value === (current as Record<string, unknown>)[key]) continue;
    next[key] = value;
    changed = true;
  }
  if (!changed) return { kind: "none" };
  const rows = [...list];
  rows[index] = next as TaskWithPeople;
  return { kind: "patch", rows, closed: isClosed(current.status) !== isClosed(row.status) };
}
