"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { toast } from "@/components/ui/Toast";
import { withRequestKey } from "@/lib/request-key";
import { useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";

import { mayAskLogin } from "./access";
import { CLOSED_WINDOW_MS, SUBTASKS_SELECT } from "./counts";
import { usePeopleLive } from "./live";
import { useSessionMe } from "./me";
import { countTeam, teamOf, type TeamCount } from "./team";

export type Person = Database["public"]["Tables"]["profiles"]["Row"];
export type Role = Database["public"]["Enums"]["user_role"];
export type Availability = Database["public"]["Enums"]["availability_t"];

export { ROLE_LABEL } from "./labels";

/** What a role means in one line — the role picker says it under the name (D-104). */
export const ROLE_ABOUT: Record<Role, string> = {
  employee: "Получает задачи и отчитывается",
  // the role follows the structure (D-229): a head is whoever heads a department
  manager: "Ведёт отдел: выдаёт задачи своим людям и принимает их работу",
  secretary: "Заявки директора, настройки и команда",
  shopkeeper: "Выдаёт награды из магазина",
  director: "Раздаёт задачи и принимает работу",
  tv: "Экран на стене — только показывает",
};

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  active: "На месте",
  vacation: "В отпуске",
  sick: "На больничном",
};

export const peopleKeys = {
  all: ["people"] as const,
  one: (id: string) => ["people", id] as const,
};

/** One count of the team on every screen — the rule lives in lib/people/team.ts. */
export { isTeamMember } from "./team";

/** Everybody in the company, inactive last — RLS shows the director the whole roster. */
export const peopleQuery = {
  queryKey: peopleKeys.all,
  queryFn: async (): Promise<Person[]> => {
    const supabase = createBrowserSupabase();
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("is_active", { ascending: false })
      .order("full_name");
    if (error) throw new Error(error.message);
    return data ?? [];
  },
};

/**
 * `enabled` — false keeps the list unasked until a part needs it (the desk's order line, D-154).
 * Live (A-8): a person moved, a new role, a new head reach every open screen that reads the roster —
 * the director's Пульс, «Команда», «Структура» — over the one `profiles` channel of the tab
 * (lib/people/live.ts). A reconnect is that channel's resync, not TanStack's own refetch.
 */
export function usePeople(enabled = true) {
  usePeopleLive(enabled);
  return useQuery({ ...peopleQuery, enabled, refetchOnReconnect: false });
}

const NOBODY: ReadonlySet<string> = new Set();

/** Who left the team (D-160): their open tasks wait for the director's handover — the desk marks them «ушёл». */
export function useGoneIds(): ReadonlySet<string> {
  const people = usePeople();
  return useMemo(() => (people.data ? new Set(people.data.filter((p) => !p.is_active).map((p) => p.id)) : NOBODY), [people.data]);
}

/**
 * The team and its counts from the roster read every screen already shares (`usePeople`):
 * «N в команде», «N на месте», «ушедшие · K» — lib/people/team.ts says who is who.
 * `count` is undefined until the roster has come.
 */
export function useTeam(enabled = true): { members: Person[]; count: TeamCount | undefined; isLoading: boolean; isError: boolean } {
  const people = usePeople(enabled);
  const members = useMemo(() => (people.data ? teamOf(people.data) : []), [people.data]);
  const count = useMemo(() => (people.data ? countTeam(people.data) : undefined), [people.data]);
  return { members, count, isLoading: people.isLoading, isError: people.isError };
}

export type PersonMessage = Database["public"]["Tables"]["task_messages"]["Row"] & {
  task: { id: string; title: string } | null;
};

