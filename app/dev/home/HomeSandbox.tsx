"use client";

import { dehydrate, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { PulseMark } from "@/components/brand/PulseMark";
import { HeaderPoints } from "@/components/HeaderPoints";
import { landPoints } from "@/components/home/employee/dayPoints";
import { EmployeeHome } from "@/components/home/employee/EmployeeHome";
import { HOME_LOOK, type HomeLook } from "@/components/home/kit/look";
import { TabBar } from "@/components/TabBar";
import { FeedSkeleton } from "@/components/ui/PageSkeletons";
import { etherKeys } from "@/lib/ether/queries";
import { restoreSnapshot } from "@/lib/offline/persist";
import { applyTaskChange, type BoardTask } from "@/lib/pulse/board";
import { createFold } from "@/lib/realtime/fold";
import type { TaskRow } from "@/lib/tasks/query-core";
import { taskKeys } from "@/lib/tasks/queries";
import { firstNameOf, initialsOf } from "@/lib/text/normalize";
import { useHydrated } from "@/lib/useHydrated";

import { BOSS_ID, CASE_CAPTION, COMPANY_ID, HOME_CASES, homeDay, incomingTask, ME_ID, type HomeCase, type HomeDay, type Row } from "./fixtures";
import { awardPoints, fromDirector, fromHead, handInNext, handInReturned, installShim, type Shim } from "./shim";

declare global {
  interface Window {
    /** the writes the screen tried to make, for whoever checks the sandbox (scripts/smoke-feed.ts) */
    __homeCalls?: Shim["calls"];
    __homeShim?: Shim;
    /** the made-up day on the screen, for whoever checks the sandbox */
    __homeDay?: HomeDay;
  }
}

/**
 * The employee's home (D-264) on a made-up day — the very `EmployeeHome` of `/feed`, its own hooks
 * and buttons, with the network answered in the browser (`shim.ts`): nothing is read from the
 * database or written to it. The cache is the sandbox's own and is not kept on the phone, so a
 * made-up order never shows up on the real Лента of whoever opened this page. `bare` — without the
 * strip of cases and events, for a screenshot. `skeleton` — the route's skeleton alone (D-122).
 * `push` — the phone is subscribed and the server knows it; without it the phone is as on the first
 * day: no push reaches it, and the screen says so.
 */
export function HomeSandbox(props: SandboxProps) {
  // the day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox key={`${props.which}:${props.role}`} {...props} /> : null;
}

/**
 * A phone whose pushes are on, for a browser that has none: the permission is «granted» and the
 * worker's push manager holds a subscription. Only what `useSetup` reads; nothing is subscribed.
 */
function fakePush(): void {
  if (!("Notification" in window) || !("PushManager" in window)) return;
  const endpoint = "https://push.sandbox.invalid/home";
  Object.defineProperty(window.Notification, "permission", { configurable: true, get: () => "granted" });
  window.PushManager.prototype.getSubscription = async () => ({ endpoint, options: {}, toJSON: () => ({ endpoint, keys: {} }) }) as unknown as PushSubscription;
}

type World = { day: HomeDay; shim: Shim; client: QueryClient };

/** The world of the case on screen. A case is opened by a full load, so one page holds one. */
let made: { key: string; world: World } | null = null;

/** The cache of the day on screen — for the sandbox that opens one of its orders on the next route (`/dev/home-task`). */
export const homeWorldClient = (): QueryClient | null => made?.world.client ?? null;

function makeWorld(which: HomeCase, role: "employee" | "manager", push: boolean, due: number | null): World {
  // strict mode runs a state initialiser twice and keeps the first answer: with a world made anew
  // each time the screen would read one day while the strip's events change another
  const key = `${which}:${role}`;
  if (made?.key === key) return made.world;
  window.__homeShim?.restore();
  const day = homeDay(which, role, Date.now(), due);
  if (push) fakePush();
  // `kept`: the server takes its time, so the phone's copy is what stands meanwhile (М-4)
  const shim = installShim(day, { hang: which === "loading", fail: which === "failed", push, slow: which === "kept" ? KEPT_SLOW_MS : 0 });
  window.__homeShim = shim;
  window.__homeCalls = shim.calls;
  window.__homeDay = day;
  // the first sign-in's «Подключение» has been seen: the sandbox stays on its page (D-190)
  try {
    window.localStorage.setItem(`pulse.setup.v1.${ME_ID}`, JSON.stringify({ seen: new Date().toISOString() }));
  } catch {
    // private mode: the screen may then leave for /setup, as on a first sign-in
  }
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false },
      mutations: { networkMode: "offlineFirst", retry: false },
    },
  });
  client.setQueryData(taskKeys.me(), day.me);
  if (which === "kept") {
    // the phone's copy of the board as a cold start brings it back (D-127): empty, an hour old — written
    // before the person's head gave the order; the screen must not say «Дел нет» over it (М-4)
    const copy = new QueryClient();
    copy.setQueryData(taskKeys.board(), [], { updatedAt: Date.now() - 3_600_000 });
    restoreSnapshot(client, dehydrate(copy));
  }
  made = { key, world: { day, shim, client } };
  return made.world;
}

