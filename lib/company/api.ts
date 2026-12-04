/**
 * The company's name and brand (D-44) from the browser: the phone's «Название и логотип» and the
 * desk's company card read and change them through `/api/company` and `/api/company/logo`. A
 * change answers with what the server holds now, or with its refusal in its own words — each
 * screen says a failure its own way.
 */

export type CompanyCard = { name: string; brand: { logo_url: string | null; accent: string | null; tagline: string | null } };

/** The server's answer to a change: the value it holds now, or its refusal in its words (null — none given). */
export type CompanyAnswer<T> = { ok: true; value: T } | { ok: false; said: string | null };

async function refusal(res: Response): Promise<{ ok: false; said: string | null }> {
  const body = (await res.json().catch(() => null)) as { error?: { message_ru?: string } } | null;
  return { ok: false, said: body?.error?.message_ru ?? null };
}

/** The company's name and brand as the server holds them. */
export async function readCompany(): Promise<CompanyCard> {
  const res = await fetch("/api/company", { credentials: "include" });
  if (!res.ok) throw new Error("company read failed");
  return (await res.json()) as CompanyCard;
}

/** Name, tagline, accent or the logo taken away — in one PATCH. */
export async function patchCompany(body: { name?: string; brand?: Partial<CompanyCard["brand"]> }): Promise<CompanyAnswer<CompanyCard>> {
  const res = await fetch("/api/company", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) return refusal(res);
  return { ok: true, value: (await res.json()) as CompanyCard };
}

/** A new logo file (PNG, JPEG, WebP, SVG up to 2 MB): its address once stored. */
export async function uploadCompanyLogo(file: File): Promise<CompanyAnswer<string>> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/company/logo", { method: "POST", body: form, credentials: "include" });
  if (!res.ok) return refusal(res);
  return { ok: true, value: ((await res.json()) as { logo_url: string }).logo_url };
}
