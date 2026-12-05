import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The notes replay over a stand-in IndexedDB (D-255): a note the server keeps refusing is counted,
 * given up after MAX_NOTE_ATTEMPTS rounds with Russian words, and not sent again; a server that
 * did not answer (5xx) is not counted.
 */

const { toasts, insertNote } = vi.hoisted(() => ({ toasts: [] as string[], insertNote: vi.fn() }));
vi.mock("@/components/ui/Toast", () => ({ toast: (text: string) => void toasts.push(text), dismissToast: () => undefined }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabase: () => ({}) }));
vi.mock("@/lib/mindboard/mutations", () => ({ insertBoard: vi.fn(), upsertBoardCached: vi.fn() }));
vi.mock("./mutations", async (importOriginal) => ({ ...(await importOriginal<typeof import("./mutations")>()), insertNote }));

/** Object stores keyed by `id`; every request answers a task later, as the browser's do. */
function fakeIndexedDb() {
  const stores = new Map<string, Map<string, { id: string }>>();
  const storeOf = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => undefined,
    close: () => undefined,
    transaction(name: string) {
      const rows = storeOf(name);
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown; error: null } = {
        error: null,
        objectStore: () => ({
          put: (value: { id: string }) => (rows.set(value.id, structuredClone(value)), { result: value.id }),
          get: (id: string) => ({ result: rows.has(id) ? structuredClone(rows.get(id)) : undefined }),
          getAll: () => ({ result: [...rows.values()].map((row) => structuredClone(row)) }),
          delete: (id: string) => (rows.delete(id), { result: undefined }),
        }),
      };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    },
  };
  return {
    stores,
    open() {
      const request: { result?: unknown; onsuccess?: () => void } = {};
      setTimeout(() => {
        request.result = db;
        request.onsuccess?.();
      }, 0);
      return request;
    },
  };
}

const me = { userId: "u-dir", companyId: "c1" };

const { NetworkError } = await import("@/lib/net");
const { NoteRefusal, ServerHiccup } = await import("./mutations");
const pending = await import("./pending");
const { boardRefused, flushPendingNotes } = await import("./replay");
const { insertBoard } = await import("@/lib/mindboard/mutations");

function note(id: string, boardId: string | null = null) {
  return {
    id,
    userId: me.userId,
    companyId: me.companyId,
    crid: id,
    text: "Позвонить поставщику",
    createdAt: "2026-12-04T09:00:00.000Z",
    audio: null,
    audioPath: null,
    inboxId: null,
    boardId,
    position: boardId ? 1 : null,
  };
}

