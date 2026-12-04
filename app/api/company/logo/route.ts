import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, INVALID_SETTINGS, NO_ACCESS, rpcFailure } from "@/lib/api/respond";
import { svgLooksSafe } from "@/lib/files/svg";
import { loadCompanySettings } from "@/lib/roster";
import { parseCompanySettings } from "@/lib/settings";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Json } from "@/lib/supabase/types";

const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
/** `{company_id}/logo-{base36}.{ext}` — the one shape this route writes. */
const OWN_LOGO = (companyId: string) => new RegExp(`^${companyId}/logo-[a-z0-9]+\\.(?:png|jpg|webp|svg)$`);

/**
 * Director or secretary (D-104) uploads the company logo (multipart, ≤ 2 MB). The file lands in the public
 * `brand` bucket under the company folder; the public URL goes to settings.brand.logo_url.
 * The body is a form: withAuth without a schema leaves it unread.
 */
export const POST = withAuth(["director", "secretary"], async ({ req, profile }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return apiError(400, "validation_error", "Нет файла");
  const ext = EXT[file.type];
  if (!ext) return apiError(400, "validation_error", "Логотип — PNG, JPEG, WebP или SVG");
  if (file.size > MAX_BYTES) return apiError(400, "validation_error", "Логотип не больше 2 МБ");

  const bytes = await file.arrayBuffer();
  // the bucket is public: an SVG opened by its URL is a page of our Storage origin, so one that
  // could run, navigate or load from elsewhere is refused (lib/files/svg.ts)
  if (ext === "svg" && !svgLooksSafe(new TextDecoder().decode(bytes))) {
    return apiError(400, "validation_error", "В логотипе SVG есть скрипт или внешние ссылки — сохраните его как PNG");
  }

  const service = createServiceSupabase();
  const path = `${profile.companyId}/logo-${Date.now().toString(36)}.${ext}`;
  const upload = await service.storage.from("brand").upload(path, bytes, {
    contentType: file.type,
    upsert: true,
    cacheControl: "3600",
  });
  if (upload.error) {
    console.error("logo upload failed:", upload.error.message);
    return apiError(502, "upload_failed", "Не удалось загрузить логотип, попробуйте ещё раз");
  }
  const { data: pub } = service.storage.from("brand").getPublicUrl(path);

  // the brand section through the settings merge, as the company card writes it: only this
  // section is written, so a save made on another screen meanwhile is not carried away
  const current = parseCompanySettings(await loadCompanySettings(profile.companyId));
  const previous = current.brand.logo_url;
  const supabase = await userSupabase(req);
  const { error } = await supabase.rpc("update_company_settings", { patch: { brand: { ...current.brand, logo_url: pub.publicUrl } } as Json });
  if (error) return rpcFailure(error, { forbidden: NO_ACCESS, invalid_settings: INVALID_SETTINGS }, "update_company_settings");

  // the old file is not needed any more — but the URL in settings is the company's own writing
  // (the settings RPC takes any string), so only a logo of this company's folder is removed
  const oldPath = previous?.split("/brand/")[1];
  if (oldPath && oldPath !== path && OWN_LOGO(profile.companyId).test(oldPath)) {
    await service.storage.from("brand").remove([oldPath]).catch(() => undefined);
  }

  return apiOk({ logo_url: pub.publicUrl });
});
