import { after } from "next/server";
import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, rpcFailure } from "@/lib/api/respond";
import { DAILY_REPORT_RPC, type RemindDailyReportResult } from "@/lib/daily-report/types";
import { todayYmd } from "@/lib/datetime/calendar";
import { kickDeliveries } from "@/lib/push/send";
import { rpcJson } from "@/lib/supabase/rpc";

const BodySchema = z.strictObject({
  user_ids: z.array(z.guid()).min(1).max(100), // guid: seed ids are not RFC-4122
  client_request_id: z.uuid(),
  /** The Aqtobe day of the tap: a tap kept in the outbox overnight is not a reminder about the next day. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/**
 * «Напомнить» on «Отчёты» (D-183): a «Директор ждёт отчёт за день» push to the ones who owe today's
 * report — one a person a day, the evening sweep's own included, through the company's delivery
 * window. A head of a department reminds the people of his branch (Q6b; his push names the head).
 * The RPC under the caller's session decides who is reminded and why the rest are not (`skipped` —
 * somebody outside the head's branch among them), and dedupes a replay by `client_request_id`
 * (принцип 7); the route only kicks the queue so the push leaves now rather than at the next sweep.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director", "manager"],
  async ({ req, body }) => {
    // the RPC reminds about today; a tap from another day (replayed late) is refused, not re-aimed
    if (body.date && body.date !== todayYmd()) {
      return apiError(409, "stale_day", "Тот день уже прошёл — напоминание не отправил");
    }
    const supabase = await userSupabase(req);
    const { data: result, error } = await rpcJson<(RemindDailyReportResult & { duplicate?: boolean }) | null>(
      supabase.rpc(DAILY_REPORT_RPC.remind, { p_user_ids: body.user_ids, client_request_id: body.client_request_id }),
    );

    if (error) {
      const refusals = {
        forbidden: [403, "Напоминать может директор или руководитель отдела"],
        bad_request: [400, "Выберите от одного до ста человек"],
      } as const;
      return rpcFailure(error, refusals, "remind_daily_report");
    }

    // a replay queued nothing new; a held push (night) waits for the window in the queue anyway
    if (!result?.duplicate && result?.reminded?.length) after(() => kickDeliveries());
    return apiOk(result ?? {});
  },
  BodySchema,
);
