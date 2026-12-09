import { z } from "zod";

import { withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import type { SessionProfile } from "@/lib/auth";
import { issueLoginCode, signInLink } from "@/lib/login-code/server";
import { canIssueCode } from "@/lib/people/access";
import { createServiceSupabase } from "@/lib/supabase/service";

const BodySchema = z.strictObject({
  client_request_id: z.guid().optional(),
});

type Target = { id: string; role: SessionProfile["role"]; company_id: string; is_active: boolean; full_name: string };

/**
 * Who may hand a sign-in code to whom (D-135 §1), a person of their own company only, by
 * `canIssueCode`: anyone to themselves («Войти на другом устройстве»), the director to anybody —
 * another director too (his password, email and sessions stay his, `canResetLogin`), the
 * secretary to anyone but a director.
 */
type Loaded =
  | { ok: false; error: Response }
  | { ok: true; service: ReturnType<typeof createServiceSupabase>; target: Target; company: { name: string; slug: string | null } };

async function loadTarget(profile: SessionProfile, rawId: string | undefined): Promise<Loaded> {
  const id = z.guid().safeParse(rawId); // guid: seed ids are not RFC-4122
  if (!id.success) return { ok: false, error: apiError(404, "not_found", "Сотрудник не найден") };

  const service = createServiceSupabase();
  const { data: target } = await service
    .from("profiles")
    .select("id, role, company_id, is_active, full_name")
    .eq("id", id.data)
    .maybeSingle<Target>();

  if (!target || target.company_id !== profile.companyId) {
    return { ok: false, error: apiError(404, "not_found", "Сотрудник не найден") };
  }
  if (!canIssueCode({ id: profile.userId, role: profile.role }, target)) {
    // the screens ask only where the rule allows: this is a secretary about a director, or a hand-made request
    const words = target.role === "director" ? "Код директору выдаёт директор" : "Код входа выдают директор и секретарь";
    return { ok: false, error: apiError(403, "forbidden", words) };
  }

  const { data: company } = await service.from("companies").select("name, slug").eq("id", target.company_id).maybeSingle();
  return { ok: true, service, target, company: { name: company?.name ?? "", slug: company?.slug ?? null } };
}

const ISSUE_ERRORS: Record<string, [number, string]> = {
  duplicate: [409, "Код уже выдан — он на экране"],
  inactive: [409, "Человек отключён — сначала «Работает в компании», потом код"],
  not_found: [404, "Сотрудник не найден"],
  too_many_codes: [429, "В компании слишком много невведённых кодов — новые, когда их введут или они сгорят"],
};

/**
 * A fresh code (D-135): the previous open one of the person stops working. The code itself
 * is in this answer only — the base keeps an HMAC — so a closed sheet cannot show it again.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  "any",
  async ({ req, profile, body, params }) => {
    const loaded = await loadTarget(profile, params.id);
    if (!loaded.ok) return loaded.error;
    const { service, target, company } = loaded;
    if (!target.is_active) return apiError(ISSUE_ERRORS.inactive[0], "inactive", ISSUE_ERRORS.inactive[1]);

    const issued = await issueLoginCode(service, { userId: target.id, issuedBy: profile.userId, requestId: body?.client_request_id });
    if (!issued.ok) {
      const known = ISSUE_ERRORS[issued.message];
      if (known) return apiError(known[0], issued.message, known[1]);
      if (issued.message !== "issue_failed") console.error("issue_login_code failed:", issued.message);
      return apiError(502, "issue_failed", "Не получилось выдать код — можно ещё раз");
    }
    return apiOk(
      {
        code: issued.code,
        expires_at: issued.expires_at,
        link: signInLink(req, company.slug),
        company: company.name,
        name: target.full_name,
      },
      201,
    );
  },
  BodySchema,
);

export type LoginCodeState = "none" | "open" | "used" | "expired" | "cancelled";

/**
 * The last code of the person, for the sheet that waits for the sign-in and for the card:
 * «ждёт входа до 14:35» → «вошёл с iPhone в 14:23». Never the code — it is not kept.
 */
export const GET = withAuth("any", async ({ req, profile, params }) => {
  const loaded = await loadTarget(profile, params.id);
  if (!loaded.ok) return loaded.error;
  const { service, target, company } = loaded;

  const { data: last } = await service
    .from("login_codes")
    .select("issued_at, expires_at, used_at, cancelled_at, used_device, issued_by")
    .eq("user_id", target.id)
    .order("issued_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // a code from the developers' console has no issuer among the people (D-157)
  let issuer: string | null = null;
  if (last?.issued_by) {
    // service role: only a person of the caller's company is named (principle 6)
    const { data } = await service.from("profiles").select("full_name").eq("id", last.issued_by).eq("company_id", profile.companyId).maybeSingle();
    issuer = data?.full_name ?? null;
  }

  const state: LoginCodeState = !last
    ? "none"
    : last.used_at
      ? "used"
      : last.cancelled_at
        ? "cancelled"
        : new Date(last.expires_at).getTime() <= Date.now()
          ? "expired"
          : "open";

  return apiOk({
    state,
    issued_at: last?.issued_at ?? null,
    expires_at: last?.expires_at ?? null,
    used_at: last?.used_at ?? null,
    device: last?.used_device ?? null,
    issued_by: issuer,
    link: signInLink(req, company.slug),
    company: company.name,
  });
});
