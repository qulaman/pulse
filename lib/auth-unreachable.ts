/**
 * An Auth answer that says nothing about the session: no network, a gateway or server error, a
 * body the client could not read. `AuthRetryableFetchError` is auth-js's own name for the first
 * two (status 0 or 5xx), `AuthUnknownError` for the third. Shared by `lib/auth.ts` and `proxy.ts`.
 */
export function authUnreachable(error: { name?: string; status?: number }): boolean {
  if (error.name === "AuthRetryableFetchError" || error.name === "AuthUnknownError") return true;
  // an answer without a status says nothing of an outage: it is read as a refusal
  const status = error.status;
  if (status === undefined) return false;
  return status === 0 || status === 429 || status >= 500;
}
