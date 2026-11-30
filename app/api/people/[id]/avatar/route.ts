import { z } from "zod";

import { PERSON_ID, userSupabase, withAuth, type HandlerContext } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { canEditPerson } from "@/lib/people/access";
import { AVATAR_BUCKET, avatarPathFits, avatarPathOf, removableAvatarPath } from "@/lib/people/avatar";
import { createServiceSupabase } from "@/lib/supabase/service";

const PutSchema = z.strictObject({
  /** `{company_id}/{key}.jpg`, already uploaded by the client (the bucket's insert policy). */
  path: z.string().min(1).max(120),
});

/**
 * Whether the person is one of the head's (D-229): `subordinates()` under the head's own token — the
 * rule the database applies to the card itself — never a list the client sent.
 */
async function isHeadsPerson<T>(ctx: HandlerContext<T>, personId: string): Promise<boolean> {
  const supabase = await userSupabase(ctx.req);
  const { data, error } = await supabase.rpc("subordinates", { mgr: ctx.profile.userId });
  if (error) throw new Error(`subordinates read failed: ${error.message}`);
  return (data ?? []).includes(personId);
}

/**
 * The card when the caller may change it (D-104): the director, the secretary, and a head of a
 * department for the people of the branch (D-229). A card of another company is simply not found —
 * the read runs under the service role, so it is narrowed to the caller's company here (principle 6).
 */
async function loadCard<T>(ctx: HandlerContext<T>): Promise<{ id: string; avatar_url: string | null } | Response> {
  const { profile, params } = ctx;
  const { data, error } = await createServiceSupabase()
    .from("profiles")
    .select("id, role, avatar_url")
    .eq("id", params.id)
    .eq("company_id", profile.companyId)
    .maybeSingle();
  if (error) throw new Error(`profile read failed: ${error.message}`);
  if (!data) return apiError(404, "not_found", "Сотрудник не найден");
  if (profile.role === "manager") {
    if (!(await isHeadsPerson(ctx, data.id))) return apiError(403, "forbidden", "Этот человек не в вашем отделе");
  } else if (!canEditPerson({ id: profile.userId, role: profile.role }, data)) {
    return apiError(403, "forbidden", "Карточку директора меняет только директор");
  }
  return data;
}

/**
 * The new URL on the card — always the one this route built from the uploaded path, never an address
 * from the request. The director and the secretary write under their own rights: RLS and the guard
 * say the last word. A head may not write `avatar_url` at all (D-229): the route writes it for him
 * under the service role, after `loadCard` found the card in his company and among his people.
 */
async function writeUrl<T>(ctx: HandlerContext<T>, id: string, url: string | null): Promise<Response | null> {
  const supabase = ctx.profile.role === "manager" ? createServiceSupabase() : await userSupabase(ctx.req);
  const { data, error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", id).eq("company_id", ctx.profile.companyId).select("id");
  if (error) {
    console.error("avatar_url update failed:", error.message);
    return apiError(502, "update_failed", "Не получилось сохранить фото, попробуйте ещё раз");
  }
  return data?.length ? null : apiError(403, "forbidden", "Эту карточку менять нельзя");
}

/**
 * The file that stopped being this card's photo. The client cannot remove it: Storage asks for a
 * select policy to delete, and the bucket has none so that it cannot be listed. Only the card's own
 * file goes (`removableAvatarPath`): this company's folder, the address exactly as the server builds
 * it, and no other card of the company showing it — a card pointed at a colleague's photo never takes
 * that photo away. A file left behind harms nobody — logged.
 */
async function dropFile(cardId: string, url: string | null, keep: string | null, companyId: string) {
  const candidate = avatarPathOf(url, companyId);
  if (!candidate || candidate === keep) return;
  const service = createServiceSupabase();
  const { data: others, error: othersError } = await service
    .from("profiles")
    .select("avatar_url")
    .eq("company_id", companyId)
    .neq("id", cardId)
    .like("avatar_url", `%${candidate}%`);
  if (othersError) {
    console.error("avatar owners read failed:", othersError.message);
    return;
  }
  const bucket = service.storage.from(AVATAR_BUCKET);
  const path = removableAvatarPath(
    url,
    companyId,
    (p) => bucket.getPublicUrl(p).data.publicUrl,
    (others ?? []).map((row) => row.avatar_url),
  );
  if (!path) return;
  const { error } = await bucket.remove([path]);
  if (error) console.error("old avatar remove failed:", error.message);
}

/**
 * Puts an uploaded photo on the card; the previous file goes. Idempotent: the same path again
 * changes nothing, and it is the path that the client fixed when the photo was chosen.
 */
export const PUT = withAuth<z.infer<typeof PutSchema>>(
  ["director", "secretary", "manager"],
  async (ctx) => {
    const card = await loadCard(ctx);
    if (card instanceof Response) return card;
    const { path } = ctx.body;
    if (!avatarPathFits(path, ctx.profile.companyId)) return apiError(400, "validation_error", "Неверный запрос");

    const url = createServiceSupabase().storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
    const refused = await writeUrl(ctx, card.id, url);
    if (refused) return refused;
    await dropFile(card.id, card.avatar_url, path, ctx.profile.companyId);
    return apiOk({ avatar_url: url });
  },
  PutSchema,
  { id: PERSON_ID },
);

/** Takes the photo off the card and removes the file. Idempotent: no photo — nothing to do. */
export const DELETE = withAuth(
  ["director", "secretary", "manager"],
  async (ctx) => {
    const card = await loadCard(ctx);
    if (card instanceof Response) return card;
    if (card.avatar_url) {
      const refused = await writeUrl(ctx, card.id, null);
      if (refused) return refused;
      await dropFile(card.id, card.avatar_url, null, ctx.profile.companyId);
    }
    return apiOk({ avatar_url: null });
  },
  undefined,
  { id: PERSON_ID },
);
