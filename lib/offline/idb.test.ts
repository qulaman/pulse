import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { idbStore } from "./idb";

/**
 * A small stand-in for the browser's IndexedDB: one store per database, keyed by `id`, every
 * callback a task later — enough to lose a connection the way WebKit does (D-255).
 */
type Row = { id: string; [key: string]: unknown };

class FakeTx {
  error: DOMException | null = null;
  oncomplete: (() => void) | null = null;
  onerror: ((event: { target: unknown }) => void) | null = null;
  onabort: ((event: { target: unknown }) => void) | null = null;
  constructor(
    private readonly rows: Map<string, Row>,
    abortWith: string | null,
  ) {
    setTimeout(() => {
      if (abortWith) {
        // as the browser does: the request's error first (the transaction's still empty), then the abort
        this.onerror?.({ target: { error: new DOMException("Connection to Indexed Database server lost", abortWith) } });
        this.error = new DOMException("Connection to Indexed Database server lost", abortWith);
        this.onabort?.({ target: this });
      } else this.oncomplete?.();
    }, 0);
  }
  objectStore() {
    const rows = this.rows;
    return {
      put(value: Row) {
        rows.set(value.id, value);
        return { result: value.id };
      },
      get(key: string) {
        return { result: rows.get(key) };
      },
    };
  }
}

class FakeDb {
  closed = false;
  onclose: (() => void) | null = null;
  onversionchange: (() => void) | null = null;
  objectStoreNames = { contains: () => true };
  /** How the next transactions go: "throw" — `transaction()` throws; a name — the transaction aborts with it. */
  next: ("throw" | string)[] = [];
  constructor(private readonly rows: Map<string, Row>) {}
  transaction() {
    const how = this.next.shift();
    if (this.closed || how === "throw") throw new DOMException("The database connection is closing.", "InvalidStateError");
    return new FakeTx(this.rows, how ?? null);
  }
  close() {
    this.closed = true;
  }
}

function fakeIndexedDb() {
  const rows = new Map<string, Row>();
  const fake = {
    rows,
    dbs: [] as FakeDb[],
    /** How the next opens go: "error" — the open fails. */
    nextOpen: [] as string[],
    /** Applied to each new connection before it is handed out. */
    prepare: (() => {}) as (db: FakeDb) => void,
    open() {
      const request: { result?: FakeDb; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void; onblocked?: () => void } = {};
      const how = fake.nextOpen.shift();
      setTimeout(() => {
        if (how === "error") {
          request.onerror?.();
          return;
        }
        const db = new FakeDb(rows);
        fake.prepare(db);
        fake.dbs.push(db);
        request.result = db;
        request.onsuccess?.();
      }, 0);
      return request;
    },
  };
  return fake;
}

describe("idbStore — a lost connection is reopened (D-255)", () => {
  let fake: ReturnType<typeof fakeIndexedDb>;
  beforeEach(() => {
    fake = fakeIndexedDb();
    vi.stubGlobal("indexedDB", fake);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const put = (db: ReturnType<typeof idbStore>, id: string) => db.run("items", "readwrite", (store) => store.put({ id }) as unknown as IDBRequest<IDBValidKey>);

  it("keeps on one connection while it lives", async () => {
    const db = idbStore("t", 1, ["items"]);
    expect((await put(db, "a")).ok).toBe(true);
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.dbs).toHaveLength(1);
    expect([...fake.rows.keys()]).toEqual(["a", "b"]);
  });

  it("the browser closed the connection: the next request opens a fresh one", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].closed = true;
    fake.dbs[0].onclose?.();
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.dbs).toHaveLength(2);
    expect(fake.rows.has("b")).toBe(true);
  });

  it("another tab needs a newer version: the connection is let go and reopened", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].onversionchange?.();
    expect(fake.dbs[0].closed).toBe(true);
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.dbs).toHaveLength(2);
  });

  it("a dead connection nobody announced (transaction() throws): the request goes once more on a new one", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].closed = true;
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.dbs).toHaveLength(2);
    expect(fake.rows.has("b")).toBe(true);
  });

  it("a transaction aborted by a lost server connection is tried again once", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].next.push("UnknownError");
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.dbs).toHaveLength(2);
  });

  it("an abort about the request itself is the answer — not tried again", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].next.push("ConstraintError");
    expect((await put(db, "b")).ok).toBe(false);
    expect(fake.dbs).toHaveLength(1);
  });

  it("a second loss in a row is the answer: no endless loop", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].closed = true;
    fake.prepare = (next) => {
      next.closed = true;
    };
    expect((await put(db, "b")).ok).toBe(false);
    expect(fake.dbs).toHaveLength(2);
    // and the store is still usable once the browser lets it open again
    fake.prepare = () => {};
    expect((await put(db, "c")).ok).toBe(true);
  });

  it("a failed open is not remembered: the next request tries again", async () => {
    const db = idbStore("t", 1, ["items"]);
    fake.nextOpen.push("error");
    expect((await put(db, "a")).ok).toBe(false);
    expect((await put(db, "b")).ok).toBe(true);
    expect(fake.rows.has("b")).toBe(true);
  });

  it("reads come back from the fresh connection too", async () => {
    const db = idbStore("t", 1, ["items"]);
    await put(db, "a");
    fake.dbs[0].closed = true;
    const read = await db.run<Row | undefined>("items", "readonly", (store) => store.get("a") as unknown as IDBRequest<Row | undefined>);
    expect(read).toEqual({ ok: true, value: { id: "a" } });
  });
});
