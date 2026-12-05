"use client";

import { useDeleteDepartment, useJoinDepartment, useSaveDepartment, type SaveDepartment } from "@/lib/people/org-mutations";

/**
 * What the structure's screen does to the company (D-221): the live screen hands it the mutations
 * (`useLiveStructure`), the sandbox its own made-up company — the same dialogs either way. Each
 * resolves when done and throws a `DepartmentRefusal` (its `code` names the field) when refused.
 * Apart from the dialogs (DepartmentDialogs.tsx), which come in a chunk of their own (D-255).
 */
export type StructureActions = {
  save: (input: SaveDepartment) => Promise<unknown>;
  /** a department removed: the departments under it, and its people when it is a group, one step up (live finding 19) */
  remove: (input: { id: string; client_request_id: string }) => Promise<unknown>;
  join: (input: { ids: string[]; departmentId: string }) => Promise<unknown>;
};

/** The structure's moves on the company's real rows: `save_department`, `delete_department`, the cards' «Отдел». */
export function useLiveStructure(): StructureActions {
  const save = useSaveDepartment();
  const remove = useDeleteDepartment();
  const join = useJoinDepartment();
  return { save: save.mutateAsync, remove: remove.mutateAsync, join: join.mutateAsync };
}
