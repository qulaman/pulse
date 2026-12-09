"use client";

import { useMemo } from "react";

import { useMyBranch } from "@/lib/people/org-queries";
import { isOnBoard, type BoardTask } from "@/lib/pulse/board";
import { delegatesByParent } from "@/lib/tasks/department";
import { useBossWords, useHeadTasks } from "@/lib/tasks/department-queries";
import { hasDepartmentView } from "@/lib/tasks/head-view";
import { usePatience } from "@/lib/tasks/load-state";
import type { Delegate } from "@/lib/tasks/issued";
import { useMyTasks, usePulseBoard, type Me } from "@/lib/tasks/queries";

const NO_DELEGATES: ReadonlyMap<string, Delegate & BoardTask> = new Map();
const NO_ROWS: BoardTask[] = [];

/**
 * The person's own orders as the home dashboard reads them (D-264) — the same reads the old home
 * made, by `me` alone: the board of their rows (live, patched at a tap), «Мои дела» for what is
 * already closed (the ring of the day, the week, the run of «в срок»), and for a head with a
 * department — the branch «Делегировать» offers and who does each order passed down (D-223).
 * Every read is a hook of `lib/`; several blocks calling this share one cache entry each.
 */
export function useMyOrders(me: Me) {
  const meId = me.userId;
  const board = usePulseBoard(me);
  const mine = useMyTasks(meId);
  const { department, branch, reach } = useMyBranch(meId, me.role === "manager");
  const isHead = hasDepartmentView(me, department);
  const headRows = useHeadTasks(meId, reach, isHead);
  const rows = board.data;
  // a base that keeps silent is, to the person, a base that failed (D-266): past the patience the
  // home says so, and an answer that comes later is shown all the same
  const patience = usePatience(rows === undefined && !board.isError);
  // «у руководителя» or «у директора» follows the department tree, for whoever holds a department's task (D-222)
  const bossKey = useBossWords(me.role === "manager" || (rows ?? NO_ROWS).some((task) => task.department_id != null));
  const open = useMemo(() => (rows ?? NO_ROWS).filter((task) => isOnBoard(task.status)), [rows]);
  const delegates = useMemo(() => (isHead ? delegatesByParent(headRows.data ?? []) : NO_DELEGATES), [isHead, headRows.data]);
  const headWho = useMemo(() => ({ userId: meId, role: me.role }), [meId, me.role]);
  return {
    /** the board as read, `undefined` before the first read */
    rows,
    /** the orders on the board: in hand, handed in, refused */
    open,
    /** every order of the person, the closed ones too; `undefined` before the first read */
    all: mine.data,
    loading: board.isLoading && !patience.late,
    /** the board is being read from the server right now: what comes with this read is the screen's own reading, not news under the thumb */
    reading: board.isFetching,
    /** the board could not be read — it failed, keeps silent past the patience, or waits for a network that is not there (D-127) — and nothing is kept: the screen says so instead of «дел нет» */
    failed: rows === undefined && (board.isError || board.fetchStatus === "paused" || patience.late),
    /** asks the board again — the «Повторить» of the failed state */
    retry: () => {
      patience.restart();
      void board.refetch();
    },
    isHead,
    branch,
    headWho,
    delegates,
    bossKey,
  };
}