// one database for the file: the keeper holds its connection across tests, as a page does
const idb = fakeIndexedDb();
beforeEach(() => {
  vi.stubGlobal("indexedDB", idb);
  for (const rows of idb.stores.values()) rows.clear();
  toasts.length = 0;
  insertNote.mockReset();
  vi.mocked(insertBoard).mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("notes replay — refusals are counted (D-255)", () => {
  it("three refusals give the note up with Russian words; the fourth round sends nothing", async () => {
    const client = new QueryClient();
    await pending.keepCreate(note("n1", "gone-board"));
    insertNote.mockRejectedValue(new NoteRefusal('violates foreign key constraint "notes_board_id_fkey"', "23503", "Этой доски уже нет"));

    for (let round = 1; round < pending.MAX_NOTE_ATTEMPTS; round += 1) {
      expect(await flushPendingNotes(me, client)).toEqual({ sent: 0, failed: [] });
    }
    expect(await flushPendingNotes(me, client)).toEqual({ sent: 0, failed: ["заметку — этой доски уже нет"] });
    expect(insertNote).toHaveBeenCalledTimes(pending.MAX_NOTE_ATTEMPTS);

    // given up: kept on the phone with its words, never sent again
    const [kept] = await pending.listCreates(me.userId);
    expect(kept).toMatchObject({ id: "n1", attempts: 3, failure: "Этой доски уже нет" });
    expect(await flushPendingNotes(me, client)).toEqual({ sent: 0, failed: [] });
    expect(insertNote).toHaveBeenCalledTimes(pending.MAX_NOTE_ATTEMPTS);

    // «Удалить» on its card: the phone forgets it
    await pending.dropIfRefused("n1");
    expect(await pending.listCreates(me.userId)).toEqual([]);
  });

  it("a server that did not answer, and no network, are not refusals: nothing is counted", async () => {
    const client = new QueryClient();
    await pending.keepCreate(note("n2"));
    insertNote.mockRejectedValueOnce(new ServerHiccup()).mockRejectedValueOnce(new NetworkError()).mockRejectedValueOnce(new ServerHiccup());
    for (let round = 0; round < 3; round += 1) await flushPendingNotes(me, client);
    const [kept] = await pending.listCreates(me.userId);
    expect(kept.attempts ?? 0).toBe(0);
    expect(kept.failure ?? null).toBeNull();
  });

  it("a note that lands is forgotten by the phone", async () => {
    const client = new QueryClient();
    await pending.keepCreate(note("n3"));
    insertNote.mockResolvedValue({ id: "n3", text: "Позвонить поставщику", audio_path: null, board_id: null });
    expect((await flushPendingNotes(me, client)).sent).toBe(1);
    expect(await pending.listCreates(me.userId)).toEqual([]);
  });

  it("«Стереть и выйти» forgets every note, edit and board of the person — and only his", async () => {
    await pending.keepCreate(note("mine"));
    await pending.keepCreate({ ...note("theirs"), userId: "u-other" });
    await pending.keepEdit(me.userId, "edited", { text: "новое" });
    await pending.keepBoard({ id: "b1", userId: me.userId, companyId: me.companyId, crid: "b1", title: "План", createdAt: "2026-12-04T09:00:00.000Z" });
    expect(await pending.countKeptNotes(me.userId)).toBe(3);

    await pending.forgetKeptNotes(me.userId);
    expect(await pending.countKeptNotes(me.userId)).toBe(0);
    expect((await pending.listCreates("u-other")).map((entry) => entry.id)).toEqual(["theirs"]);
  });
});

describe("a kept board the server refuses (D-255)", () => {
  const board = (id: string, title: string, createdAt: string) => ({ id, userId: me.userId, companyId: me.companyId, crid: id, title, createdAt });

  it("whatever insertBoard throws that is not «no answer» is a refusal, in known words or not", () => {
    expect(boardRefused(new Error("Could not find the 'x' column of 'mind_boards' in the schema cache"))).toBe(true);
    expect(boardRefused(new Error("value too long for type character varying(200)"))).toBe(true);
    expect(boardRefused(new Error("permission denied for table mind_boards"))).toBe(true);
    expect(boardRefused(new NetworkError())).toBe(false);
  });

  it("a refusal in unknown words does not hold up the round: the notes of another board still go, and the board is given up in the end", async () => {
    const client = new QueryClient();
    await pending.keepBoard(board("b-bad", "План", "2026-12-04T08:00:00.000Z"));
    await pending.keepCreate(note("n-free"));
    vi.mocked(insertBoard).mockRejectedValue(new Error("Could not find the 'x' column of 'mind_boards' in the schema cache"));
    insertNote.mockResolvedValue({ id: "n-free", text: "Позвонить поставщику", audio_path: null, board_id: null });

    expect(await flushPendingNotes(me, client)).toEqual({ sent: 1, failed: [] });
    for (let round = 2; round < pending.MAX_NOTE_ATTEMPTS; round += 1) await flushPendingNotes(me, client);
    expect(await flushPendingNotes(me, client)).toEqual({ sent: 0, failed: ["доску «План»"] });
    expect(await pending.listBoards(me.userId)).toEqual([]);
  });

  it("a board the server did not answer for ends the round as before: nothing is counted", async () => {
    const client = new QueryClient();
    await pending.keepBoard(board("b-later", "Склад", "2026-12-04T08:00:00.000Z"));
    vi.mocked(insertBoard).mockRejectedValue(new NetworkError());
    for (let round = 0; round < pending.MAX_NOTE_ATTEMPTS + 1; round += 1) expect(await flushPendingNotes(me, client)).toEqual({ sent: 0, failed: [] });
    const [kept] = await pending.listBoards(me.userId);
    expect(kept?.attempts ?? 0).toBe(0);
  });
});
