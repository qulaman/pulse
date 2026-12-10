"use client";

import { useEffect, useRef } from "react";
import {
  notifyManager,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query";
import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
} from "@supabase/supabase-js";

import { useSessionMe } from "@/lib/people/me";
import { createBrowserSupabase } from "@/lib/supabase/client";

import { createFold } from "./fold";
import { deletedId, passesWhere, planChannel, type ChannelEvent, type ChannelSpec, type Session } from "./plan";

export { lastSeqOf, mergeBySeq } from "./mergeBySeq";
export type { ChannelSpec } from "./plan";

/**
 * The single way to subscribe to Realtime (docs/FRONTEND.md "State management").
 * Two jobs beyond useQuery:
 *   - postgres_changes events feed the Query cache through `onEvent`;
 *   - the WebSocket of a backgrounded PWA dies silently, so `visibilitychange`
 *     and `online` tear the channel down, resubscribe and take a fresh snapshot
 *     (a return within QUICK_RETURN_MS to a still-joined socket keeps it as is).
 * Whatever the socket missed during the gap is caught by that snapshot — for
 * seq-carrying tables the snapshot is a cursor read — see ./mergeBySeq.
 *
 * Every socket belongs to the session: its name carries the company and the person, and a socket
 * without a narrower filter takes the session's company only (./plan.ts) — a change of one company is
 * never checked against the subscribers of another (D-255). A socket opens once the session is known.
 */

/** Delay of the post-subscribe snapshot; the WAL listener attaches within this window. */
const SETTLE_MS = 2500;

/**
 * A channel outlives its last listener by this much (D-126): going from a list to a task and
 * back used to leave and rejoin every socket, each rejoin paying a settle snapshot.
 */
const LINGER_MS = 30_000;

/**
 * Back from the background sooner than this, with the socket still joined, nothing was missed:
 * no teardown, no snapshot (D-126). A longer stay may have killed the socket silently.
 */
const QUICK_RETURN_MS = 15_000;

/**
 * A resubscribe reads once, after the settle. Should the socket not come back in this long (the
 * server down, a captive Wi-Fi), the read goes anyway: the screen is fresh, live or not.
 */
const RESYNC_FALLBACK_MS = 6_000;

/**
 * Back from the background after this long, the screen reads at once as well (D-255): the settle
 * read alone left a phone unlocked after five minutes on the old picture for 3–4 s. The settle read
 * still follows the new join — it closes the gap the WAL listener leaves.
 */
const LONG_AWAY_MS = 30_000;

/** Deletes come in bursts (a purge, a cascade): their invalidations fold into one read per key. */
const DELETE_FOLD_MS = 150;

export type RealtimeEvent<TRow extends Record<string, unknown>> =
  RealtimePostgresChangesPayload<TRow>;

type Listener<TRow extends Record<string, unknown>> = {
  onEvent: (payload: RealtimeEvent<TRow>) => void;
  onResync: () => void;
  client: QueryClient;
  /** Hears the deletes the table's judge drops too (`ChannelSpec.everyDelete`). */
  everyDelete?: boolean;
};

type Entry = {
  listeners: Set<Listener<Record<string, unknown>>>;
  teardown: () => void;
  /** Pending teardown after the last listener left (LINGER_MS). */
  lingerTimer: ReturnType<typeof setTimeout> | null;
  /** Something arrived while nobody listened: the next listener must take a snapshot. */
  missed: boolean;
};

/**
 * Whether a deleted row matters to this tab, by table — registered by the domain that knows its
 * caches (lib/tasks/query-core.ts for `tasks`). A delete nobody holds reaches no listener: every
 * delete of every company comes to an unfiltered DELETE channel (Realtime cannot filter a delete), and
 * a badge or a list that re-read on each was a read per delete per phone (D-255).
 */
const deleteJudges = new Map<string, (client: QueryClient, id: string) => boolean>();

export function registerDeleteJudge(table: string, judge: (client: QueryClient, id: string) => boolean): void {
  deleteJudges.set(table, judge);
}

/**
 * Tables whose rows one transaction may write twice (`tasks`: a status walked through two steps, the
 * chain's `above_*`, D-269): on their sockets the UPDATEs of one row that come together are folded into
 * the last one (./fold.ts) — no screen ever paints the half-way state. Registered by the domain.
 */
const foldedTables = new Set<string>();

