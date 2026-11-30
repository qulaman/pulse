import { after } from "next/server";
import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, rpcFailure, rpcResult } from "@/lib/api/respond";
import { editDiff } from "@/lib/ai/edit-diff";
import { MANAGER_TASKS_ONLY } from "@/lib/ai/manager-scope";
import { EntitySchema, type Entity } from "@/lib/ai/schema";
import { kickDeliveries } from "@/lib/push/send";

/**
 * /confirm hands back what it rendered, so entities still carry the service
 * fields postprocess() added. They are stripped here — the RPC contract is the
 * parser schema, nothing else.
 */
const SERVICE_FIELDS = new Set(["assignee", "participants", "blocked"]);

const IncomingEntity = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) => !SERVICE_FIELDS.has(key)),
  );
}, EntitySchema);

const BodySchema = z.strictObject({
  client_request_id: z.uuid(),
  source: z.enum(["voice", "typed", "shared"]),
  audio_path: z.string().nullable().optional(), // typed input has no recording
  transcript: z.string(),
  parsed_entities: z.array(IncomingEntity),
  confirmed_entities: z.array(IncomingEntity),
  force_now: z.boolean().optional(),
  inbox_id: z.uuid().optional(),
  note_id: z.uuid().optional(),
});

/** The director's batch, and a head's — tasks for the people of the branch only (D-222). */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director", "manager"],
  async ({ req, body }) => {
    const parsed = body.parsed_entities as Entity[];
    const confirmed = body.confirmed_entities as Entity[];
    // The edit ratio metric of the pilot and the evals loop (D-35, AI.md §10).
    const { was_edited, edit_fields } = editDiff(parsed, confirmed);

    // User's own client: confirm_voice_batch checks the role, the kinds and the branch itself.
    const supabase = await userSupabase(req);

    // A task only for somebody who still works here (D-142): the pickers never offer a dismissed
    // person, but a reissue of an old task or a stale screen could — and the batch took it.
    const assignees = [
      ...new Set(
        confirmed
          .filter((entity) => entity.kind === "task" || entity.kind === "recurrence")
          .map((entity) => (entity as { assignee_id?: unknown }).assignee_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];
    if (assignees.length > 0) {
      const { data: people, error: peopleError } = await supabase.from("profiles").select("id, is_active").in("id", assignees);
      if (peopleError) throw new Error(`profiles check failed: ${peopleError.message}`);
      const working = new Set((people ?? []).filter((person) => person.is_active).map((person) => person.id));
      if (assignees.some((id) => !working.has(id))) {
        return apiError(400, "assignee_inactive", "Этот сотрудник больше не работает — выберите другого");
      }
    }

    const { data, error } = await supabase.rpc("confirm_voice_batch", {
      payload: {
        source: body.source,
        audio_path: body.audio_path ?? null,
        transcript: body.transcript,
        confirmed_entities: confirmed,
        was_edited,
        edit_fields,
        force_now: body.force_now ?? false,
        inbox_id: body.inbox_id ?? null,
        note_id: body.note_id ?? null,
      },
      client_request_id: body.client_request_id,
    });

    if (error) {
      return rpcFailure(
        error,
        {
          assignee_required: [400, "Не понял, кому задача — выберите исполнителя"],
          assignee_inactive: [400, "Этот сотрудник больше не работает — выберите другого"],
          event_time_required: [400, "Не понял, когда мероприятие — выберите время"],
          // D-222, a head's batch; `forbidden_kind` before `forbidden`: the first word found wins
          forbidden_kind: [403, MANAGER_TASKS_ONLY],
          not_your_person: [403, "Этот человек не в вашем отделе"],
          no_department: [403, "У вас пока нет отдела — задачи выдаёт директор"],
          forbidden: NO_ACCESS,
        },
        "confirm_voice_batch",
      );
    }

    const { result, duplicate } = rpcResult(data);
    // «отправить сейчас» is the whole batch (D-129): the outbox holds an announcement for the
    // window like every word to the team, so its pushes are released here, after the batch
    const announcementIds = Array.isArray(result.announcement_ids) ? (result.announcement_ids as string[]) : [];
    if (body.force_now && announcementIds.length > 0) {
      const released = await supabase.rpc("send_announcements_now", { announcement_ids: announcementIds });
      // the batch is saved either way; the announcement then simply waits for the morning
      if (released.error) console.error("send_announcements_now failed:", released.error.message);
    }
    // the triggers queued the pushes; send them once the response is on its way
    after(() => kickDeliveries());
    return apiOk({ result, duplicate });
  },
  BodySchema,
);