/** How long the server takes to answer in `?case=kept`. */
const KEPT_SLOW_MS = 1_500;

/** One socket change of a row, as the fold takes it. */
type Change = { eventType: string; new: Row };

/**
 * A change from the other side, as the live socket lands it on the person's board — through the board's
 * own patch (`applyTaskChange`, the doer's rule of D-269): the cached row is patched, the screen plays it.
 */
function landRow(client: QueryClient, row: Row | null): void {
  if (!row) return;
  const cached = client.getQueryData<BoardTask[]>(taskKeys.board());
  const patched = cached ? applyTaskChange(cached, row as Partial<TaskRow> & { id: string }, { doer: true }) : "refetch";
  if (patched === "refetch") void client.invalidateQueries({ queryKey: taskKeys.board() });
  else if (patched) {
    // the director's words with a return come with the thread, not the row: put on the row as the board reads them
    const words = row.status === "rework" ? (((row.notes as Row[] | undefined) ?? [])[0]?.content ?? null) : undefined;
    client.setQueryData<BoardTask[]>(taskKeys.board(), words === undefined ? patched : patched.map((item) => (item.id === row.id ? { ...item, rework_comment: words as string | null } : item)));
  }
  void client.invalidateQueries({ queryKey: taskKeys.mine(ME_ID) });
}

/**
 * `look` — how the screen is dressed (`&look=calm`, `kit/look`); `due` — the leading order's deadline
 * is this far from now, in ms (`&due=90s`, `&due=50m`): the last hour of a deadline and its turn seen without the wait.
 */
type SandboxProps = { which: HomeCase; bare: boolean; role: "employee" | "manager"; skeleton: boolean; push: boolean; look?: HomeLook; due?: number | null };

