"use client";

import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { useRealtimeListener, type RealtimeEvent } from "@/lib/realtime/useRealtimeQuery";

/*
 * The people's own rows, live (A-8, D-221): a person moved to another department, a new role, a new
 * head reach every open screen that draws who answers to whom — the director's Пульс, «Команда» and
 * «Структура» on the phone and the desk — and the person's own phone (`useMe`: a head made in
 * «Структура» sees «Отдел» in «Дела» without a reload). One `profiles` channel for the tab, whoever
 * listens (the registry of lib/realtime shares it by table): every reader of the roster adds a
 * listener, not a socket. A change wakes every listener at once, so the reads are folded here — one
 * read per key for a burst of changes, however many screens and hooks heard it. Nothing runs at rest.
 *
 * The keys are spelt out: lib/people/queries.ts and lib/tasks/queries.ts both read this module.
 */

/** The pickers' roster (`rosterKey`). */
const ROSTER: QueryKey = ["roster"];
/** `taskKeys.me()`. */
const ME: QueryKey = ["me"];

/** Changes closer than this make one read: a list of twenty added at once is not twenty reads. */
export const FOLD_MS = 150;

/** Back from the background sooner than this (lib/realtime QUICK_RETURN_MS), the profile in hand is fresh. */
export const ME_FRESH_MS = 15_000;

/**
 * The roster read (`peopleKeys.all`) and a person's own row (`peopleKeys.one`): `["people"]` and
 * `["people", id]` — not the card's messages, sessions or stats under them.
 */
export function isPeopleRead(key: QueryKey): boolean {
  return key[0] === "people" && key.length <= 2;
}

/** Who is signed in, as `useMe` holds it (lib/tasks/query-core `Me`). */
export type MeLike = { userId: string; role: string; isActive: boolean; fullName: string };

type ProfileRow = { id?: unknown; role?: unknown; is_active?: unknown; full_name?: unknown };

/**
 * Whether a change of `profiles` touches what `useMe` holds: one's own row with another role, name
 * or «работает». A streak or a setting on one's own row asks nothing; a row that cannot be read
 * (a delete carries the key alone) is read again to be sure.
 */
export function touchesMe(payload: Pick<RealtimeEvent<ProfileRow>, "eventType" | "new" | "old">, me: MeLike | undefined): boolean {
  if (!me) return false;
  const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as ProfileRow | undefined;
  if (!row || row.id !== me.userId) return false;
  if (payload.eventType === "DELETE") return true;
  if (typeof row.role !== "string" || typeof row.is_active !== "boolean" || typeof row.full_name !== "string") return true;
  return row.role !== me.role || row.is_active !== me.isActive || row.full_name !== me.fullName;
}

/** What waits to be read for one query client. `again` — a snapshot after a resubscribe: join a read already on its way. */
export type Wanted = { people: boolean; me: boolean; again: boolean };

const waiting = new WeakMap<QueryClient, Wanted>();

/** The reads asked for, done once the burst is over. */
export function flush(client: QueryClient, wanted: Wanted): void {
  const options = { cancelRefetch: !wanted.again };
  if (wanted.people) {
    void client.invalidateQueries({ predicate: (query) => isPeopleRead(query.queryKey) }, options);
    void client.invalidateQueries({ queryKey: ROSTER, exact: true }, options);
  }
  if (wanted.me) void client.invalidateQueries({ queryKey: ME, exact: true }, options);
}

/** Asks for reads; the first ask of a burst sets the one flush, later ones only add to it. */
export function want(client: QueryClient, ask: Partial<Wanted>, fold = FOLD_MS): void {
  let wanted = waiting.get(client);
  if (!wanted) {
    const fresh: Wanted = { people: false, me: false, again: true };
    wanted = fresh;
    waiting.set(client, fresh);
    setTimeout(() => {
      waiting.delete(client);
      flush(client, fresh);
    }, fold);
  }
  if (ask.people) wanted.people = true;
  if (ask.me) wanted.me = true;
  // a change in the burst is news: its read must not join one that started before it
  if (ask.again === false) wanted.again = false;
}

/**
 * The roster readers' half: any change of a person's row reads the roster and the open cards again,
 * and the pickers' roster with them (it is kept five minutes, and a new head picks from it). A
 * resubscribe — the app back from the background, the network back — reads them too: the socket may
 * have missed something while it was down.
 */
export function usePeopleLive(enabled = true): void {
  const client = useQueryClient();
  useRealtimeListener(
    { table: "profiles" },
    () => want(client, { people: true, again: false }),
    () => want(client, { people: true }),
    "people",
    enabled,
  );
}

/**
 * One's own half (A-8): a change of one's own row that touches the profile in hand — the role a
 * department gave, «работает», the name — reads `/api/me` again; the screens follow the new role at
 * once («Отдел» in «Дела» for a new head). Back from the background, the profile is read again when
 * it is older than the gap could be — a role given while the phone slept is not missed. The same
 * `profiles` channel as the roster's: no socket of its own.
 */
export function useOwnProfileLive(me: MeLike | undefined): void {
  const client = useQueryClient();
  useRealtimeListener<ProfileRow>(
    { table: "profiles" },
    (payload) => {
      if (touchesMe(payload, me)) want(client, { me: true, again: false });
    },
    () => {
      const at = client.getQueryState(ME)?.dataUpdatedAt ?? 0;
      if (Date.now() - at >= ME_FRESH_MS) want(client, { me: true });
    },
    "me",
    Boolean(me),
  );
}
