/**
 * The idempotency key of an action (principle 7) is minted when the action is asked for, not per
 * attempt. Two ways to hold it:
 *
 * `requestKey(signature)` — the key of «the same action»: kept until the server has answered
 * «done» (`forgetRequestKey`), so the hook's own retries AND the person's next tap after «не
 * получилось» land on what the first call may already have written. An answer lost on the way
 * back is the case: the row is in, the phone saw an error, and a fresh key would write it twice.
 * A key the server never used costs nothing: the repeat simply runs as the first. A key is «the
 * same action» for `FRESH_MS` after it was last asked for: the same words an hour later are a new
 * action, not the echo of a lost answer.
 *
 * `callKey(variables)` — one key per `mutate()` call, shared by its retries only (the mutation
 * hands every attempt the same variables object). For toggles, where the same action is asked
 * again on purpose while the first is still on its way.
 */

/** Unanswered keys are few; the cap only keeps a tab open for days from growing. */
const KEEP = 200;
/** How long a repeat is still «the same tap again» — the retries and the person trying once more. */
const FRESH_MS = 10 * 60_000;

const held = new Map<string, { key: string; at: number }>();
const calls = new WeakMap<object, string>();

export function requestKey(signature: string, now = Date.now()): string {
  const kept = held.get(signature);
  const key = kept && now - kept.at < FRESH_MS ? kept.key : crypto.randomUUID();
  // set anew: the freshest signature is the last one out
  held.delete(signature);
  held.set(signature, { key, at: now });
  if (held.size > KEEP) {
    const oldest = held.keys().next().value;
    if (oldest !== undefined) held.delete(oldest);
  }
  return key;
}

/** The server said «done»: the same action asked again is a new one. */
export function forgetRequestKey(signature: string): void {
  held.delete(signature);
}

/** The same for a caller that holds only the key it was handed: the call under it has landed. */
export function spendRequestKey(key: string): void {
  for (const [signature, kept] of held) if (kept.key === key) held.delete(signature);
}

/** Runs a call under the key of its signature and lets the key go once it has landed. */
export async function withRequestKey<T>(signature: string, run: (key: string) => Promise<T>): Promise<T> {
  const data = await run(requestKey(signature));
  forgetRequestKey(signature);
  return data;
}

export function callKey(variables: object): string {
  const kept = calls.get(variables);
  if (kept) return kept;
  const key = crypto.randomUUID();
  calls.set(variables, key);
  return key;
}