/** The last things this person said in task threads — the director's «Что писал». */
export function usePersonMessages(id: string) {
  return useQuery({
    queryKey: ["people", id, "messages"],
    queryFn: async (): Promise<PersonMessage[]> => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("task_messages")
        .select("*, task:tasks!task_messages_task_id_fkey(id, title)")
        .eq("sender_id", id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * What the director accepted from this person in the last 30 days, each with its subtasks — the
 * card's «закрыто за 30 дн.» counts the person's own work only (`closedIn30`, R16: a head's task his
 * person did is that person's). Live on the person's own socket, the one their task list holds.
 */
export function usePersonClosed(id: string) {
  return useRealtimeQuery({
    queryKey: ["people", id, "closed"],
    queryFn: async () => {
      const since = new Date(Date.now() - CLOSED_WINDOW_MS).toISOString();
      const { data, error } = await createBrowserSupabase()
        .from("tasks")
        .select(`status, closed_at, ${SUBTASKS_SELECT}`)
        .eq("assignee_id", id)
        .eq("status", "done")
        .gte("closed_at", since);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    channel: { table: "tasks", filter: `assignee_id=eq.${id}` },
  });
}

export function usePerson(id: string) {
  return useQuery({
    queryKey: peopleKeys.one(id),
    queryFn: async (): Promise<Person> => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase.from("profiles").select("*").eq("id", id).single();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export type PersonPatch = Partial<
  Pick<Person, "full_name" | "position" | "role" | "aliases" | "department_id" | "availability" | "is_active">
>;

/** The guard's words for a card change it refuses (trg_profiles_guard): the toast says them. */
export function personSaveError(message: string): string {
  // a head leaves the department they head only once it has another head (D-221)
  if (message.includes("head_stays")) return "Сначала назначьте отделу другого руководителя";
  if (message.includes("forbidden_field_update")) return "Это поле менять нельзя";
  // a head outside his own people, or a policy that is not there yet: the plain refusal (D-229)
  if (message.includes("forbidden")) return "Нет доступа";
  if (message.includes("not_permitted")) return "Эту карточку менять нельзя";
  return "Не получилось сохранить";
}

/**
 * Direct update under RLS: the director and secretary policies plus trg_profiles_guard
 * decide what is allowed (D-104). A row the caller may not touch is filtered out silently,
 * so the updated ids come back and an empty answer is a refusal, not a «Сохранил».
 * A new role may take a head off their department (D-221): the departments are read again too.
 */
export function useUpdatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: PersonPatch }) => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase.from("profiles").update(patch).eq("id", id).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("not_permitted");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: peopleKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["roster"] });
      // departmentKeys.all (lib/people/org-queries.ts), spelt out: that module reads this one
      void queryClient.invalidateQueries({ queryKey: ["departments"] });
      toast("Сохранил");
    },
    onError: (error) => toast(personSaveError(error instanceof Error ? error.message : "")),
  });
}

export type NewPerson = {
  /** Only for a password login; without it the person signs in with a code (D-135). */
  email?: string;
  password?: string;
  full_name: string;
  role: Role;
  position?: string;
  phone?: string;
  aliases?: string[];
  /** The department the person joins (D-221). */
  department_id?: string | null;
};

/**
 * The same card asked for again — the global retry of a lost answer, or «Добавить» tapped once more
 * after «не получилось» — carries the same key, so the server hands back the card it made (D-255,
 * principle 7). Every field the form sends names it: another person is another key.
 */
export function newPersonSignature(input: NewPerson): string {
  const { password: _password, ...fields } = input;
  void _password;
  return `person:${JSON.stringify(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))}`;
}

/** Creating a login is a server job (service role): POST /api/people — under a key minted once per card (`requestKey`). */
export function useCreatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewPerson): Promise<{ id: string }> =>
      withRequestKey(newPersonSignature(input), async (key) => {
        const res = await fetch("/api/people", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...input, client_request_id: key }),
        });
        const body = (await res.json().catch(() => ({}))) as { id?: string; error?: { code?: string; message_ru?: string } };
        if (!res.ok || !body.id) throw new Error(body.error?.message_ru ?? "Не получилось создать");
        return { id: body.id };
      }),
    // no toast on success: the screen hands the login over in a sheet that says it
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: peopleKeys.all }),
    onError: (error) => toast(error instanceof Error ? error.message : "Не получилось создать"),
  });
}

/** Reads `{ error: { message_ru } }` of a failed API call (BACKEND §0), or the fallback. */
export async function failure(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: { message_ru?: string } };
  return new Error(body.error?.message_ru ?? fallback);
}

export type PersonLogin = { email: string | null; last_sign_in_at: string | null };

/**
 * Who reads — `useMe`'s own query (`["me"]`, the same read and the same five minutes, ./me.ts): `useMe`
 * lives in lib/tasks, which itself reads this module, so it is not imported here.
 */