function Sandbox({ which, bare, role, skeleton, push, look = HOME_LOOK, due = null }: SandboxProps) {
  const [world] = useState(() => makeWorld(which, role, push, due));
  const { day, shim, client } = world;
  const [sent, setSent] = useState(0);

  useEffect(() => {
    // «дела не прочитались»: the server is back by the time «Повторить» is pressed — the press reads the day
    if (which !== "failed") return;
    const heal = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-state='failed'] button")) shim.setFailing(false);
    };
    document.addEventListener("click", heal, true);
    return () => document.removeEventListener("click", heal, true);
  }, [which, shim]);

  useEffect(() => {
    // «нет связи»: the day is read once, then the network goes — the screen keeps what it has
    const timer = which === "offline" ? setTimeout(() => (shim.setOffline(true), onlineManager.setOnline(false)), 1_500) : null;
    return () => {
      if (timer) clearTimeout(timer);
      // the answers stay installed: strict mode mounts twice, and the next case comes by a full load
      if (which !== "offline") return;
      shim.setOffline(false);
      onlineManager.setOnline(true);
    };
  }, [which, shim]);

  const land = (row: Row | null) => landRow(client, row);
  // the socket's fold (М-3): the writes of one transaction land as the row's last state
  const [fold] = useState(() => createFold<Change>((payload) => landRow(client, payload.new)));
  const events: { label: string; run: () => void }[] = [
    {
      label: "+ задача",
      run: () => {
        day.tasks.unshift(incomingTask(day, sent + 1));
        setSent(sent + 1);
        void client.invalidateQueries({ queryKey: taskKeys.board() });
      },
    },
    {
      // three orders in one read — a heap: the screen says it once and the phone answers once
      label: "+ 3 задачи",
      run: () => {
        for (let n = 1; n <= 3; n += 1) day.tasks.unshift(incomingTask(day, sent + n));
        setSent(sent + 3);
        void client.invalidateQueries({ queryKey: taskKeys.board() });
      },
    },
    { label: "вернул", run: () => land(fromDirector.rework(day)) },
    { label: "принял", run: () => land(fromDirector.approve(day)) },
    { label: "отозвал", run: () => land(fromDirector.revoke(day)) },
    { label: "срок +3 ч", run: () => land(fromDirector.moveDeadline(day)) },
    // the person's own hand-in, landed from their other phone: in `?case=last` it is the one that closes the day
    { label: "сдал", run: () => land(handInNext(day)) },
    // the chain of a department's order (D-269): the head accepts — the card stays and its words turn;
    // the director closes the order above — «Готово»; or sends it back to the head
    { label: "рук. принял", run: () => land(fromHead.accept(day)) },
    { label: "дир. принял выше", run: () => land(fromDirector.closeAbove(day)) },
    { label: "дир. вернул выше", run: () => land(fromDirector.returnAbove(day)) },
    {
      // a returned order handed in from the other phone: two writes of one transaction, 56 ms apart,
      // through the socket's fold (М-3) — the card goes straight to «На проверке»
      label: "сдал возврат",
      run: () => {
        const pair = handInReturned(day);
        if (!pair) return;
        fold.push({ eventType: "UPDATE", new: pair[0] });
        setTimeout(() => fold.push({ eventType: "UPDATE", new: pair[1] }), 56);
      },
    },
    {
      // the same two writes landed one by one, as without the fold: the half-way state shows for a moment
      label: "сдал возврат без свёртки",
      run: () => {
        const pair = handInReturned(day);
        if (!pair) return;
        land(pair[0]);
        setTimeout(() => land(pair[1]), 56);
      },
    },
    {
      // points come in as the socket lands them: «+5» by the points tile, or at the ring of a closed day
      label: "очки +5",
      run: () => {
        awardPoints(day, 5);
        landPoints(5);
        void client.invalidateQueries({ queryKey: ["points"] });
      },
    },
    {
      label: "+ эфир",
      run: () => {
        day.announcements.unshift({ id: `5e0000a${sent + 2}`, company_id: COMPANY_ID, author_id: BOSS_ID, audio_path: null, created_at: new Date().toISOString(), transcript: "Всем: с понедельника пропуска на объект только по новым спискам.", author: { full_name: "Тимур Сапаров" }, acks: [] });
        setSent(sent + 1);
        void client.invalidateQueries({ queryKey: etherKeys.feed });
      },
    },
  ];

  const query = (next: { case?: HomeCase; role?: "employee" | "manager"; push?: boolean; look?: HomeLook }) =>
    `?case=${next.case ?? which}${(next.role ?? role) === "manager" ? "&role=manager" : ""}${(next.push ?? push) ? "&push=on" : ""}${(next.look ?? look) === HOME_LOOK ? "" : `&look=${next.look ?? look}`}`;

  return (
    <QueryClientProvider client={client}>
      <div className="app-shell flex min-h-dvh flex-col" data-testid="home-sandbox" data-case={which} data-role={role}>
        {bare ? null : (
          <nav className="flex flex-col gap-1.5 border-b border-border/60 px-3 py-2 font-mono text-[11px] leading-4 text-muted" data-testid="home-sandbox-strip">
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {HOME_CASES.map((name) => (
                <a key={name} href={query({ case: name })} className={name === which ? "text-text underline underline-offset-2" : ""} title={CASE_CAPTION[name]}>
                  {name}
                </a>
              ))}
              <a href={query({ role: role === "manager" ? "employee" : "manager" })} className="text-accent">
                {role === "manager" ? "→ сотрудник" : "→ руководитель"}
              </a>
              <a href={query({ push: !push })} className="text-accent" data-testid="sandbox-push">
                {push ? "→ пуши выключены" : "→ пуши включены"}
              </a>
              <a href={query({ look: look === "calm" ? "glow" : "calm" })} className="text-accent" data-testid="sandbox-look">
                {look === "calm" ? "→ вид «как сейчас»" : "→ плоский вид"}
              </a>
              <a href={`/dev/home-looks?case=${which}`} className="text-accent">
                два вида рядом
              </a>
              <a href="?view=kit" className="text-accent">
                кит
              </a>
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              <span>директор:</span>
              {events.map((event) => (
                <button key={event.label} type="button" className="min-h-[24px] text-text underline underline-offset-2" onClick={event.run} data-testid={`sandbox-${event.label}`}>
                  {event.label}
                </button>
              ))}
            </div>
          </nav>
        )}
        {/* the brand bar of the home tab, as `AppHeader` draws it for the team */}
        <header className="border-b border-transparent px-4" style={{ paddingTop: 8, paddingBottom: 8 }}>
          <div className="mx-auto grid max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="ml-1.5 flex translate-y-[2px] justify-self-start">
              <PulseMark />
            </div>
            <span />
            <span className="flex shrink-0 items-center gap-2 justify-self-end">
              <span className="flex min-w-0 flex-col items-end whitespace-nowrap">
                <span className="max-w-[110px] truncate text-[13px] leading-4 text-muted">{firstNameOf(day.me.fullName)}</span>
                <HeaderPoints userId={ME_ID} />
              </span>
              <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-bg" style={{ background: "linear-gradient(135deg, var(--accent), #1FA88F)" }}>
                {initialsOf(day.me.fullName)}
              </span>
            </span>
          </div>
        </header>
        {skeleton ? <FeedSkeleton /> : <EmployeeHome me={day.me} look={look} />}
        <TabBar role="employee" />
      </div>
    </QueryClientProvider>
  );
}
