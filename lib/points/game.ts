"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { peopleKeys, type Person } from "@/lib/people/queries";
import { DEFAULT_REACTION_PRICES, REACTION_GLYPH, reactionPricesOf, type ReactionCode, type ReactionPrices } from "@/lib/points/reactions";
import { useRealtimeInvalidate } from "@/lib/realtime/useRealtimeQuery";
import { callKey, withRequestKey } from "@/lib/request-key";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { dativeName } from "@/lib/tasks/issued";

import { reactionsByTask, type ReactionRead } from "./doer";

/**
 * Game feel of points (D-133): the director's reactions to tasks, «Оспорить» a minus, the price
 * list the screens show and the employee face's worry switch. The rules themselves live in the
 * database (`tasks_points`, `react_to_task`, `dispute_points`): the phone only asks and shows.
 */

async function companySettings(): Promise<Record<string, unknown> | null> {
  const supabase = createBrowserSupabase();
  const { data } = await supabase.from("companies").select("settings").limit(1).maybeSingle();
  return (data?.settings as Record<string, unknown> | null) ?? null;
}

/** `settings.points_rules.reactions` — the «+10» under each reaction; the settings screen invalidates it. */
export function useReactionPrices(): ReactionPrices {
  const query = useQuery({
    queryKey: ["company", "points_rules"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ReactionPrices> => {
      const settings = await companySettings();
      const rules = settings?.points_rules as { reactions?: unknown } | undefined;
      return reactionPricesOf(rules?.reactions);
    },
  });
  return query.data ?? DEFAULT_REACTION_PRICES;
}

/**
 * `settings.mascot_telegraph` (D-133, В-5): may the employee's face worry over their own work —
 * call, panic, fret. Off, the face stays calm; scenes, dreams and the celebration stay.
 */
export function useMascotTelegraph(): boolean {
  const query = useQuery({
    queryKey: ["company", "mascot_telegraph"],
    staleTime: 60 * 60_000,
    queryFn: async (): Promise<boolean> => (await companySettings())?.mascot_telegraph !== false,
  });
  return query.data ?? true;
}

// ---------------------------------------------------------------------------
// reactions
// ---------------------------------------------------------------------------

export const reactionKeys = { all: ["reactions"] as const };

/** The reactions as the reader sees them (`reactionsByTask`): what is his, and what is somebody's below. */
export type ReactionsView = ReturnType<typeof reactionsByTask>;

/**
 * The reader's question can not be read yet: a column or a link the reaction's doer brings with its
 * migration (D-237) — undefined column, a relationship PostgREST does not know. The read then goes
 * without it, as it did before.
 */
const NOT_THERE: ReadonlySet<string> = new Set(["42703", "PGRST200", "PGRST100"]);

const WITH_DOER = "task_id, code, author_id, doer_task_id, doer:tasks!task_reactions_doer_task_id_fkey(assignee:profiles!tasks_assignee_id_fkey(full_name))";

async function readReactions(): Promise<ReactionsView> {
  const supabase = createBrowserSupabase();
  const read = (columns: string) => supabase.from("task_reactions").select(columns).order("updated_at", { ascending: false }).limit(500);
  let answer = await read(WITH_DOER);
  if (answer.error && NOT_THERE.has(answer.error.code)) answer = await read("task_id, code, author_id, doer_task_id");
  if (answer.error && NOT_THERE.has(answer.error.code)) answer = await read("task_id, code, author_id");
  if (answer.error) throw new Error(answer.error.message);
  // who reads: the session already in hand, no request
  const me = (await supabase.auth.getSession()).data.session?.user.id ?? null;
  return reactionsByTask((answer.data ?? []) as unknown as ReactionRead[], me);
}

const reactionsQuery = { queryKey: reactionKeys.all, queryFn: readReactions, staleTime: 60_000 };

/**
 * The reactions this person may see, by task: the director's own, or the ones on the employee's
 * tasks — their own, and those on a task passed down that they did (RLS, D-237). One read for every
 * card of a list; a reaction anywhere refreshes it live.
 */
export function useTaskReactions(enabled = true) {
  const query = useQuery({ ...reactionsQuery, enabled, select: (view: ReactionsView) => view.byTask });
  useRealtimeInvalidate({ table: "task_reactions" }, reactionKeys.all, enabled);
  return query;
}

/**
 * The director's reactions on the tasks the reader holds and passed down (D-237): the work's doer's,
 * by the task they were put on — a head sees them quietly, «❤️ Ерлану», never as his own.
 */
export function usePassedReactions(enabled = true) {
  const query = useQuery({ ...reactionsQuery, enabled, select: (view: ReactionsView) => view.passed });
  useRealtimeInvalidate({ table: "task_reactions" }, reactionKeys.all, enabled);
  return query;
}

export function useReactToTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { taskId: string; code: ReactionCode | null }) => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase.rpc("react_to_task", {
        p_task: input.taskId,
        // null takes the reaction back; the generated types cannot say a SQL argument may be null
        p_code: input.code as string,
        // one key per tap, shared by its retries (principle 7); the next tap is a new reaction
        client_request_id: callKey(input),
      });
      if (error) throw new Error(error.message);
      // `doer_id` — on a task passed down, whom the reaction went to (D-237); absent before its migration
      return data as { points?: number; doer_id?: string | null; doer_task_id?: string | null };
    },
    // the chip lights at the tap; a refusal puts the old reaction back
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: reactionKeys.all });
      const before = queryClient.getQueryData<ReactionsView>(reactionKeys.all);
      queryClient.setQueryData<ReactionsView>(reactionKeys.all, (view) => {
        const byTask = { ...(view?.byTask ?? {}) };
        if (input.code) byTask[input.taskId] = input.code;
        else delete byTask[input.taskId];
        return { byTask, passed: view?.passed ?? {} };
      });
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before) queryClient.setQueryData(reactionKeys.all, context.before);
      toast("Не получилось поставить реакцию");
    },
    onSuccess: (data, input) => {
      const points = Number(data?.points ?? 0);
      if (points !== 0) void queryClient.invalidateQueries({ queryKey: ["points"] });
      if (!input.code) return;
      // a task passed down: said whom it went to — the one who did the work (D-237), «🔥 +10 · Ерлану»
      const doer = data?.doer_task_id && data.doer_id ? queryClient.getQueryData<Person[]>(peopleKeys.all)?.find((p) => p.id === data.doer_id) : undefined;
      const to = doer ? ` · ${dativeName(doer.full_name)}` : "";
      if (points > 0 || to) toast(`${REACTION_GLYPH[input.code]}${points > 0 ? ` +${points}` : ""}${to}`);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: reactionKeys.all }),
  });
}