function useViewer(): { userId: string; role: string } | undefined {
  return useSessionMe().data;
}

/** The email a person signs in with and their last sign-in — for whoever may reset it (D-104); never asked by anybody else. */
export function usePersonLogin(id: string, enabled: boolean) {
  const viewer = useViewer();
  return useQuery({
    queryKey: ["people", id, "login"],
    enabled: enabled && mayAskLogin(viewer, id, "login"),
    queryFn: async (): Promise<PersonLogin> => {
      const res = await fetch(`/api/people/${id}/login`, { credentials: "include" });
      if (!res.ok) throw await failure(res, "Не удалось прочитать вход");
      return (await res.json()) as PersonLogin;
    },
  });
}

/** A code just issued (D-135): it is in this answer only — the base keeps an HMAC. */
export type IssuedCode = { code: string; expires_at: string; link: string; company: string; name: string };

export type LoginCodeStatus = {
  state: "none" | "open" | "used" | "expired" | "cancelled";
  issued_at: string | null;
  expires_at: string | null;
  used_at: string | null;
  device: string | null;
  issued_by: string | null;
  link: string;
  company: string;
};

/** A fresh one-time sign-in code for a person (D-135); the previous open one stops working. */
export function useIssueLoginCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, requestId }: { id: string; requestId: string }): Promise<IssuedCode> => {
      const res = await fetch(`/api/people/${id}/login-code`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_request_id: requestId }),
      });
      if (!res.ok) throw await failure(res, "Не получилось выдать код");
      return (await res.json()) as IssuedCode;
    },
    onSuccess: (_issued, { id }) => void queryClient.invalidateQueries({ queryKey: ["people", id, "login-code"] }),
  });
}

/**
 * The last code of a person: «ждёт входа» → «вошли с iPhone». `poll` while a sheet waits for
 * the sign-in — two seconds, so the issuer sees it land while the person is still in front of them.
 */
export function useLoginCodeStatus(id: string, enabled: boolean, poll: boolean) {
  // only whoever the route answers: the director, the secretary, the person about themselves
  const allowed = mayAskLogin(useViewer(), id, "code");
  return useQuery({
    queryKey: ["people", id, "login-code"],
    enabled: enabled && allowed,
    refetchInterval: poll && allowed ? 2000 : false,
    queryFn: async (): Promise<LoginCodeStatus> => {
      const res = await fetch(`/api/people/${id}/login-code`, { credentials: "include" });
      if (!res.ok) throw await failure(res, "Не удалось прочитать код входа");
      return (await res.json()) as LoginCodeStatus;
    },
  });
}

/**
 * «Выйти со всех устройств» (D-135): the person's sessions, push devices and open codes go.
 * `keepCurrent` — one's own «на других устройствах»: this phone stays signed in with its pushes.
 */
export function useRevokeSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, keepCurrent, keepEndpoint }: { id: string; keepCurrent?: boolean; keepEndpoint?: string | null }) => {
      const res = await fetch(`/api/people/${id}/sessions`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ keep_current: keepCurrent ?? false, ...(keepEndpoint ? { keep_endpoint: keepEndpoint } : {}) }),
      });
      if (!res.ok) throw await failure(res, "Не получилось закрыть вход");
      return (await res.json()) as { sessions: number; devices: number };
    },
    onSuccess: (_result, { id }) => void queryClient.invalidateQueries({ queryKey: ["people", id] }),
  });
}

/** A new password set by the director or the secretary; the caller shows it once. */
export function useResetPassword() {
  return useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      const res = await fetch(`/api/people/${id}/password`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) throw await failure(res, "Не получилось сменить пароль");
    },
  });
}

/** Fixes the login email typed wrong at creation. */
export function useChangeLoginEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, email }: { id: string; email: string }): Promise<string> => {
      const res = await fetch(`/api/people/${id}/login`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw await failure(res, "Не получилось сменить почту");
      return ((await res.json()) as { email: string }).email;
    },
    onSuccess: (email, { id }) => {
      queryClient.setQueryData<PersonLogin>(["people", id, "login"], (old) => ({ last_sign_in_at: null, ...old, email }));
    },
  });
}

/** @deprecated import `initialsOf` from lib/people/names.ts */
export { initialsOf } from "@/lib/people/names";
