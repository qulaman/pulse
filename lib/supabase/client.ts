"use client";

import { createBrowserClient } from "@supabase/ssr";

import { supabaseFetch } from "@/lib/api/deadline";
import { getPublicEnv } from "@/lib/env.public";
import { SESSION_COOKIE_OPTIONS } from "./cookies";
import type { Database } from "./types";

type BrowserSupabase = ReturnType<typeof createClient>;

function createClient() {
  const env = getPublicEnv();
  // a refresh in the browser rewrites the session cookie: with the server's own options
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    // every call waits a bounded time — 20 s, Storage 75 s — and then fails like any failed request,
    // instead of holding a screen on «загрузка» for as long as the server hangs (D-266)
    global: { fetch: supabaseFetch },
  });
}

let singleton: BrowserSupabase | undefined;

/** Browser Supabase client. One instance per tab keeps a single auth listener. */
export function createBrowserSupabase(): BrowserSupabase {
  singleton ??= createClient();
  return singleton;
}
