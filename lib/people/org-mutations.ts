"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { createBrowserSupabase } from "@/lib/supabase/client";

import { applyDelete, applyJoin, applySave, type Department, type DepartmentDraft } from "./org";
import { departmentKeys } from "./org-queries";
import { peopleKeys, personSaveError, type Person } from "./queries";

/**
 * A refusal of the structure's server (D-221), with its code — `name_taken`, `head_taken`,
 * `cycle`… — so the form says it under the field it is about, and its words; `extra` — what the
 * answer carries beside them (`has_open_tasks`: `open`, the counts, E-4).
 */
export class DepartmentRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function send(url: string, method: "POST" | "DELETE", body: Record<string, unknown>, fallback: string): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { method, credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new DepartmentRefusal("offline", "Нет связи — попробуйте ещё раз");
  }
  const answer = (await res.json().catch(() => ({}))) as { error?: { code?: string; message_ru?: string } } & Record<string, unknown>;
  if (!res.ok) {
    const { error, ...extra } = answer;
    throw new DepartmentRefusal(error?.code ?? "failed", error?.message_ru ?? fallback, extra);
  }
  return answer;
}

type Snapshot = { departments: Department[] | undefined; people: Person[] | undefined };

/** The two lists the structure is drawn from, as they were before an optimistic change. */
async function snapshot(queryClient: QueryClient): Promise<Snapshot> {
  await Promise.all([queryClient.cancelQueries({ queryKey: departmentKeys.all }), queryClient.cancelQueries({ queryKey: peopleKeys.all, exact: true })]);
  return { departments: queryClient.getQueryData<Department[]>(departmentKeys.all), people: queryClient.getQueryData<Person[]>(peopleKeys.all) };
}

function put(queryClient: QueryClient, next: { departments?: Department[]; people?: Person[] }) {
  if (next.departments) queryClient.setQueryData(departmentKeys.all, next.departments);
  if (next.people) queryClient.setQueryData(peopleKeys.all, next.people);
}

function restore(queryClient: QueryClient, before: Snapshot | undefined) {
  if (!before) return;
  if (before.departments) queryClient.setQueryData(departmentKeys.all, before.departments);
  if (before.people) queryClient.setQueryData(peopleKeys.all, before.people);
}

/** After any change of the structure: the RPC also moves the head and may change their role. */
function reread(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: departmentKeys.all });
  void queryClient.invalidateQueries({ queryKey: peopleKeys.all });
  void queryClient.invalidateQueries({ queryKey: ["roster"] });
}

export type SaveDepartment = DepartmentDraft & {
  /** kept by the form for as long as the same words are being saved: a retry is the same request (principle 7) */
  client_request_id: string;
};

/**
 * «Новый отдел», a new name, a new head, another place in the tree (D-221): `save_department`
 * through `POST /api/departments`, the department written whole. The structure changes at the
 * tap and goes back if the server says no; the form says the refusal itself.
 */
export function useSaveDepartment() {
  const queryClient = useQueryClient();
  return useMutation<(Department & { moved?: number }) | null, DepartmentRefusal, SaveDepartment, Snapshot>({
    mutationFn: async (input) => {
      const answer = await send(
        "/api/departments",
        "POST",
        { id: input.id, name: input.name, head_id: input.head_id, parent_id: input.parent_id, client_request_id: input.client_request_id },
        "Не получилось сохранить отдел",
      );
      // `moved` — the tasks a former head passed down that went over to the new one (D-236), when the base says
      const result = answer.result as { department?: Department; moved?: number } | undefined;
      const department = result?.department ?? null;
      return (department && typeof result?.moved === "number" ? { ...department, moved: result.moved } : department) as (Department & { moved?: number }) | null;
    },
    onMutate: async (input) => {
      const before = await snapshot(queryClient);
      const next = applySave(before.departments ?? [], before.people ?? [], input, `pending-${input.client_request_id}`, new Date().toISOString());
      put(queryClient, { departments: before.departments ? next.departments : undefined, people: before.people ? next.people : undefined });
      return before;
    },
    onError: (_error, _input, before) => restore(queryClient, before),
    onSettled: () => reread(queryClient),
  });
}

/**
 * «Удалить отдел» (D-221): `delete_department` through `DELETE /api/departments/[id]` — its people
 * without a department, the departments under it one step up, at once; back if the server refuses
 * (`has_open_tasks`).
 */
export function useDeleteDepartment() {
  const queryClient = useQueryClient();
  // `lift` — a head's group (D-229): the SQL moves its people one step up, still his; drawn so at once
  return useMutation<void, DepartmentRefusal, { id: string; client_request_id: string; lift?: boolean }, Snapshot>({
    mutationFn: async ({ id, client_request_id }) => {
      await send(`/api/departments/${id}`, "DELETE", { client_request_id }, "Не получилось удалить отдел");
    },
    onMutate: async ({ id, lift }) => {
      const before = await snapshot(queryClient);
      const next = applyDelete(before.departments ?? [], before.people ?? [], id, { lift });
      put(queryClient, { departments: before.departments ? next.departments : undefined, people: before.people ? next.people : undefined });
      return before;
    },
    onError: (_error, _input, before) => restore(queryClient, before),
    onSettled: () => reread(queryClient),
  });
}

/**
 * People into a department from its node (D-221): one update of their cards under RLS and the
 * guard, as the card's own «Отдел» — the same value twice changes nothing. A head stays with the
 * department they head (`head_stays`); the update is refused whole, the screen says why.
 */
export function useJoinDepartment() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, { ids: string[]; departmentId: string | null }, Snapshot>({
    mutationFn: async ({ ids, departmentId }) => {
      if (ids.length === 0) return;
      const { data, error } = await createBrowserSupabase().from("profiles").update({ department_id: departmentId }).in("id", ids).select("id");
      if (error) throw new Error(personSaveError(error.message));
      if ((data?.length ?? 0) < ids.length) throw new Error("Не всех получилось перевести — проверьте их карточки");
    },
    onMutate: async ({ ids, departmentId }) => {
      const before = await snapshot(queryClient);
      if (before.people) put(queryClient, { people: applyJoin(before.people, ids, departmentId) });
      return before;
    },
    onError: (_error, _input, before) => restore(queryClient, before),
    onSettled: () => reread(queryClient),
  });
}
