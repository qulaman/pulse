"use client";

import { createElement, useEffect, useSyncExternalStore, type ComponentType } from "react";

/*
 * A part of a screen that comes in a chunk of its own never takes the screen down when its chunk does
 * not come (D-255): a weak signal, a lift, a new deploy whose old chunks are gone. `React.lazy` and
 * `next/dynamic` keep a failed import for good — the render throws to the error page, and «Попробовать
 * снова» throws the same again — so a part built here waits instead: it draws nothing (or its own
 * waiting look) and asks for the chunk again when it is needed again, when the network is back, and on
 * a slow beat while it stays on the screen.
 */

/** A chunk asked for once and kept; a failed fetch is forgotten, so the next need asks again. */
export type Chunk<M> = {
  /** The module, fetching it if it is not here; rejects when the fetch failed (try again later). */
  load: () => Promise<M>;
  /** The module if it is here already; null — not yet. */
  get: () => M | null;
  subscribe: (listener: () => void) => () => void;
};

export function chunkOf<M>(importer: () => Promise<M>): Chunk<M> {
  let kept: M | null = null;
  let pending: Promise<M> | null = null;
  const listeners = new Set<() => void>();
  return {
    load() {
      if (kept !== null) return Promise.resolve(kept);
      pending ??= importer().then(
        (loaded) => {
          kept = loaded;
          pending = null;
          for (const listener of listeners) listener();
          return loaded;
        },
        (error: unknown) => {
          pending = null;
          throw error;
        },
      );
      return pending;
    },
    get: () => kept,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Fetched ahead (a quiet moment after the first paint); a failure here is only a missed head start. */
export function preload(chunk: Chunk<unknown>): void {
  chunk.load().catch(() => undefined);
}

/** The first wait after a failed fetch while the part is on the screen; it doubles up to the last. */
const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;

const NOT_ON_SERVER = () => null;
const NO_SUBSCRIPTION = () => () => undefined;
const IN_BROWSER = () => true;
const ON_SERVER = () => false;

/**
 * A component out of a chunk that never throws for it (see above). Until the chunk is here it draws
 * `Waiting` with the same props (a dialog that can already be closed) or nothing. Nothing of it is in
 * the server's HTML, the waiting look included (a dialog reaches for `document`): the first frame on
 * the client is the same, then the part comes in — `next/dynamic`'s `ssr: false`.
 */
export function lazyPart<M, P extends object>(
  chunk: Chunk<M>,
  pick: (module: M) => ComponentType<P>,
  Waiting?: ComponentType<P>,
): ComponentType<P> {
  let picked: ComponentType<P> | null = null;
  const componentOf = (loaded: M) => (picked ??= pick(loaded));

  function LazyPart(props: P) {
    const loaded = useSyncExternalStore(chunk.subscribe, chunk.get, NOT_ON_SERVER);
    const inBrowser = useSyncExternalStore(NO_SUBSCRIPTION, IN_BROWSER, ON_SERVER);
    const here = loaded !== null;
    useEffect(() => {
      if (here) return;
      let live = true;
      let asking = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let wait = FIRST_RETRY_MS;
      const ask = () => {
        if (asking) return;
        if (timer !== null) clearTimeout(timer);
        timer = null;
        asking = true;
        chunk.load().then(
          () => {
            asking = false;
          },
          () => {
            asking = false;
            if (!live) return;
            timer = setTimeout(ask, wait);
            wait = Math.min(wait * 2, LAST_RETRY_MS);
          },
        );
      };
      ask();
      window.addEventListener("online", ask);
      return () => {
        live = false;
        if (timer !== null) clearTimeout(timer);
        window.removeEventListener("online", ask);
      };
    }, [here]);
    if (loaded === null) return Waiting && inBrowser ? createElement(Waiting, props) : null;
    return createElement(componentOf(loaded), props);
  }
  return LazyPart;
}
