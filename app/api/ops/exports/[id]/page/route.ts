import { apiError, apiOk } from "@/lib/api/respond";
import { OpsRpcError } from "@/lib/ops/guard";
import type { ExportTablePage } from "@/lib/ops/export";
import { withOps } from "@/lib/ops/handler";
import type { Json } from "@/lib/supabase/types";

const PAGE = 500;
/** A primary key of a few columns, as the base handed it back. */
const AFTER_MAX = 2000;

/** The key the previous page ended on: a flat object of strings and numbers, or nothing. */
function parseAfter(raw: string | null): { ok: true; after: Json | null } | { ok: false } {
  if (raw === null) return { ok: true, after: null };
  if (raw.length > AFTER_MAX) return { ok: false };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ok: false };
  const entries = Object.values(value as Record<string, unknown>);
  if (entries.length === 0 || entries.some((v) => typeof v !== "string" && typeof v !== "number")) return { ok: false };
  return { ok: true, after: value as Json };
}

/**
 * One page of one table, past the primary key the previous page ended on (`after`); the white list
 * and the 30 minutes are the base's.
 */
export const GET = withOps({ gate: "operator" }, async ({ req, service, params }) => {
  const query = new URL(req.url).searchParams;
  const table = query.get("table") ?? "";
  const after = parseAfter(query.get("after"));
  if (!/^[a-z_]{1,63}$/.test(table) || !after.ok) {
    return apiError(400, "validation_error", "Неверный запрос");
  }

  // the keyed form of ops_export_page (20261204130000_audit_fixes.sql); its offset form is older
  const { data, error } = await service.rpc("ops_export_page", {
    p_export: params.id,
    p_table: table,
    p_after: after.after,
    p_limit: PAGE,
  });
  if (error) throw new OpsRpcError(error.message, error.code ?? null);
  const page = data as unknown as { rows: unknown[]; after: Json | null };
  return apiOk({
    rows: page.rows,
    done: page.rows.length < PAGE,
    after: page.after === null ? null : JSON.stringify(page.after),
  } satisfies ExportTablePage);
});