export function registerUpdateFold(table: string): void {
  foldedTables.add(table);
}

/**
 * One Supabase channel per session + table + filter + event, shared by every mounted hook that asks
 * for it, whatever its query: the board and the tab bar badge on the same rows, a feed and
 * its paired table — one socket join, one settle snapshot and one resubscribe on foreground
 * each (D-126; the topic used to carry the query key, so each query paid its own). The first
 * mount creates the channel, later mounts attach a listener, and the channel lingers a while
 * after the last one leaves (supabase-js refuses new callbacks on a channel that has already
 * subscribed, so sharing has to happen here, not per hook).
 */
const registry = new Map<string, Entry>();

/**
 * Every join goes under a topic of its own. The client hands back the channel it already holds
 * for a topic — and after `removeChannel` that is still the old one until the server confirms
 * the leave: joined again under the same name, a resubscribe got the dying channel, whose
 * `subscribe()` does nothing, and the screen stayed without live events until the next one.
 */
let joins = 0;

type Socket = { table: string; filter: string | undefined; event: ChannelEvent };

/** A listener joins the shared channel of a topic (exported for useRealtimeQuery.test.ts); returns its leave. */
export function acquire<TRow extends Record<string, unknown>>(topic: string, { table, filter, event }: Socket, listener: Listener<TRow>): () => void {
  let entry = registry.get(topic);
  if (!entry) {
    const supabase = createBrowserSupabase();
    const listeners = new Set<Listener<Record<string, unknown>>>();
    let active: RealtimeChannel | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    // a resubscribe asked for a read that has not been made yet
    let readOwed = false;

    let generation = 0;
    let torn = false;
    let hiddenAt = 0;

    // listeners of the moment; with nobody there the change is remembered for the next one
    const deliver = (each: (l: Listener<Record<string, unknown>>) => void) => {
      if (listeners.size === 0) {
        created.missed = true;
        return;
      }
      for (const l of listeners) each(l);
    };

    const clearTimer = (timer: ReturnType<typeof setTimeout> | null) => {
      if (timer !== null) clearTimeout(timer);
    };

    const read = () => {
      readOwed = false;
      clearTimer(fallbackTimer);
      fallbackTimer = null;
      deliver((l) => l.onResync());
    };

    const handle = (payload: RealtimeEvent<Record<string, unknown>>) => {
      const id = deletedId(payload);
      const judge = id ? deleteJudges.get(table) : undefined;
      if (id && judge) {
        // judged before anyone handles it: a listener that drops the row must not hide it from the rest
        const client = listeners.values().next().value?.client;
        if (client && !judge(client, id)) {
          // not held here: only a figure with no rows to tell by hears it (`everyDelete`)
          for (const l of listeners) if (l.everyDelete) l.onEvent(payload);
          return;
        }
      }
      deliver((l) => l.onEvent(payload));
    };
    // a row written twice by one transaction reaches the listeners once, as it ended up (М-3, D-269);
    // an order and its subtask together, their patches notifying the screens as one change (D-223)
    const fold = foldedTables.has(table) ? createFold(handle, { batch: (run) => notifyManager.batch(run) }) : null;
    const onChange = (payload: RealtimeEvent<Record<string, unknown>>) => {
      if (fold) fold.push(payload);
      else handle(payload);
    };

    const subscribe = () => {
      const mine = ++generation;
      // The join must carry the user's token: on a hard load the session is still being
      // read from the cookie when the first hook mounts, the channel joined as anon, RLS
      // let nothing through, and the board only ever learned of changes from snapshots
      // (found by scripts/smoke-board.ts). Read the session first, hand the token to the
      // socket, then join — a resubscribe does the same, so a refreshed token is used too.
      void supabase.auth.getSession().then(async ({ data }) => {
        if (torn || mine !== generation) return;
        await supabase.realtime.setAuth(data.session?.access_token);
        if (torn || mine !== generation) return;
        active = supabase
          .channel(`${topic}#${++joins}`)
          .on(
            "postgres_changes",
            // the overloads of `.on` want a literal event; the value is one of the four they take
            { event: event as "*", schema: "public", table, ...(filter ? { filter } : {}) },
            (payload) => onChange(payload as RealtimeEvent<Record<string, unknown>>),
          )
          .subscribe((status) => {
            if (torn || mine !== generation) return;
            // SUBSCRIBED confirms the channel join, not the WAL listener: a change made
            // in the next ~1–2 s is never delivered (measured by scripts/smoke-realtime.ts).
            // One late snapshot closes that gap after every (re)subscribe — and it is the only
            // read of a mere resubscribe (a reconnect, a short stay away): a read at once as well
            // read the same rows twice; only a long stay away reads at once too (D-255).
            if (status === "SUBSCRIBED") {
              clearTimer(fallbackTimer);
              fallbackTimer = null;
              clearTimer(settleTimer);
              settleTimer = setTimeout(read, SETTLE_MS);
              return;
            }
            // the socket is not coming now: what the return owes is read at once, live or not
            if (readOwed && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) read();
          });
      });
    };

    const resync = () => {
      if (active) void supabase.removeChannel(active);
      active = null;
      clearTimer(settleTimer);
      settleTimer = null;
      readOwed = true;
      clearTimer(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        if (readOwed) read();
      }, RESYNC_FALLBACK_MS);
      subscribe();
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt > 0 ? Date.now() - hiddenAt : 0;
      // a glance at another app: the socket is still joined and nothing was lost (D-126)
      if (hiddenAt > 0 && away < QUICK_RETURN_MS && active?.state === "joined" && supabase.realtime.isConnected()) return;
      resync();
      // a long stay away: what is on the screen is read now, not after the new join settles (D-255)
      if (away >= LONG_AWAY_MS) read();
    };

    subscribe();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", resync);

    const created: Entry = {
      listeners,
      lingerTimer: null,
      missed: false,
      teardown: () => {
        torn = true;
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("online", resync);
        clearTimer(settleTimer);
        clearTimer(fallbackTimer);
        fold?.clear();
        if (active) void supabase.removeChannel(active);
      },
    };
    entry = created;
    registry.set(topic, entry);
  }

  if (entry.lingerTimer !== null) {
    clearTimeout(entry.lingerTimer);
    entry.lingerTimer = null;
  }
  const shared = listener as unknown as Listener<Record<string, unknown>>;
  entry.listeners.add(shared);
  // the channel kept running while nobody listened and something came: this listener's
  // data may predate it
  if (entry.missed) {
    entry.missed = false;
    shared.onResync();
  }
  return () => {
    const current = registry.get(topic);
    if (!current) return;
    current.listeners.delete(shared);
    if (current.listeners.size > 0) return;
    current.lingerTimer = setTimeout(() => {
      if (current.listeners.size > 0) return;
      current.teardown();
      registry.delete(topic);
    }, LINGER_MS);
  };
}

