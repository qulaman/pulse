"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { TableSpec } from "@/components/admin/DataTable";
import { toast } from "@/components/ui/Toast";
import { patchCompany, readCompany, uploadCompanyLogo, type CompanyCard } from "@/lib/company/api";
import { fetchLab, patchLab, type LabSettings } from "@/lib/lab/api";
import type { LabResponse } from "@/lib/lab/rows";
import type { CompanySettings } from "@/lib/settings";
import { fetchSettings, patchSettings, settingsKey } from "@/lib/settings-query";
import { createBrowserSupabase } from "@/lib/supabase/client";

/**
 * The desk's own reads and writes for «Настройки» (D-154 wave 3): the same routes and the same
 * table reads the phone's screens make, gathered as hooks so the desk's components never talk to
 * the network or to Supabase themselves. No new route, no new RPC.
 */

/* ---- the company card: name and brand (D-44), the routes of the phone's CompanyForm ---------- */

export type { CompanyCard };

export const companyCardKey = ["desk", "company-card"] as const;

/** The PATCH as the desk's mutations take it: a refusal in the server's words, or the desk's own. */
async function saveCompany(body: Parameters<typeof patchCompany>[0]): Promise<CompanyCard> {
  const answer = await patchCompany(body);
  if (!answer.ok) throw new Error(answer.said ?? "Не получилось сохранить компанию");
  return answer.value;
}

/** The company's name and brand as the server holds them. */
export function useCompanyCard() {
  return useQuery({ queryKey: companyCardKey, queryFn: readCompany, staleTime: 60_000 });
}

/** Name, tagline and accent in one PATCH; the cache takes the server's answer. */
export function useSaveCompanyCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveCompany,
    onSuccess: (card) => queryClient.setQueryData(companyCardKey, card),
  });
}

/** A new logo file (PNG, JPEG, WebP, SVG up to 2 MB), or none: both land at once, outside the draft. */
export function useCompanyLogo() {
  const queryClient = useQueryClient();
  const put = (logo_url: string | null) =>
    queryClient.setQueryData<CompanyCard>(companyCardKey, (card) => (card ? { ...card, brand: { ...card.brand, logo_url } } : card));
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const answer = await uploadCompanyLogo(file);
      if (!answer.ok) throw new Error(answer.said ?? "Не удалось загрузить логотип");
      return answer.value;
    },
    onSuccess: put,
  });
  const remove = useMutation({
    mutationFn: async () => (await saveCompany({ brand: { logo_url: null } })).brand.logo_url,
    onSuccess: put,
  });
  return { upload, remove };
}

/* ---- «Данные»: a company table, a page at a time, under the reader's RLS (the phone's /admin) -- */

export type TableRow = Record<string, unknown>;

/**
 * One page of a company table, newest first by the spec's order — the same read as the phone's
 * `DataTable`, read-only; RLS keeps it to the reader's company. The previous page stays on the
 * screen while the next one comes, so the grid never blinks empty between pages.
 */
export function useCompanyTable(spec: TableSpec, page: number, size: number) {
  return useQuery({
    queryKey: ["desk", "data", spec.table, page, size],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: TableRow[]; total: number }> => {
      const supabase = createBrowserSupabase();
      const from = page * size;
      const { data, error, count } = await supabase
        .from(spec.table as never)
        .select("*", { count: "exact" })
        .order(spec.orderBy, { ascending: spec.ascending ?? false })
        .range(from, from + size - 1);
      if (error) throw new Error(error.message);
      return { rows: (data ?? []) as TableRow[], total: count ?? 0 };
    },
  });
}

/* ---- «Лаборатория» (D-63): the model bench, the same route and cache entry as the phone's ---- */

export type { LabSettings };

/** The models the company runs and the last recognitions, each call priced — read every 15 s while open. */
export function useLabBench() {
  return useQuery({
    queryKey: ["lab"],
    refetchInterval: 15_000,
    queryFn: fetchLab,
  });
}

/** «Применить»: the STT and the parser models of the company, from the next recognition on. */
export function useApplyLabModels() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: patchLab,
    onSuccess: (saved) => {
      queryClient.setQueryData<LabResponse>(["lab"], (prev) => (prev ? { ...prev, settings: saved } : prev));
      void queryClient.invalidateQueries({ queryKey: settingsKey });
      // the «Парсер» tab runs the corpus on these models (D-138)
      void queryClient.invalidateQueries({ queryKey: ["lab", "parser"] });
      toast("Модели переключил");
    },
    onError: () => toast("Не получилось сохранить. Попробуйте ещё раз"),
  });
}

/**
 * «Лаборатория для всех» (D-150): the team gets «Лаб» on its bar while the company tests. The
 * switch moves at once and rolls back if the save fails — the phone's LabForAllRow, as a hook.
 */
export function useLabForAll() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: fetchSettings });
  const save = useMutation({
    mutationFn: (on: boolean) => patchSettings({ lab_for_all: on }),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey: settingsKey });
      const before = queryClient.getQueryData<CompanySettings>(settingsKey);
      if (before) queryClient.setQueryData<CompanySettings>(settingsKey, { ...before, lab_for_all: on });
      return { before };
    },
    onError: (_error, _on, context) => {
      if (context?.before) queryClient.setQueryData(settingsKey, context.before);
      toast("Не получилось сохранить. Попробуйте ещё раз");
    },
    onSuccess: (next) => {
      queryClient.setQueryData(settingsKey, next);
      toast(next.lab_for_all ? "Открыл лабораторию команде" : "Лаборатория снова только у вас");
    },
  });
  return { on: settings.data?.lab_for_all ?? null, set: (on: boolean) => save.mutate(on) };
}
