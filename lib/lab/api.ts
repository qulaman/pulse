import type { LabResponse } from "@/lib/lab/rows";

/**
 * «Лаборатория» (D-63) from the browser: the phone's lab and the desk's read and write the bench
 * through these two calls of `/api/lab`. Types only from the rest of the app — no zod on the page.
 */

/** The models the company runs, as the bench changes them. */
export type LabSettings = LabResponse["settings"];

/** The models the company runs and the last recognitions, each call priced. */
export async function fetchLab(): Promise<LabResponse> {
  const res = await fetch("/api/lab", { credentials: "include" });
  if (!res.ok) throw new Error("lab failed");
  return (await res.json()) as LabResponse;
}

/** «Применить»: the STT and the parser models of the company, from the next recognition on. */
export async function patchLab(patch: Partial<LabSettings>): Promise<LabSettings> {
  const res = await fetch("/api/lab", {
    method: "PATCH",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error("save failed");
  return ((await res.json()) as { settings: LabSettings }).settings;
}
