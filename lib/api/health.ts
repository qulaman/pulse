/** How long the database may take over the liveness probe before it counts as down. */
export const HEALTH_DB_TIMEOUT_MS = 3_000;

/** How long one answer of the probe is kept: the address is public, it must not be a lever on the database. */
export const HEALTH_CACHE_MS = 5_000;

/**
 * The last answer of `check`, kept `ttlMs` from the moment it came — a success and a failure alike;
 * callers in the meantime get it without a query, and callers while a check runs share that check.
 * So the database sees at most one probe per `ttlMs` per server instance, however often the
 * address is asked.
 */
export function rememberedFor(ttlMs: number = HEALTH_CACHE_MS, now: () => number = Date.now) {
  let last: { at: number; value: boolean } | null = null;
  let running: Promise<boolean> | null = null;
  return (check: () => Promise<boolean>): Promise<boolean> => {
    if (last && now() - last.at < ttlMs) return Promise.resolve(last.value);
    running ??= check()
      .catch(() => false)
      .then((value) => {
        last = { at: now(), value };
        return value;
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
}

/** One cheap query handed the signal that cuts it; Supabase answers failures as `{ error }`. */
export type DbProbe = (signal: AbortSignal) => PromiseLike<{ error: unknown }>;

/**
 * True when the probe came back without an error inside `timeoutMs`. A throw, an error or a late
 * answer is false; a late one is also aborted, so a hanging database never holds the request open.
 */
export async function dbAnswers(probe: DbProbe, timeoutMs: number = HEALTH_DB_TIMEOUT_MS): Promise<boolean> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, timeoutMs);
  });
  const answered = Promise.resolve()
    .then(() => probe(controller.signal))
    .then(
      (answer) => !answer.error,
      () => false,
    );
  try {
    return await Promise.race([answered, late]);
  } finally {
    clearTimeout(timer);
  }
}
