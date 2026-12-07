import type { SupabaseClient } from "@supabase/supabase-js";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { folderOwner } from "@/lib/files/folder";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/types";

const TTL_SECONDS = 600;

/** Links followed up from a task that carries somebody else's recording: a head under a head under the director. */
const MAX_HANDOFFS = 8;

type HandoffLink = { author_id: string; delegated_from: string | null; parent_task_id: string | null; source_audio_path: string | null };

/**
 * A task that came from another one carries its recording, so the person it went to hears what
 * was said: a subtask a head passed down (`delegated_from`, D-223) and the copy «Передать» makes
 * for a new person (`parent_task_id`, D-128) — written by whoever moved the task, who need not be
 * the one who spoke. The caller must see such a row (RLS, the caller's own client); each link up
 * is of the caller's company and holds the same path, and the link at the top was written by the
 * recording's author. Both links are made only by somebody who runs or holds the task above
 * (20261129110000_department_tasks.sql) — somebody who may hear the recording himself — and a row
 * pointing at a colleague's file still opens nothing.
 */
async function heardDownTheBranch(
  caller: SupabaseClient<Database>,
  path: string,
  owner: string,
  companyId: string,
): Promise<boolean> {
  const { data: rows, error } = await caller
    .from("tasks")
    .select("delegated_from, parent_task_id")
    .eq("source_audio_path", path)
    .or("delegated_from.not.is.null,parent_task_id.not.is.null")
    .limit(5);
  if (error) throw new Error(`audio-url handed task lookup failed: ${error.message}`);
  if (!rows || rows.length === 0) return false;

  const service = createServiceSupabase();
  // the service client reads past RLS: every link is asked by id and the caller's company (principle 6)
  const linkOf = async (id: string): Promise<HandoffLink | null> => {
    const { data, error: linkError } = await service
      .from("tasks")
      .select("author_id, delegated_from, parent_task_id, source_audio_path")
      .eq("id", id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (linkError) throw new Error(`audio-url parent lookup failed: ${linkError.message}`);
    return data;
  };

  for (const row of rows) {
    let up: string | null = row.delegated_from ?? row.parent_task_id;
    for (let link = 0; up && link < MAX_HANDOFFS; link += 1) {
      const above = await linkOf(up);
      if (!above || above.source_audio_path !== path) break;
      if (above.author_id === owner) return true;
      up = above.delegated_from ?? above.parent_task_id;
    }
  }
  return false;
}

/**
 * Signed URL for the original recording behind a row (принцип 5: the audio is reachable
 * by the person it was said to, and by whoever said it). Who may listen is decided by
 * RLS: every lookup runs as the caller, so only someone who sees a row holding this
 * recording gets one back — the service client then signs the object. The row counts only
 * when its author said the recording — the path lies in the author's own folder: rows are
 * their authors' writing, and one pointing at a colleague's file must not get it signed.
 */
export const GET = withAuth("any", async ({ req, profile }) => {
  const path = new URL(req.url).searchParams.get("path");
  if (!path) return apiError(400, "validation_error", "Неверный запрос");

  // Objects live at {company_id}/{user_id}/{uuid}.{ext} — never cross a company, and never a
  // path the URL could fold out of the bucket (lib/files/folder.ts)
  const owner = folderOwner(path, profile.companyId);
  if (!owner) {
    return apiError(403, "forbidden", "Нет доступа");
  }

  const supabase = await userSupabase(req);
  // the rows a recording can stand behind, most common first: a task (its director and
  // participants), an announcement (Эфир is company-wide), a note — also a point or a
  // sub-point of a board — (its author only, D-75 §3, D-121), a calendar event (whoever
  // sees the event). Each is asked for a row by the folder's owner: a row by somebody
  // else holding the same path must not hide the author's own from the lookup.
  const lookups = [
    () => supabase.from("tasks").select("author:author_id").eq("source_audio_path", path).eq("author_id", owner).limit(1).maybeSingle(),
    () => supabase.from("announcements").select("author:author_id").eq("audio_path", path).eq("author_id", owner).limit(1).maybeSingle(),
    () => supabase.from("notes").select("author:user_id").eq("audio_path", path).eq("user_id", owner).limit(1).maybeSingle(),
    // a meeting's recording is the whole phrase its director said — other orders and notes too. It
    // goes to whoever said it, to a director, and to a person the director put on the meeting
    // himself: a seat a secretary gave (`added_by`, D-256) opens the meeting, never his voice — and
    // she reads his meetings without a seat at all
    () =>
      profile.userId === owner || profile.role === "director"
        ? supabase.from("events").select("author:author_id").eq("audio_path", path).eq("author_id", owner).limit(1).maybeSingle()
        : supabase
            .from("events")
            .select("author:author_id, event_participants!inner(user_id)")
            .eq("audio_path", path)
            .eq("author_id", owner)
            .eq("event_participants.user_id", profile.userId)
            .is("event_participants.added_by", null)
            .limit(1)
            .maybeSingle(),
  ];
  let seen = false;
  for (const lookup of lookups) {
    const { data, error } = await lookup();
    if (error) throw new Error(`audio-url lookup failed: ${error.message}`);
    if (data && data.author === owner) {
      seen = true;
      break;
    }
  }
  if (!seen) seen = await heardDownTheBranch(supabase, path, owner, profile.companyId);
  if (!seen) return apiError(403, "forbidden", "Нет доступа");

  const service = createServiceSupabase();
  const signed = await service.storage.from("voice").createSignedUrl(path, TTL_SECONDS);
  if (signed.error || !signed.data) {
    console.error("createSignedUrl failed:", signed.error?.message);
    return apiError(502, "audio_url_failed", "Не смог открыть аудио, попробуйте ещё раз");
  }

  return apiOk({ url: signed.data.signedUrl, expires_in: TTL_SECONDS });
});
