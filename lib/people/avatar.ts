import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/types";

/** The bucket of the cards' photos (migration 20261104120000_person_contact). */
export const AVATAR_BUCKET = "avatars";

const EDGE = 512;
const QUALITY = 0.85;
/** A portrait is cut nearer its top: a face is rarely in the very middle of a tall photo. */
const PORTRAIT_FOCUS = 0.3;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FILE = new RegExp(`^(${UUID})/(${UUID})\\.jpg$`);
const PUBLIC_PREFIX = `/storage/v1/object/public/${AVATAR_BUCKET}/`;

/** `{company}/{key}.jpg`: the key is random, fixed when the photo is chosen, so a retry lands on the same file. */
export function avatarPath(companyId: string, key: string): string {
  return `${companyId}/${key}.jpg`;
}

/** The path is a photo of this company, in the shape the client uploads. */
export function avatarPathFits(path: string, companyId: string): boolean {
  return FILE.exec(path)?.[1] === companyId;
}

/**
 * The path of a stored photo from the URL on the card, for removing the file behind it; null —
 * not a file of this company's folder (no photo, or a URL from elsewhere): nothing to remove.
 */
export function avatarPathOf(url: string | null | undefined, companyId: string): string | null {
  if (!url) return null;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  if (!pathname.startsWith(PUBLIC_PREFIX)) return null;
  const path = pathname.slice(PUBLIC_PREFIX.length);
  return avatarPathFits(path, companyId) ? path : null;
}

/**
 * Whether a card's address names this stored file, in any spelling of it: a query, a fragment or an
 * escaped letter still shows the same picture. Generous on purpose — «shown elsewhere» only ever
 * keeps a file or refuses a claim, it never removes or gives anything.
 */
function showsFile(url: string | null, path: string): boolean {
  if (!url) return false;
  let text = url;
  try {
    text = decodeURIComponent(url);
  } catch {
    // a broken escape: the raw text is all there is to compare
  }
  return text.includes(path);
}

/**
 * The file a card's previous photo may take with it when the photo changes or goes (D-229): a file of
 * this company's folder in the avatars bucket whose address is exactly the one the server builds for
 * it — no other host or bucket, no query, fragment or dot segments — and that no other card of the
 * company shows. The path does not carry the person, so «nobody else shows it» is what makes the
 * file this card's. `otherCards` — the photo addresses of the company's other cards. null — leave
 * the storage alone.
 */
export function removableAvatarPath(
  url: string | null | undefined,
  companyId: string,
  publicUrlOf: (path: string) => string,
  otherCards: readonly (string | null)[],
): string | null {
  const path = avatarPathOf(url, companyId);
  if (!path || url !== publicUrlOf(path)) return null;
  return otherCards.some((other) => showsFile(other, path)) ? null : path;
}

/** How long an uploaded photo waits for its card: the form puts it on right after the upload. */
export const AVATAR_CLAIM_MS = 24 * 60 * 60 * 1000;

/**
 * Whether an uploaded file may become a card's photo (D-229): only a file nobody's card shows yet,
 * uploaded a short while ago — a card never takes over a picture another card shows. `uploadedAt`:
 * the time the store gives for the file, null — the store has no such file, undefined — the store
 * could not say (then the other cards decide alone).
 */
export function claimAvatar(
  path: string,
  otherCards: readonly (string | null)[],
  uploadedAt: string | null | undefined,
  now: number,
): "ok" | "taken" | "stale" | "missing" {
  if (otherCards.some((other) => showsFile(other, path))) return "taken";
  if (uploadedAt === null) return "missing";
  if (uploadedAt === undefined) return "ok";
  const at = Date.parse(uploadedAt);
  return Number.isNaN(at) || now - at > AVATAR_CLAIM_MS ? "stale" : "ok";
}

/** One read of the cards' photos; the answer of a read is cut at the store's row limit, so the list is read page by page. */
const PHOTO_PAGE = 1000;

/**
 * The photo addresses of the company's other cards, read under the service role and bound to the
 * company (principle 6); null — the read failed, and the caller then touches nothing. Read to the
 * end, page by page: a list cut off at the row limit would read as «nobody shows this file». Not
 * narrowed by the file in the query — an address may spell the same file another way (`showsFile`).
 */
export async function loadOtherCardPhotos(
  service: SupabaseClient<Database>,
  companyId: string,
  exceptId: string,
): Promise<(string | null)[] | null> {
  const photos: (string | null)[] = [];
  for (let from = 0; ; from += PHOTO_PAGE) {
    const { data, error } = await service
      .from("profiles")
      .select("avatar_url")
      .eq("company_id", companyId)
      .neq("id", exceptId)
      .not("avatar_url", "is", null)
      .order("id")
      .range(from, from + PHOTO_PAGE - 1);
    if (error) {
      console.error("card photos read failed:", error.message);
      return null;
    }
    for (const row of data ?? []) photos.push(row.avatar_url);
    if ((data?.length ?? 0) < PHOTO_PAGE) return photos;
  }
}

/** The largest square of the picture, whole on the short side; a tall one keeps its upper part. */
export function squareCrop(width: number, height: number): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return {
    sx: Math.round((width - side) / 2),
    sy: Math.round((height - side) * PORTRAIT_FOCUS),
    side,
  };
}

/**
 * A chosen picture as the card keeps it: a square of at most 512 px, JPEG, and the same as an
 * address for the form's preview. Runs in the browser; throws when it cannot read the file (a
 * HEIC on a desktop, for instance) — the original never leaves the machine. Transparency lands
 * on white, JPEG has none.
 */
export async function squarePhoto(file: Blob): Promise<{ blob: Blob; preview: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { sx, sy, side } = squareCrop(bitmap.width, bitmap.height);
  const edge = Math.min(EDGE, side);
  const canvas = document.createElement("canvas");
  canvas.width = edge;
  canvas.height = edge;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, edge, edge);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, edge, edge);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  if (!blob) throw new Error("toBlob failed");
  return { blob, preview: canvas.toDataURL("image/jpeg", QUALITY) };
}
