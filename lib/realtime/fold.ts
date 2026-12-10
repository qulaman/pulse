/*
 * One transaction may write a row more than once: `transition_task` walks rework → accepted →
 * pending_review in two UPDATEs, and the chain's cascade writes `above_*` on a subtask (D-269). The
 * socket brings every write as its own event, tens of ms apart, and a screen patched by each showed
 * the half-way state for a frame — «Принято · в работе» for 56 ms after «Выполнено», then the card
 * jumped between its places (the live pass, М-3). The fold holds a row's UPDATE for a short moment
 * and hands on only the row's last state: UPDATEs of one row that come within `wait` of each other
 * are one change. An INSERT or a DELETE of the row first hands on what is held of it, so the order of
 * a row's changes stays as the base wrote them.
 *
 * An order and its subtasks move together: `delegate_task` inserts the subtask and takes the order in
 * work in one transaction (D-223), and a screen that took them one by one showed the order «в работе»
 * before it read «Делегирована». A row that names its order (`delegated_from`) — the subtask's INSERT,
 * an UPDATE of one — joins whatever is held of that order, and the order's UPDATE joins what is held of
 * its subtask: such a group is handed on at once, in its order, inside one `batch` — the listeners'
 * patches reach the screen as one change. Other rows are never held up behind it. Pure of the socket
 * and the clock (both handed in), so the rule is tested without them.
 */

/** UPDATEs of one row closer than this are one change: the window a transaction's writes arrive in. */
export const FOLD_MS = 80;

/** A row written again and again is still handed on this long after its first change, at the latest. */
export const FOLD_MAX_MS = 300;

type Change = { eventType?: string; new?: unknown; old?: unknown };

export type Fold<P extends Change> = {
  /** a change came: handed on now, or held for the row's next write */
  push: (payload: P) => void;
  /** whatever is held is dropped (the channel is torn down: nobody listens any more) */
  clear: () => void;
};

type Clock = {
  now: () => number;
  set: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel: (timer: ReturnType<typeof setTimeout>) => void;
};

const SYSTEM: Clock = { now: () => Date.now(), set: (run, ms) => setTimeout(run, ms), cancel: (timer) => clearTimeout(timer) };

/** The id of the row a change is about; null — none to fold by. */
export function rowIdOf(payload: Change): string | null {
  const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as { id?: unknown } | null | undefined;
  return typeof row?.id === "string" ? row.id : null;
}

/** The order a row was passed down from (`delegated_from`, D-223); null — none. */
export function orderIdOf(payload: Change): string | null {
  const row = payload.new as { delegated_from?: unknown } | null | undefined;
  return typeof row?.delegated_from === "string" ? row.delegated_from : null;
}

type Group<P> = { changes: P[]; rows: Set<string>; first: number; timer: ReturnType<typeof setTimeout> | null };

export function createFold<P extends Change>(
  deliver: (payload: P) => void,
  {
    wait = FOLD_MS,
    max = FOLD_MAX_MS,
    clock = SYSTEM,
    batch = (run) => run(),
  }: { wait?: number; max?: number; clock?: Clock; batch?: (run: () => void) => void } = {},
): Fold<P> {
  // what is held, by its group's key — a row's own id, or the order its subtask names
  const groups = new Map<string, Group<P>>();
  // every held row, to the key of its group
  const groupOf = new Map<string, string>();

  const release = (key: string | undefined) => {
    const group = key === undefined ? undefined : groups.get(key);
    if (!group) return;
    groups.delete(key!);
    for (const row of group.rows) groupOf.delete(row);
    if (group.timer !== null) clock.cancel(group.timer);
    batch(() => {
      for (const change of group.changes) deliver(change);
    });
  };

  // the group a row's change goes into: its own, the one keyed by it, its order's, or a new one
  const keyFor = (id: string, order: string | null, insert: boolean): string => {
    const own = groupOf.get(id) ?? (groups.has(id) ? id : undefined);
    if (own !== undefined && !insert) return own;
    if (order) {
      // a row that names its order is held under the order's key, held already or not: the order's
      // own write of the same transaction comes after it and must find it (the head accepts — the
      // subtask is closed, then the order goes up for the check)
      return groupOf.get(order) ?? order;
    }
    return id;
  };

  const hold = (key: string, id: string, payload: P) => {
    const at = clock.now();
    let group = groups.get(key);
    if (!group) {
      group = { changes: [], rows: new Set(), first: at, timer: null };
      groups.set(key, group);
    }
    if (group.timer !== null) clock.cancel(group.timer);
    if (payload.eventType === "UPDATE") {
      // the row's earlier UPDATE gives way to this one: only its last state is handed on
      const earlier = group.changes.findIndex((change) => change.eventType === "UPDATE" && rowIdOf(change) === id);
      if (earlier !== -1) group.changes.splice(earlier, 1);
    }
    group.changes.push(payload);
    group.rows.add(id);
    groupOf.set(id, key);
    // the group's next write is waited for, but never past `max` from its first one
    const ms = Math.max(0, Math.min(wait, group.first + max - at));
    group.timer = clock.set(() => release(key), ms);
  };

  return {
    push: (payload) => {
      const id = rowIdOf(payload);
      if (!id) {
        deliver(payload);
        return;
      }
      const order = orderIdOf(payload);
      if (payload.eventType === "UPDATE" || (payload.eventType === "INSERT" && order)) {
        hold(keyFor(id, order, payload.eventType === "INSERT"), id, payload);
        return;
      }
      // an insert or a delete of the row comes after what is held of it
      release(groupOf.get(id) ?? (groups.has(id) ? id : undefined));
      deliver(payload);
    },
    clear: () => {
      for (const group of groups.values()) if (group.timer !== null) clock.cancel(group.timer);
      groups.clear();
      groupOf.clear();
    },
  };
}
