/**
 * A choice kept in this browser — a sheet, a switch, a card left open — in localStorage. Every
 * access is guarded; what storage refuses to keep (a private window, blocked site data) lives in
 * this page's memory until the tab closes. Plain browser code: nothing is touched at import, so a
 * module using it may be imported on the server.
 */

/** What storage refused to keep: the value lasts until the tab closes. */
const unkept = new Map<string, string | null>();

/** What storage holds for `key`, or null — nothing kept, or storage unreadable. */
function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** The value kept for `key`: what storage refused to keep wins, else what storage holds. */
export function readStored(key: string): string | null {
  if (unkept.has(key)) return unkept.get(key) ?? null;
  return readStorage(key);
}

/** Keeps `value` for `key` (null — forgets it); storage that refuses leaves it in this page's memory. */
export function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
    unkept.delete(key);
  } catch {
    unkept.set(key, value);
  }
}

export type StoredChoice<T> = {
  read: () => T;
  write: (value: T) => void;
  /** For `useSyncExternalStore`: a write in this tab, or another tab of the same browser that wrote the key. */
  subscribe: (listener: () => void) => () => void;
};

/**
 * One choice kept in the browser: read through `useSyncExternalStore`, followed across tabs.
 * `parse` reads what is kept (null — nothing); `format` is what a choice is kept as (null — nothing).
 * `storageFirst` — what storage holds wins over what this page could not keep in it.
 */
export function storedChoice<T>(
  key: string,
  { parse, format, storageFirst = false }: { parse: (value: string | null) => T; format: (value: T) => string | null; storageFirst?: boolean },
): StoredChoice<T> {
  const listeners = new Set<() => void>();
  const read = (): T => {
    if (!storageFirst) return parse(readStored(key));
    return parse(readStorage(key) ?? unkept.get(key) ?? null);
  };
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    if (typeof window === "undefined") {
      return () => {
        listeners.delete(listener);
      };
    }
    // another tab of the same browser switched: this one follows
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };
  const write = (value: T): void => {
    writeStored(key, format(value));
    for (const listener of listeners) listener();
  };
  return { read, subscribe, write };
}

/** Tests only: forget what storage refused to keep. */
export function resetStoredForTest(): void {
  unkept.clear();
}
