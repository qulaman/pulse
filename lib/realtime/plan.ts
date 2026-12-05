/*
 * The pure half of lib/realtime: which socket a listener joins, under which name, and what reaches
 * it. Kept apart from the hook so the rules are tested without a browser (plan.test.ts).
 */

export type ChannelEvent = "*" | "INSERT" | "UPDATE" | "DELETE";

export type ChannelSpec = {
  table: string;
  /**
   * PostgREST-style filter narrower than the company, e.g. `assignee_id=eq.<uuid>`. Without one the
   * socket is the session's company (`company_id=eq.<id>`, added here): every change is checked
   * against the subscribers of its own company only, never against every subscriber of the base.
   */
  filter?: string;
  /**
   * Which changes to take (default all). Realtime never delivers DELETE to a filtered channel —
   * the old row carries its primary key alone, there is nothing to filter by — so a list that
   * listens with a filter needs a second, unfiltered channel for DELETE only.
   */
  event?: ChannelEvent;
  /**
   * Column values a new or changed row must carry to reach the listener, checked on the client: a
   * socket takes one filter, and the company's is the one that keeps the database's work small
   * (`{ event_kind: "task_sent" }`, `{ role: "secretary" }`). A delete carries no columns: it passes.
   */
  where?: Readonly<Record<string, string | readonly string[]>>;
  /**
   * Every delete of the table reaches this listener, held here or not (D-255): for data with no rows to
   * tell a held one by — a figure, a count — which a table's delete judge cannot see into. Its handler
   * folds them (a purge is one read): the shared DELETE channel hears the deletes of the whole base.
   */
  everyDelete?: boolean;
};

/** Who listens: the socket's scope and the part of its name that keeps two sessions of one tab apart. */
export type Session = { userId: string; companyId: string };

/** Published tables without a `company_id` column: their sockets stay unfiltered (RLS still cuts them). */
export const NO_COMPANY_COLUMN: ReadonlySet<string> = new Set(["announcement_acks", "event_participants"]);

/**
 * Tables whose rows the app deletes for good. A company socket no longer hears their deletes (see
 * `event`), so a listener of all changes of such a table also joins the table's shared DELETE
 * channel — it hears a delete as it always did. Rows of other tables leave only with a whole task or
 * company (cascades) and are heard through the task's own delete.
 */
export const DELETED_IN_APP: ReadonlySet<string> = new Set([
  "tasks",
  "profiles",
  "departments",
  "events",
  "announcements",
  "ether_events",
  "recurrence_rules",
  "shop_items",
  "task_reactions",
  "tv_events",
  "tv_state",
]);

export type ChannelPlan = {
  /** The registry's key and the channel's name: the session, the table, the filter, the event. */
  topic: string;
  table: string;
  filter: string | undefined;
  event: ChannelEvent;
  /** The shared DELETE channel this listener joins as well; null — none. */
  deletes: string | null;
};

export function topicOf(session: Session, table: string, filter: string | undefined, event: ChannelEvent): string {
  return `rtq:${session.companyId}:${session.userId}:${table}:${filter ?? "all"}:${event}`;
}

/** The socket a spec joins for this session: the company's unless the spec is narrower, a delete or a table without the column. */
export function planChannel(spec: ChannelSpec, session: Session): ChannelPlan {
  const event = spec.event ?? "*";
  const scoped = !spec.filter && event !== "DELETE" && !NO_COMPANY_COLUMN.has(spec.table);
  const filter = spec.filter ?? (scoped ? `company_id=eq.${session.companyId}` : undefined);
  const deletes = scoped && event === "*" && DELETED_IN_APP.has(spec.table) ? topicOf(session, spec.table, undefined, "DELETE") : null;
  return { topic: topicOf(session, spec.table, filter, event), table: spec.table, filter, event, deletes };
}

type Change = { eventType?: string; new?: unknown; old?: unknown };

/** Whether a change reaches a listener with `where`: every named column of the new row holds one of its values; a delete passes. */
export function passesWhere(where: ChannelSpec["where"], payload: Change): boolean {
  if (!where || payload.eventType === "DELETE") return true;
  const row = (payload.new ?? {}) as Record<string, unknown>;
  return Object.entries(where).every(([column, wanted]) => {
    const value = row[column];
    return typeof wanted === "string" ? value === wanted : (wanted as readonly string[]).some((one) => one === value);
  });
}

/** The id of a deleted row (the only column a delete carries); null — not a delete, or no id. */
export function deletedId(payload: Change): string | null {
  if (payload.eventType !== "DELETE") return null;
  const id = (payload.old as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" ? id : null;
}

function rowsHold(rows: readonly unknown[], id: string): boolean | undefined {
  let judged: boolean | undefined;
  for (const row of rows) {
    const rowId = (row as { id?: unknown } | null)?.id;
    if (typeof rowId !== "string") continue;
    if (rowId === id) return true;
    judged = false;
  }
  return judged;
}

/**
 * Whether cached data holds a row of this id: a list of rows, one row, or an object of lists
 * (`{ rows }`, `{ tasks, returns }`). Undefined — the data has no rows to tell by (a count, a summary).
 * One level deep on purpose: a delete may come in bursts of thousands, and the rows' own fields are
 * never searched.
 */
export function holdsId(data: unknown, id: string): boolean | undefined {
  if (Array.isArray(data)) return rowsHold(data, id);
  if (!data || typeof data !== "object") return undefined;
  const record = data as Record<string, unknown>;
  if (typeof record.id === "string") return record.id === id;
  let judged: boolean | undefined;
  for (const value of Object.values(record)) {
    if (!Array.isArray(value)) continue;
    const held = rowsHold(value, id);
    if (held) return true;
    if (held === false) judged = false;
  }
  return judged;
}
