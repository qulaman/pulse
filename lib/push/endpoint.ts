/**
 * Where a push may go (D-114): the endpoint of a browser's own push service, over https on the
 * default port — Chromium browsers (FCM), Firefox (Mozilla), Safari and the iPhone home-screen
 * app (Apple), Edge on Windows (WNS). The subscribe route refuses any other address, the worker
 * sends to no other, and the database holds the same list as a CHECK on `push_subscriptions`.
 *
 * Pure: the route, the worker and the vitest suite share it.
 */

const HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);
const HOST_SUFFIXES = [".push.apple.com", ".notify.windows.com"];

/** At most this many devices a person receives on: a new one past it pushes the oldest out. */
export const MAX_DEVICES_PER_PERSON = 10;

/**
 * The address as the database's CHECK reads it (`push_subscriptions_endpoint_service`, D-255): the
 * same characters, so a string this file takes the table takes too — `tests/push-endpoint-sql.test.ts`
 * holds the two equal.
 */
export const ENDPOINT_PATTERN =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(\/|$)/i;

/** A browser push service's address: https, no port, no user part, one of the known hosts. */
export function isPushEndpoint(endpoint: string): boolean {
  if (!ENDPOINT_PATTERN.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return false;
  const host = url.hostname.toLowerCase();
  return HOSTS.has(host) || HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * Whom the worker pushes to, per person, from rows ordered newest first: push-service addresses
 * only, and no more than MAX_DEVICES_PER_PERSON — the ones that checked in last.
 */
export function targetsByPerson<T extends { user_id: string; endpoint: string }>(subs: readonly T[]): Map<string, T[]> {
  const byPerson = new Map<string, T[]>();
  for (const sub of subs) {
    if (!isPushEndpoint(sub.endpoint)) continue;
    const list = byPerson.get(sub.user_id) ?? [];
    if (list.length >= MAX_DEVICES_PER_PERSON) continue;
    list.push(sub);
    byPerson.set(sub.user_id, list);
  }
  return byPerson;
}
