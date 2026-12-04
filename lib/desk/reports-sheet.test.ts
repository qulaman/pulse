import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetStoredForTest } from "@/lib/store/storedChoice";

import { readSheetOpen, sheetOpenOnServer, writeSheetOpen } from "./reports-sheet";

const KEY = "pulse.desk.reports.sheet";

function stubStorage(store: Map<string, string>, { refuse = false }: { refuse?: boolean } = {}) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuse) throw new Error("QuotaExceededError");
      store.set(key, value);
    },
    removeItem: (key: string) => void store.delete(key),
  });
}

describe("«Табель» open or folded, per computer (D-201)", () => {
  beforeEach(() => resetStoredForTest());
  afterEach(() => vi.unstubAllGlobals());

  it("folded until somebody opens it, on the server too; kept as «open» / «folded»", () => {
    const store = new Map<string, string>();
    stubStorage(store);
    expect(sheetOpenOnServer()).toBe(false);
    expect(readSheetOpen()).toBe(false);
    writeSheetOpen(true);
    expect(store.get(KEY)).toBe("open");
    expect(readSheetOpen()).toBe(true);
    writeSheetOpen(false);
    expect(store.get(KEY)).toBe("folded");
    expect(readSheetOpen()).toBe(false);
  });

  it("what storage holds wins over what it refused to keep; with nothing there, the page's memory answers", () => {
    const store = new Map<string, string>([[KEY, "folded"]]);
    stubStorage(store, { refuse: true });
    writeSheetOpen(true);
    expect(readSheetOpen()).toBe(false);
    store.delete(KEY);
    expect(readSheetOpen()).toBe(true);
  });
});