// ---------------------------------------------------------------------------
// «Оспорить» (D-14)
// ---------------------------------------------------------------------------

export type DisputeStatus = "open" | "refunded" | "kept";

export type MyDispute = { transaction_id: string; status: DisputeStatus; answer: string | null };

export type OpenDispute = {
  id: string;
  text: string;
  created_at: string;
  user_id: string;
  user: { full_name: string } | null;
  tx: { amount: number; reason: string; created_at: string } | null;
};

export const disputeKeys = {
  mine: (userId: string) => ["points", "disputes", "mine", userId] as const,
  open: ["points", "disputes", "open"] as const,
};

/** The person's own disputes, by the minus they dispute — the history line shows where each stands. */
export function useMyDisputes(userId: string | undefined) {
  const query = useQuery({
    queryKey: disputeKeys.mine(userId ?? ""),
    enabled: Boolean(userId),
    queryFn: async (): Promise<Record<string, MyDispute>> => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("point_disputes")
        .select("transaction_id, status, answer")
        .eq("user_id", userId as string)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      const map: Record<string, MyDispute> = {};
      for (const row of data ?? []) map[row.transaction_id] = row as MyDispute;
      return map;
    },
  });
  useRealtimeInvalidate(
    { table: "point_disputes", filter: userId ? `user_id=eq.${userId}` : undefined },
    disputeKeys.mine(userId ?? ""),
    Boolean(userId),
  );
  return query;
}

/** The director's queue: disputes nobody has answered yet, oldest first. */
export function useOpenDisputes(enabled: boolean) {
  const query = useQuery({
    queryKey: disputeKeys.open,
    enabled,
    queryFn: async (): Promise<OpenDispute[]> => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("point_disputes")
        .select(
          "id, text, created_at, user_id, user:profiles!point_disputes_user_id_fkey(full_name), tx:point_transactions!point_disputes_transaction_id_fkey(amount, reason, created_at)",
        )
        .eq("status", "open")
        .order("created_at", { ascending: true })
        .limit(50);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  useRealtimeInvalidate({ table: "point_disputes" }, disputeKeys.open, enabled);
  return query;
}

export function useDisputePoints(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { transactionId: string; text: string }) =>
      withRequestKey(`dispute:${input.transactionId}:${input.text}`, async (client_request_id) => {
        const supabase = createBrowserSupabase();
        const { error } = await supabase.rpc("dispute_points", {
          p_transaction: input.transactionId,
          p_text: input.text,
          client_request_id,
        });
        if (error) throw new Error(error.message);
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: disputeKeys.mine(userId ?? "") });
      toast("Отправил директору");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      toast(
        message.includes("already_disputed")
          ? "Это начисление уже оспорено"
          : message.includes("already_refunded")
            ? "Этот минус уже вернули"
            : "Не получилось отправить. Попробуйте ещё раз",
      );
    },
  });
}

export function useResolveDispute() {
  const queryClient = useQueryClient();
  return useMutation({
    // a refund is money: the answer's key outlives a lost reply (principles 4 and 7)
    mutationFn: (input: { id: string; refund: boolean; answer?: string }) =>
      withRequestKey(`resolve:${input.id}:${input.refund}:${input.answer ?? ""}`, async (client_request_id) => {
        const supabase = createBrowserSupabase();
        const { error } = await supabase.rpc("resolve_points_dispute", {
          p_dispute: input.id,
          p_refund: input.refund,
          p_answer: input.answer || undefined,
          client_request_id,
        });
        if (error) throw new Error(error.message);
      }),
    // the answered line leaves the queue at once
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: disputeKeys.open });
      const before = queryClient.getQueryData<OpenDispute[]>(disputeKeys.open);
      queryClient.setQueryData<OpenDispute[]>(disputeKeys.open, (list) => list?.filter((item) => item.id !== input.id));
      return { before };
    },
    onError: (error, _input, context) => {
      if (context?.before) queryClient.setQueryData(disputeKeys.open, context.before);
      const message = error instanceof Error ? error.message : "";
      toast(message.includes("already_resolved") ? "На это уже ответили" : "Не получилось. Попробуйте ещё раз");
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["points"] });
      toast(input.refund ? "Вернул очки" : "Оставил как есть");
    },
  });
}
