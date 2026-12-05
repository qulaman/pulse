import { z } from "zod";

import { withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { createServiceSupabase } from "@/lib/supabase/service";

const BodySchema = z.strictObject({
  ext: z.enum(["jpg", "png", "webp"]),
  client_request_id: z.uuid(),
});

/**
 * Signed upload URL for a report photo: the phone pushes the file straight into
 * the `photos` bucket, the Vercel body limit never participates (G.8).
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  "any",
  async ({ profile, body }) => {
    // the wall only shows (principle 10): it uploads nothing
    if (profile.role === "tv") return apiError(403, "forbidden", "Нет доступа");
    const path = `${profile.companyId}/${profile.userId}/${body.client_request_id}.${body.ext}`;
    const { data, error } = await createServiceSupabase().storage.from("photos").createSignedUploadUrl(path);
    // the object of this key is there already: an earlier upload of the same photo landed and
    // its answer was lost — the replay of a kept photo goes on to the message (D-130)
    if (error && /already exists/i.test(error.message)) {
      return apiOk({ path, signed_url: "", token: "", stored: true });
    }
    if (error || !data) {
      console.error("photo upload url failed:", error?.message);
      return apiError(502, "upload_url_failed", "Не удалось начать загрузку, попробуйте ещё раз");
    }
    return apiOk({ path, signed_url: data.signedUrl, token: data.token });
  },
  BodySchema,
);
