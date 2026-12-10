"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { lookOf, type CrewTask } from "@/lib/idle/look";
import type { Member } from "@/lib/idle/people";
import { useIngestStore, type IngestStage } from "@/lib/store/ingest";

import { ERRAND_STEPS, NEWS, taskOf, teamOf, type News, type TeamSize } from "./fixtures";
import { Scene } from "./Scene";

const NEWS_MS = 9_000;
/** An accepted task stays on the board for a moment, as the real cache keeps it until the next fetch. */
const DONE_MS = 2_500;
/** The voice pipeline played by timers: each stage and when it starts after the tap that ends the phrase, ms. */
const PIPELINE: [IngestStage, number][] = [
  ["uploading", 0],
  ["transcribing", 500],
  ["parsing", 1_400],
  ["sending", 2_400],
];
const LANDED_MS = 3_300;

/** What can happen to a task: the director's and the employees' moves. */
const MOVES = ["+ Дать задачу", "Принял", "Вопрос", "Ответил", "Не могу", "Просрочка", "Сдал", "Принять работу"] as const;
type Move = (typeof MOVES)[number];

const anyOf = <T,>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];
const inWork = (t: CrewTask) => t.status === "accepted" || t.status === "rework";

/**
 * The voice store with its microphone and network taken out, for as long as the sandbox is on the
 * screen: a pull down «records», the tap that ends the phrase plays the stages by timers and the
 * phrase «lands». The voice level is a made-up wave written where the lever writes the real one.
 */
function useFakeVoice(onLanded: () => void) {
  useEffect(() => {
    const store = useIngestStore;
    const real = store.getState();
    const kept = { startVoice: real.startVoice, stopVoice: real.stopVoice, cancelVoice: real.cancelVoice };
    let timers: ReturnType<typeof setTimeout>[] = [];
    let level: ReturnType<typeof setInterval> | null = null;
    const quiet = () => {
      if (level) clearInterval(level);
      level = null;
    };
    const clear = () => {
      for (const timer of timers) clearTimeout(timer);
      timers = [];
      quiet();
    };
    const atRest = { stage: "idle" as const, address: null, toSecretary: false, recordingStartedAt: null, error: null };
    store.setState({
      startVoice: async (address, _pin, target) => {
        clear();
        store.setState({ stage: "recording", address: address ?? null, toSecretary: target === "secretary", recordingStartedAt: Date.now(), error: null });
        let tick = 0;
        level = setInterval(() => {
          tick += 1;
          const value = Math.min(1, Math.max(0, 0.35 + 0.3 * Math.sin(tick / 3) + 0.35 * Math.random()));
          for (const lever of document.querySelectorAll<HTMLElement>('[data-testid="mascot-lever"]')) lever.style.setProperty("--mascot-level", value.toFixed(3));
        }, 60);
      },
      stopVoice: async () => {
        if (store.getState().stage !== "recording") return;
        quiet();
        for (const [stage, ms] of PIPELINE) timers.push(setTimeout(() => store.setState({ stage, recordingStartedAt: null }), ms));
        timers.push(
          setTimeout(() => {
            store.setState(atRest);
            onLanded();
          }, LANDED_MS),
        );
      },
      cancelVoice: () => {
        clear();
        store.setState(atRest);
      },
    });
    return () => {
      clear();
      store.setState({ ...kept, ...atRest });
    };
  }, [onLanded]);
}

/**
 * /dev/pulse — the director's Пульс on a made-up company, in a phone's frame. The remote plays what
 * the screen answers to: the team's life, the news, the secretary's request, a phrase.
 */
