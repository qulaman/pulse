/**
 * The company session cookie's options over @supabase/ssr's defaults (path /, SameSite=Lax):
 * `secure` in production, which is https — the browser never sends the session over plain http.
 * `next dev` on http keeps it off, or no sign-in would hold. One cookie, one set of options: the
 * proxy, the server client and the browser client all write it with these.
 */
export const SESSION_COOKIE_OPTIONS = { secure: process.env.NODE_ENV === "production" } as const;
