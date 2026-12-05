/**
 * The small IndexedDB behind each thing a phone keeps until the server has it (D-130, principle 5):
 * kept phrases (lib/voice/kept.ts), files of a thread (lib/media/pending.ts), notes
 * (lib/notes/pending.ts). One database per keeper; every store is keyed by `id`.
 *
 * The name, the version and the store names are the phones' data: people carry recordings in
 * them right now. Never rename one, and raise a version only together with a new store.
 *
 * Every call degrades to «nothing kept» where IndexedDB is missing (private mode, an old
 * WebView): `ok: false`, and the caller keeps the in-memory path it had before.
 *
 * The connection is not trusted forever: the browser may close it (WebKit after the PWA sat in the
 * background, storage pressure, site data cleared) and another tab may need a newer version. A
 * closed or refused connection is forgotten and the request is made once more on a fresh one, so a
 * phrase or a file made afterwards is still kept (principle 5) — not only after a reload.
 */
export type IdbStore = {
  /** One request in its own transaction; resolves when the transaction is durable. */
  run<T>(store: string, mode: IDBTransactionMode, make: (target: IDBObjectStore) => IDBRequest<T>): Promise<{ ok: boolean; value?: T }>;
  /**
   * One line for reads and writes: a patch is read-modify-write, and in a line the last word
   * always wins and a reader never sees a step before the one written ahead of it.
   */
  queued<T>(step: () => Promise<T>): Promise<T>;
  /** The views and the replay redraw when the phone's list changes. */
  subscribe(listener: () => void): () => void;
  changed(): void;
  /**
   * One carrier per entry inside this tab: the live path and the replay must never both upload,
   * transcribe or send it — the server would dedupe the row, but STT would be paid twice.
   */
  claim(id: string): boolean;
  release(id: string): void;
  isClaimed(id: string): boolean;
};

/** A transaction that failed because its connection is gone, not because of what it asked. */
function connectionLost(error: DOMException | null | undefined): boolean {
  return error?.name === "UnknownError" || error?.name === "InvalidStateError";
}

export function idbStore(name: string, version: number, stores: readonly string[]): IdbStore {
  let opening: Promise<IDBDatabase | null> | null = null;
  /** The open connection `opening` resolved to — the one a lost transaction lets go of. */
  let current: IDBDatabase | null = null;

  /** This connection is no good any more: the next request opens a fresh one. */
  function forget(db: IDBDatabase | null): void {
    if (db && current !== db) return;
    opening = null;
    current = null;
    try {
      db?.close();
    } catch {
      // closed already
    }
  }

  function database(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    if (opening) return opening;
    const attempt = new Promise<IDBDatabase | null>((resolve) => {
      let settled = false;
      try {
        const request = indexedDB.open(name, version);
        request.onupgradeneeded = () => {
          const db = request.result;
          for (const store of stores) {
            if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: "id" });
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          // a blocked open answered «nothing» already; its late success is nobody's connection
          if (settled) {
            db.close();
            return;
          }
          settled = true;
          current = db;
          // the browser dropped it, or another tab needs a newer version: let go, reopen on the next request
          db.onclose = () => forget(db);
          db.onversionchange = () => forget(db);
          resolve(db);
        };
        request.onerror = () => {
          settled = true;
          resolve(null);
        };
        request.onblocked = () => {
          settled = true;
          resolve(null);
        };
      } catch {
        settled = true;
        resolve(null);
      }
    });
    opening = attempt;
    // a failed open is not remembered: the next request tries again
    void attempt.then((db) => {
      if (!db && opening === attempt) opening = null;
    });
    return attempt;
  }

  /** One request on one connection; `lost` — the connection is gone and the request may go again on a new one. */
  function once<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, make: (target: IDBObjectStore) => IDBRequest<T>): Promise<{ ok: boolean; value?: T; lost?: boolean }> {
    return new Promise((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(store, mode);
      } catch {
        // a closed connection throws here (InvalidStateError) — nothing was asked yet
        resolve({ ok: false, lost: true });
        return;
      }
      try {
        const request = make(tx.objectStore(store));
        tx.oncomplete = () => resolve({ ok: true, value: request.result });
        // a request's error reaches the transaction before its abort does, while `tx.error` is still empty
        const failed = (event: Event) => resolve({ ok: false, lost: connectionLost((event.target as { error?: DOMException | null } | null)?.error ?? tx.error) });
        tx.onerror = failed;
        tx.onabort = failed;
      } catch {
        resolve({ ok: false });
      }
    });
  }

  let line: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const claimed = new Set<string>();

  return {
    async run(store, mode, make) {
      for (let attempt = 0; ; attempt += 1) {
        const db = await database();
        if (!db) return { ok: false };
        const { ok, value, lost } = await once(db, store, mode, make);
        if (ok) return { ok, value };
        if (!lost) return { ok: false };
        forget(db);
        // once more on a fresh connection; a second loss is the answer
        if (attempt >= 1) return { ok: false };
      }
    },
    queued(step) {
      const next = line.then(step, step);
      line = next.catch(() => undefined);
      return next;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    changed() {
      for (const listener of listeners) listener();
    },
    claim(id) {
      if (claimed.has(id)) return false;
      claimed.add(id);
      return true;
    },
    release(id) {
      claimed.delete(id);
    },
    isClaimed(id) {
      return claimed.has(id);
    },
  };
}