export function PulseSandbox() {
  const [remote, setRemote] = useState(true);
  const [rest, setRest] = useState<"sleeping" | "alert">("sleeping");
  const [size, setSize] = useState<TeamSize>(8);
  const [people, setPeople] = useState<Member[]>(() => teamOf(8));
  const [auto, setAuto] = useState(false);
  const [news, setNews] = useState<News | null>(null);
  const [step, setStep] = useState(0);
  const [acceptKey, setAcceptKey] = useState(0);
  const [onTheWay, setOnTheWay] = useState(0);
  const [cheerKey, setCheerKey] = useState(0);

  const landed = useCallback(() => setCheerKey((key) => key + 1), []);
  useFakeVoice(landed);

  // ---- the team's life: one move at a time ------------------------------------------------------
  const latest = useRef(people);
  useLayoutEffect(() => {
    latest.current = people;
  });
  const update = useCallback(
    (personId: string, change: (tasks: CrewTask[]) => CrewTask[]) => setPeople((list) => list.map((p) => (p.id === personId ? { ...p, tasks: change(p.tasks) } : p))),
    [],
  );
  const edit = useCallback(
    (match: (t: CrewTask) => boolean, change: (t: CrewTask) => CrewTask | null): string | null => {
      const hit = anyOf(latest.current.flatMap((p) => p.tasks.filter(match).map((t) => ({ p, t }))));
      if (!hit) return null;
      const next = change(hit.t);
      update(hit.p.id, (tasks) => (next ? tasks.map((t) => (t.id === hit.t.id ? next : t)) : tasks.filter((t) => t.id !== hit.t.id)));
      return hit.t.id;
    },
    [update],
  );
  const give = useCallback(() => {
    const list = latest.current;
    const target = anyOf(list.filter((p) => !lookOf(p.tasks).busy)) ?? anyOf(list);
    if (target) update(target.id, (tasks) => [...tasks, taskOf("sent")]);
  }, [update]);
  const approve = useCallback(() => {
    const doneId = edit((t) => t.status === "pending_review", (t) => ({ ...t, status: "done" }));
    if (doneId) setTimeout(() => edit((t) => t.id === doneId, () => null), DONE_MS);
  }, [edit]);
  const move = useCallback(
    (caption: Move) => {
      if (caption === "+ Дать задачу") give();
      else if (caption === "Принял") edit((t) => t.status === "sent", (t) => ({ ...t, status: "accepted" }));
      else if (caption === "Вопрос") edit((t) => (inWork(t) || t.status === "sent") && !t.question, (t) => ({ ...t, question: "Какой адрес склада?" }));
      else if (caption === "Ответил") edit((t) => Boolean(t.question) || t.unread, (t) => ({ ...t, question: null, unread: false }));
      else if (caption === "Не могу") edit((t) => t.status === "sent" || t.status === "accepted", (t) => ({ ...t, status: "declined", reason: "нет машины", question: null }));
      else if (caption === "Просрочка") edit((t) => inWork(t) && !t.overdue, (t) => ({ ...t, overdue: true }));
      else if (caption === "Сдал") edit(inWork, (t) => ({ ...t, status: "pending_review", question: null }));
      else approve();
    },
    [give, edit, approve],
  );
  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => move(anyOf([...MOVES])!), 2_200);
    return () => clearInterval(timer);
  }, [auto, move]);

  // ---- the news: up for its time, then gone ---------------------------------------------------
  const newsSerial = useRef(0);
  const say = (line: Omit<News, "id">) => {
    newsSerial.current += 1;
    setNews({ ...line, id: `news-${newsSerial.current}` });
  };
  const newsId = news?.id ?? null;
  useEffect(() => {
    if (!newsId) return;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [newsId]);

  // ---- a phrase said without a finger: record a moment, then send -------------------------------
  const phrase = () => {
    const store = useIngestStore.getState();
    if (store.stage !== "idle") return;
    void store.startVoice();
    setTimeout(() => void useIngestStore.getState().stopVoice(), 2_600);
  };

  const errand = ERRAND_STEPS[step]!;
  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-bg">
      {remote ? (
        <aside className="no-bar absolute inset-y-0 left-0 z-50 flex w-[272px] flex-col gap-4 overflow-y-auto border-r border-border bg-surface px-3 pb-6 pt-3 min-[1100px]:static min-[1100px]:shrink-0" data-testid="pulse-remote">
          <div className="flex items-center justify-between">
            <p className="font-display text-[15px] font-semibold leading-5">Пульс · песочница</p>
            <button type="button" aria-label="Скрыть пульт" className="h-8 w-8 rounded-full text-[18px] text-muted" onClick={() => setRemote(false)}>
              ×
            </button>
          </div>
          <p className="text-[12px] leading-4 text-muted">
            Тап по знаку — шарики. Тап по шарику — карточка. Знак вниз — запись, тап — отправить, вверх — отмена. Знак вправо — секретарь. Тап по кружку — человек.
          </p>
          <Group title="Знак в покое">
            <Chip on={rest === "sleeping"} onClick={() => setRest("sleeping")}>
              Спит
            </Chip>
            <Chip on={rest === "alert"} onClick={() => setRest("alert")}>
              Насторожен
            </Chip>
          </Group>
          <Group title="Фраза">
            <Chip onClick={phrase}>Сказать и отправить</Chip>
          </Group>
          <Group title="Новость над знаком">
            {NEWS.map((item) => (
              <Chip key={item.caption} onClick={() => say(item.line)}>
                {item.caption}
              </Chip>
            ))}
          </Group>
          <Group title="Секретарь">
            {ERRAND_STEPS.map((item, index) => (
              <Chip
                key={item.caption}
                on={step === index}
                onClick={() => {
                  setStep(index);
                  if (item.phase === "doing") setAcceptKey((key) => key + 1);
                  // the request leaves for the secretary: one more on its way, then it has arrived
                  if (index === 1) {
                    setOnTheWay((count) => count + 1);
                    setTimeout(() => setOnTheWay((count) => Math.max(0, count - 1)), 1_500);
                  }
                }}
              >
                {item.caption}
              </Chip>
            ))}
          </Group>
          <Group title="Команда">
            {([8, 20, 40] as const).map((n) => (
              <Chip
                key={n}
                on={size === n}
                onClick={() => {
                  setSize(n);
                  setPeople(teamOf(n));
                }}
              >
                {n} чел.
              </Chip>
            ))}
            <Chip on={auto} onClick={() => setAuto((value) => !value)}>
              Жизнь сама
            </Chip>
          </Group>
          <Group title="Что происходит с задачами">
            {MOVES.map((caption) => (
              <Chip key={caption} onClick={() => move(caption)}>
                {caption}
              </Chip>
            ))}
          </Group>
        </aside>
      ) : (
        <button
          type="button"
          className="absolute left-2 top-2 z-50 rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-semibold"
          onClick={() => setRemote(true)}
          data-testid="pulse-remote-open"
        >
          Пульт
        </button>
      )}

      <div className="flex min-w-0 flex-1 items-center justify-center gap-8 px-2">
        <Frame>
          <Scene rest={rest} members={people} news={news} errand={errand} acceptKey={acceptKey} onTheWay={onTheWay} cheerKey={cheerKey} />
        </Frame>
      </div>
    </div>
  );
}

/** A phone's screen: the header's and the tab bar's room kept, so the face stands where it does on a phone. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full max-h-[900px] min-w-0 flex-col items-center py-2" data-testid="frame">
      <div className="relative flex min-h-0 w-[min(390px,100vw)] flex-1 flex-col overflow-hidden rounded-[32px] border border-border bg-bg">
        <header className="flex h-12 shrink-0 items-center px-5 font-display text-[17px] font-semibold">Пульс</header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        <nav className="flex h-[84px] shrink-0 items-start justify-center pt-2" aria-hidden>
          <span className="h-[60px] w-[300px] rounded-full border border-border bg-surface/70" />
        </nav>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

function Chip({ on = false, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold leading-4"
      style={{
        borderColor: on ? "color-mix(in srgb, var(--accent) 60%, var(--border))" : "var(--border)",
        background: on ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "var(--bg)",
        color: on ? "var(--text)" : "var(--text-muted)",
      }}
    >
      {children}
    </button>
  );
}
