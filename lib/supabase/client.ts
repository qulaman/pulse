"use client";

import { createBrowserClient } from "@supabase/ssr";

import { getPublicEnv } from "@/lib/env.public";
import { SESSION_COOKIE_OPTIONS } from "./cookies";
import type { Database } from "./types";

type BrowserSupabase = ReturnType<typeof createClient>;

function createClient() {
  const env = getPublicEnv();
  // a refresh in the browser rewrites the session cookie: with the server's own options
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
  });
}

let singleton: BrowserSupabase | undefined;

/** Browser Supabase client. One instance per tab keeps a single auth listener. */
export function createBrowserSupabase(): BrowserSupabase {
  singleton ??= createClient();
  return singleton;
}
