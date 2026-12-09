import { NextResponse } from "next/server";

import pkg from "@/package.json" with { type: "json" };
import { dbAnswers, rememberedFor } from "@/lib/api/health";
import { createServiceSupabase } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

/** One probe per 5 s per server instance, its answer kept — a success and a failure alike. */
const remembered = rememberedFor();

/** One cheap query: a HEAD of one row, so nothing of any company leaves here. */
async function probeDb(): Promise<boolean> {
  const db = await dbAnswers((signal) =>
    createServiceSupabase().from("companies").select("id", { head: true }).limit(1).abortSignal(signal),
  );
  if (!db) console.error("health: the database did not answer");
  return db;
}

/**
 * Liveness probe for an outside watcher: the deployment is up AND the database answers one cheap
 * query within 3 s. A dead database is 503, so a watcher on this address sees the commonest
 * outage. The address is public: the answer is kept 5 s, so asking it often never loads the base.
 */
export async function GET() {
  const db = await remembered(probeDb);
  return NextResponse.json(
    { ok: db, db, version: pkg.version, time: new Date().toISOString() },
    { status: db ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