/**
 * The session the sockets belong to: the signed-in profile (`["me"]`, seeded by the layout or read
 * from `/api/me` once). Never read again for the sockets' sake — a session keeps its company.
 */
function useSession(enabled: boolean): Session | undefined {
  const me = useSessionMe(enabled, Infinity).data;
  return me?.userId && me.companyId ? { userId: me.userId, companyId: me.companyId } : undefined;
}

/**
 * Subscription lifecycle for one hook: attach to the shared channel of the topic,
 * detach on unmount. `onResync` runs after every resubscribe — that is where the
 * snapshot refetch belongs. No socket opens before the session is known: a socket of no company
 * would be the base's.
 */
function useRealtimeChannel<TRow extends Record<string, unknown>>(
  spec: ChannelSpec,
  onEvent: (payload: RealtimeEvent<TRow>) => void,
  onResync: () => void,
  enabled: boolean,
) {
  const client = useQueryClient();
  // Latest-callback refs: the handlers are inline closures, and re-subscribing
  // on every render would drop events. Assigned in an effect, never in render.
  const onEventRef = useRef(onEvent);
  const onResyncRef = useRef(onResync);
  const whereRef = useRef(spec.where);
  useEffect(() => {
    onEventRef.current = onEvent;
    onResyncRef.current = onResync;
    whereRef.current = spec.where;
  });

  const session = useSession(enabled);
  const { table, filter, event, everyDelete } = spec;
  const userId = session?.userId;
  const companyId = session?.companyId;
  useEffect(() => {
    if (!enabled || !userId || !companyId) return;
    const plan = planChannel({ table, filter, event }, { userId, companyId });
    const listener: Listener<TRow> = {
      client,
      everyDelete,
      onEvent: (payload) => {
        if (passesWhere(whereRef.current, payload)) onEventRef.current(payload);
      },
      onResync: () => onResyncRef.current(),
    };
    const release = acquire<TRow>(plan.topic, plan, listener);
    // a company socket hears no delete: the table's shared DELETE channel brings them, as before;
    // its own resync is the main channel's
    const releaseDeletes = plan.deletes
      ? acquire<TRow>(plan.deletes, { table, filter: undefined, event: "DELETE" }, { ...listener, onResync: () => {} })
      : null;
    return () => {
      release();
      releaseDeletes?.();
    };
  }, [enabled, userId, companyId, table, filter, event, everyDelete, client]);
}

