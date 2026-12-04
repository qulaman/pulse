import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readStored, resetStoredForTest, storedChoice, writeStored } from "./storedChoice";

function stubStorage({ refuse = false }: { refuse?: boolean } = {}) {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuse) throw new Error("QuotaExceededError");
      store.set(key, value);
    },
    removeItem: (key: string) => void store.delete(key),
  });
  return store;
}

describe("a choice kept in the browser", () => {
  beforeEach(() => resetStoredForTest());
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a value and forgets it on null", () => {
    const store = stubStorage();
    writeStored("k", "on");
    expect(readStored("k")).toBe("on");
    expect(store.get("k")).toBe("on");
    writeStored("k", null);
    expect(readStored("k")).toBeNull();
    expect(store.has("k")).toBe(false);
  });

  it("storage that refuses to keep a value: it holds until the tab closes, and storage takes over once it keeps one", () => {
    const store = stubStorage({ refuse: true });
    writeStored("k", "off");
    expect(readStored("k")).toBe("off");
    expect(store.has("k")).toBe(false);
    stubStorage();
    writeStored("k", "on");
    expect(readStored("k")).toBe("on");
  });

  it("no storage at all (the server): nothing kept, nothing thrown", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readStored("k")).toBeNull();
    expect(() => writeStored("k", "on")).not.toThrow();
  });

  it("reads through `parse`, keeps through `format`, tells its listeners", () => {
    const store = stubStorage();
    const choice = storedChoice<boolean>("k", { parse: (value) => value === "open", format: (open) => (open ? "open" : "folded") });
    const heard = vi.fn();
    const stop = choice.subscribe(heard);
    expect(choice.read()).toBe(false);
    choice.write(true);
    expect(store.get("k")).toBe("open");
    expect(choice.read()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    choice.write(false);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("follows another tab of the same browser that wrote its key", () => {
    stubStorage();
    const tab = new EventTarget();
    vi.stubGlobal("window", tab);
    const choice = storedChoice<string | null>("k", { parse: (value) => value, format: (value) => value });
    const heard = vi.fn();
    const stop = choice.subscribe(heard);
    tab.dispatchEvent(Object.assign(new Event("storage"), { key: "other" }));
    expect(heard).not.toHaveBeenCalled();
    tab.dispatchEvent(Object.assign(new Event("storage"), { key: "k" }));
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    tab.dispatchEvent(Object.assign(new Event("storage"), { key: "k" }));
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("after its own write, what another tab keeps later is read — with nobody subscribed too", () => {
    const store = stubStorage();
    const choice = storedChoice<string | null>("k", { parse: (value) => value, format: (value) => value });
    choice.write("light");
    store.set("k", "dark");
    expect(choice.read()).toBe("dark");
  });

  it("a refused write over an older kept value: memory wins, unless `storageFirst`", () => {
    const store = stubStorage({ refuse: true });
    store.set("a", "folded");
    store.set("b", "folded");
    const options = { parse: (value: string | null) => value === "open", format: (open: boolean) => (open ? "open" : "folded") };
    const memoryFirst = storedChoice<boolean>("a", options);
    const storageFirst = storedChoice<boolean>("b", { ...options, storageFirst: true });
    memoryFirst.write(true);
    storageFirst.write(true);
    expect(memoryFirst.read()).toBe(true);
    expect(storageFirst.read()).toBe(false);
    // nothing in storage: what this page could not keep is the answer either way
    store.delete("b");
    expect(storageFirst.read()).toBe(true);
  });
});
