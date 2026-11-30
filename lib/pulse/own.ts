import type { Me, TaskRow } from "@/lib/tasks/query-core";
import { awaitsDirector, NO_REACH, ownsNoise, type LaneTask, type Reach } from "@/lib/tasks/department";

/**
 * The one place the board is split by whose it is (D-224). The director's board holds the whole
 * company — the people on Пульс show everybody's work, a department's included, and a task passed
 * down finds its subtask there — but whatever counts, alarms, colours the screen or speaks with the
 * mascot's voice reads only `own`: the tasks the reader hears about (`ownsNoise`). A department's
 * work is seen when the director comes for it — folded by department on «Задачи».
 */

export function ownBoard<T extends LaneTask>(rows: readonly T[], me: Pick<Me, "userId" | "role">, reach: Reach = NO_REACH): T[] {
  return rows.filter((task) => ownsNoise(task, me, reach));
}

type Structure = { departments: Parameters<typeof awaitsDirector>[1]; people?: Parameters<typeof awaitsDirector>[2] };

/**
 * What the director hears (D-224): his own lane and the one kind of a department's task that waits
 * for him — handed in or refused where nobody heads the branch all the way up (`awaitsDirector`). In
 * the board's own order, so a structure that arrives later and changes nothing keeps the very same
 * list (`sameRows`). Without the structure — not read yet, or a company with no departments — it is
 * `ownBoard`. Anybody but the director: `ownBoard` as it is.
 */
export function hearsOf<T extends LaneTask & Pick<TaskRow, "status">>(
  rows: readonly T[],
  me: Pick<Me, "userId" | "role">,
  reach: Reach = NO_REACH,
  structure?: Structure,
): T[] {
  if (me.role !== "director" || !structure || structure.departments.length === 0) return ownBoard(rows, me, reach);
  return rows.filter((task) => ownsNoise(task, me, reach) || awaitsDirector(task, structure.departments, structure.people ?? []));
}

/**
 * The same rows, one by one: a change on a department's task gives the board a new array, and the
 * director's own part of it must stay the very same list — the verdict, the speech and the deck
 * downstream read «nothing changed» without being asked again.
 */
export function sameRows<T>(before: readonly T[] | undefined, after: readonly T[]): boolean {
  if (!before || before.length !== after.length) return false;
  for (let i = 0; i < after.length; i += 1) if (before[i] !== after[i]) return false;
  return true;
}