/** Pending folded invalidations, by client and key. */
const folds = new WeakMap<QueryClient, Map<string, ReturnType<typeof setTimeout>>>();

/** One invalidation for a burst of deletes: the first starts a short wait, the rest join it. */
function foldInvalidate(client: QueryClient, queryKey: QueryKey) {
  let timers = folds.get(client);
  if (!timers) {
    timers = new Map();
    folds.set(client, timers);
  }
  const name = JSON.stringify(queryKey);
  if (timers.has(name)) return;
  timers.set(
    name,
    setTimeout(() => {
      timers.delete(name);
      void client.invalidateQueries({ queryKey });
    }, DELETE_FOLD_MS),
  );
}

export type UseRealtimeQueryOptions<TData, TRow extends Record<string, unknown>> = {
  queryKey: QueryKey;
  queryFn: () => Promise<TData>;
  channel: ChannelSpec;
  /** Default without a handler: invalidate the query (a burst of deletes — once). */
  onEvent?: (payload: RealtimeEvent<TRow>, queryClient: QueryClient) => void;
  enabled?: boolean;
  /** Shown until the first fetch lands (never cached) — e.g. a row already known from a list. */
  placeholderData?: UseQueryOptions<TData, Error, TData, QueryKey>["placeholderData"];
};

export function useRealtimeQuery<
  TData,
  TRow extends Record<string, unknown> = Record<string, unknown>,
>(options: UseRealtimeQueryOptions<TData, TRow>) {
  const { queryKey, queryFn, channel, onEvent, enabled = true, placeholderData } = options;
  const queryClient = useQueryClient();

  // a reconnect is the channel's `online` resync below — TanStack's own would fetch again
  const query = useQuery({ queryKey, queryFn, enabled, placeholderData, refetchOnReconnect: false });
  const { refetch } = query;

  useRealtimeChannel<TRow>(
    channel,
    (payload) => {
      if (onEvent) onEvent(payload, queryClient);
      else if (payload.eventType === "DELETE") foldInvalidate(queryClient, queryKey);
      else void queryClient.invalidateQueries({ queryKey });
    },
    () => {
      // two channels of one query resync at the same moment (a feed and its paired table):
      // the second joins the fetch already on its way instead of cancelling it (D-126)
      void refetch({ cancelRefetch: false });
    },
    enabled,
  );

  return query;
}

/**
 * A channel without a query of its own, with the payload in hand: a table whose rows
 * patch someone else's cache. The live board needs it — an employee's question is a
 * `task_messages` insert that lands on a `tasks` row.
 */
export function useRealtimeListener<TRow extends Record<string, unknown>>(
  channel: ChannelSpec,
  onEvent: (payload: RealtimeEvent<TRow>) => void,
  onResync: () => void,
  // names the listener at the call site; the socket is shared by table + filter + event
  _key: string,
  enabled = true,
) {
  useRealtimeChannel<TRow>(channel, onEvent, onResync, enabled);
}

/**
 * A channel without a query of its own: a table whose changes invalidate someone
 * else's data. `when` — only the changes it accepts invalidate (a resync always reads).
 */
export function useRealtimeInvalidate(
  channel: ChannelSpec,
  queryKey: QueryKey,
  enabled = true,
  when?: (event: RealtimeEvent<Record<string, unknown>>) => boolean,
) {
  const queryClient = useQueryClient();
  const invalidate = (payload: RealtimeEvent<Record<string, unknown>>) => {
    if (when && !when(payload)) return;
    if (payload.eventType === "DELETE") foldInvalidate(queryClient, queryKey);
    else void queryClient.invalidateQueries({ queryKey });
  };
  // a resync joins a fetch already on its way (D-126); a change always refetches anew
  const resync = () => {
    void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
  };

  useRealtimeChannel(channel, invalidate, resync, enabled);
}
