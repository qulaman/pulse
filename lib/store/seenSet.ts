/**
 * What this browser has already rung (a note's reminder, a meeting a quarter of an hour ahead):
 * kept in localStorage under the caller's own key as `{ key: when }`, forgotten after `keepMs`;
 * and in the page's own memory too, so a browser that keeps no storage (a private window) still
 * never rings the same thing twice. One per module, made once at its top.
 */
export function seenSet(storageKey: string, keepMs: number) {
  /** Rung in this page — also when the browser keeps no storage. */
  const here = new Set<string>();

  const read = (): Map<string, number> => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      const cutoff = Date.now() - keepMs;
      return new Map(Object.entries(parsed).filter(([, when]) => typeof when === "number" && when > cutoff));
    } catch {
      return new Map();
    }
  };

  return {
    /** Every key rung within `keepMs`, in this page or an earlier one. */
    all(): Set<string> {
      return new Set([...read().keys(), ...here]);
    },
    /** These keys rang now. */
    add(keys: Iterable<string>): void {
      const memory = read();
      for (const key of keys) {
        here.add(key);
        memory.set(key, Date.now());
      }
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(memory)));
      } catch {
        // a private window: this page's own memory still keeps it from ringing twice
      }
    },
  };
}
