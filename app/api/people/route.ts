import { z } from "zod";

import { withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { assignableRoles } from "@/lib/people/access";
import { suggestAliases } from "@/lib/people/aliases";
import { syntheticEmail } from "@/lib/people/email";
import { hasDepartment, noDepartmentWords } from "@/lib/people/org";
import { cleanPhone, phoneLooksRight } from "@/lib/people/phone";
import { loadRoster } from "@/lib/roster";
import { createServiceSupabase } from "@/lib/supabase/service";

const BodySchema = z.strictObject({
  // both optional (D-135): a person signs in with a one-time code; email + password are
  // for a password login only
  email: z.email().optional(),
  password: z.string().min(6).max(72).optional(),
  full_name: z.string().trim().min(2).max(120),
  role: z.enum(["director", "manager", "employee", "shopkeeper", "secretary", "tv"]),
  position: z.string().trim().max(120).optional(),
  phone: z.string().trim().refine(phoneLooksRight).optional(),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  /** the department the person joins (D-221); whom they answer to follows from it */
  department_id: z.guid().nullable().optional(), // guid: seed ids are not RFC-4122
  /** A list repeats a row whose answer was lost: the same id gets the same card back. */
  client_request_id: z.guid().optional(),
});

/** The card an earlier try of this request made, in this company. */
async function madeBefore(service: ReturnType<typeof createServiceSupabase>, companyId: string, requestId: string | undefined): Promise<string | null> {
  if (!requestId) return null;
  const { data, error } = await service.from("profiles").select("id").eq("company_id", companyId).eq("client_request_id", requestId).maybeSingle();
  if (error) throw new Error(`request lookup failed: ${error.message}`);
  return data?.id ?? null;
}

/**
 * Director or secretary (D-104) creates a login + profile in one go — the secretary never
 * a director (the role picker's rule, lib/people/access.ts). Auth user via the admin API
 * (service role), profile insert right after; if the profile fails, the auth user is
 * removed again so a retry with the same email does not hit "already registered".
 * Without an email the person gets a service address on `.invalid` and a password nobody
 * knows: the way in is a one-time code from the card (D-135).
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director", "secretary"],
  async ({ profile, body }) => {
    // a head is whoever heads a department (R13, D-229): the role comes with «Структура», never by hand —
    // asked first, so the secretary hears the same words as the director
    if (body.role === "manager") {
      return apiError(409, "role_by_structure", "Руководителя назначают в «Структуре»");
    }
    if (!assignableRoles(profile.role, null).includes(body.role)) {
      return apiError(403, "forbidden", "Директора добавляет только директор");
    }
    // the director, the secretary and the wall stand outside the departments (D-236): said, not dropped
    if (body.department_id && !hasDepartment(body.role)) {
      return apiError(400, "validation_error", noDepartmentWords(body.role));
    }
    const service = createServiceSupabase();

    const earlier = await madeBefore(service, profile.companyId, body.client_request_id);
    if (earlier) return apiOk({ id: earlier, aliases: [], namesakes: [] });

    // the insert below runs under the service role: a department from the body must be one of
    // this company, or the card would point into another one (principle 6)
    if (body.department_id) {
      const { data: department, error } = await service
        .from("departments")
        .select("id")
        .eq("id", body.department_id)
        .eq("company_id", profile.companyId)
        .maybeSingle();
      if (error) throw new Error(`department lookup failed: ${error.message}`);
      if (!department) return apiError(400, "validation_error", "Отдел не найден");
    }

    const created = await service.auth.admin.createUser({
      email: body.email ?? syntheticEmail(),
      // two random UUIDs: 72 characters, bcrypt's limit — a password no one has
      password: body.password ?? `${globalThis.crypto.randomUUID()}${globalThis.crypto.randomUUID()}`,
      email_confirm: true,
      user_metadata: { full_name: body.full_name },
    });
    if (created.error || !created.data.user) {
      const message = created.error?.message ?? "";
      if (/already|exists|registered/i.test(message)) {
        return apiError(409, "email_exists", "Такая почта уже зарегистрирована");
      }
      console.error("createUser failed:", message);
      return apiError(502, "auth_failed", "Не удалось создать вход, попробуйте ещё раз");
    }

    // Spoken forms (D-54): the form usually sends them; an API client may not.
    // A namesake already on the roster gets the initial that now tells the two apart.
    const roster = await loadRoster(profile.companyId);
    const suggestion = suggestAliases(body.full_name, roster);
    const aliases = body.aliases?.length ? body.aliases : suggestion.mine;

    const userId = created.data.user.id;
    const phone = cleanPhone(body.phone ?? "");
    const inserted = await service.from("profiles").insert({
      id: userId,
      company_id: profile.companyId,
      full_name: body.full_name,
      role: body.role,
      position: body.position ?? null,
      aliases,
      ...(body.department_id ? { department_id: body.department_id } : {}),
      client_request_id: body.client_request_id ?? null,
    });

    if (inserted.error) {
      await service.auth.admin.deleteUser(userId).catch(() => undefined);
      // the same request won the race a moment ago: its card is the answer
      const winner = inserted.error.code === "23505" ? await madeBefore(service, profile.companyId, body.client_request_id) : null;
      if (winner) return apiOk({ id: winner, aliases: [], namesakes: [] });
      console.error("profile insert failed:", inserted.error.message);
      return apiError(502, "profile_failed", "Не удалось создать профиль, попробуйте ещё раз");
    }

    // the card stands without it: a phone can be typed again
    if (phone) {
      const saved = await service.from("profile_phones").insert({ user_id: userId, company_id: profile.companyId, phone });
      if (saved.error) console.error("phone insert failed:", saved.error.message);
    }

    for (const other of suggestion.forOthers) {
      const namesake = roster.find((u) => u.full_name === other.full_name);
      if (!namesake) continue;
      const updated = await service
        .from("profiles")
        .update({ aliases: [...namesake.aliases, other.alias] })
        .eq("id", namesake.id)
        // service role: the write stands on the caller's company too, not only on the roster it came from (principle 6)
        .eq("company_id", profile.companyId);
      if (updated.error) console.error("namesake alias update failed:", updated.error.message);
    }

    return apiOk({ id: userId, aliases, namesakes: suggestion.forOthers }, 201);
  },
  BodySchema,
);
