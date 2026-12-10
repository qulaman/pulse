"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { MyReportView } from "@/components/daily-report/MyReportView";
import type { Pop } from "@/components/daily-report/PointsPop";
import type { DailyReport, DailyReportTask, DailyReportWorkTask, MyDailyReportDay, SubmitDailyReportInput } from "@/lib/daily-report/types";

/**
 * Component sandbox (D-270): the form of /report — «Отчёт за день» — on made-up days; nothing is read
 * from or written to the server. `?case=` empty | work (the default, four in hand — no fold) | many
 * (seven — three and «Ещё 4») | many-written | submitted | checked | old | off | late (the report's
 * load comes 1.2 s after the screen) | late-report (the whole report does). «Сдать» / «Сохранить» play here alone: the day takes the report, «+1» rises on the first one,
 * and the body that would have gone to POST /api/daily-report stands under the form
 * (`sandbox-sent`). The form keeps its draft under the one key of /report in this browser — a draft
 * typed here replaces one typed on /report at the same address.
 */

const TODAY = "2026-11-18";
/** 17:40 in Aqtobe — the evening of the day, when the form is filled in. */
const NOW = new Date(`${TODAY}T17:40:00+05:00`);

const closed = (id: string, title: string, done = false): DailyReportTask => ({
  id,
  title,
  status: done ? "done" : "pending_review",
  completed_at: `${TODAY}T12:10:00+05:00`,
  closed_at: done ? `${TODAY}T15:00:00+05:00` : null,
  on_time: true,
});

const inHand = (id: string, title: string, deadline: string | null, status: DailyReportWorkTask["status"] = "accepted"): DailyReportWorkTask => ({
  id,
  title,
  status,
  deadline,
});

const IN_WORK: DailyReportWorkTask[] = [
  inHand("w1", "Смета по второму корпусу", "2026-11-17T18:00:00+05:00"),
  inHand("w2", "Акт сверки с «Кровля-Сервис»", `${TODAY}T19:00:00+05:00`),
  inHand("w3", "Заявка на технику на следующую неделю — уточнить у прораба объёмы", "2026-11-21T12:00:00+05:00", "rework"),
  inHand("w4", "Приёмка цемента", null),
];

const MANY: DailyReportWorkTask[] = [
  ...IN_WORK,
  inHand("w5", "Документы по приёмке", "2026-11-25T18:00:00+05:00"),
  inHand("w6", "Объезд объектов", null, "in_progress"),
  inHand("w7", "Смета", "2026-11-19T10:00:00+05:00"),
];

function report(over: Partial<DailyReport> = {}): DailyReport {
  return {
    id: "r1",
    user_id: "u1",
    report_date: TODAY,
    status: "submitted",
    arrived_at: null,
    left_at: null,
    summary: "Сверил объёмы по кровле с подрядчиком, расхождение 14 м² — акт переделывают.\nАкт сверки с «Кровля-Сервис» — ждём подпись.",
    tasks: [],
    in_work: IN_WORK,
    day_load: "hard",
    submitted_at: `${TODAY}T17:12:00+05:00`,
    updated_at: `${TODAY}T17:12:00+05:00`,
    points: 1,
    excused_at: null,
    excused_reason: null,
    seen_at: null,
    checked_at: null,
    checked_by: null,
    changed_after_check_at: null,
    ...over,
  };
}

function day(over: Partial<MyDailyReportDay> = {}): MyDailyReportDay {
  return {
    date: TODAY,
    today: true,
    workday: true,
    holiday: false,
    enabled: true,
    report: null,
    tasks: [closed("t1", "Заявка на крепёж", true), closed("t2", "Фото фасада для заказчика")],
    in_work: IN_WORK,
    suggest: { arrived_at: `${TODAY}T09:00:00+05:00`, left_at: `${TODAY}T17:40:00+05:00` },
    points: { enabled: true, reward: 1, penalty: 10 },
    ...over,
  };
}

const CASES: Record<string, MyDailyReportDay> = {
  empty: day({ tasks: [], in_work: [] }),
  work: day(),
  // seven in hand: three and «Ещё 4»
  many: day({ in_work: MANY }),
  // seven in hand, the sixth written in the saved words: it stays in sight past the three, «Ещё 3»
  "many-written": day({
    in_work: MANY,
    report: report({ in_work: MANY, summary: "Объезд объектов — второй корпус и склад, замечаний нет", day_load: null }),
  }),
  submitted: day({ report: report({ tasks: [closed("t1", "Заявка на крепёж", true)] }) }),
  checked: day({
    report: report({ seen_at: `${TODAY}T17:30:00+05:00`, checked_at: `${TODAY}T17:35:00+05:00`, checked_by: "d1", tasks: [closed("t1", "Заявка на крепёж", true)] }),
  }),
  // a base before D-270: no `in_work`, no `day_load`
  old: day({ in_work: undefined, report: null }),
  off: day({ enabled: false }),
  // the screen opened from a stale cache — the report without its load — and the read lands later
  late: day({ report: report({ day_load: undefined }) }),
  // the screen opened from a stale cache without the report at all, and the read brings it
  "late-report": day(),
};

/** What the read brings `LATE_MS` after the screen opened, for the `late` cases. */
const LATER: Partial<Record<string, MyDailyReportDay>> = {
  late: day({ report: report({ day_load: "hard" }) }),
  "late-report": day({ report: report({ day_load: "hard" }) }),
};
const LATE_MS = 1200;

const noStore = () => () => undefined;

export default function ReportFormSandbox() {
  // the address is the browser's: nothing is drawn on the server, so the form starts on its own case
  const search = useSyncExternalStore(noStore, () => window.location.search, () => null);
  if (search === null) return null;
  const name = new URLSearchParams(search).get("case") ?? "work";
  return <Played key={name} start={CASES[name] ?? CASES.work} later={LATER[name]} />;
}

/** One case, the submit played on the phone alone; `later` — the day a late read brings. */
function Played({ start, later }: { start: MyDailyReportDay; later?: MyDailyReportDay }) {
  const [current, setCurrent] = useState(start);
  const [pop, setPop] = useState<Pop | null>(null);
  const [sent, setSent] = useState<SubmitDailyReportInput | null>(null);

  useEffect(() => {
    if (!later) return;
    const timer = window.setTimeout(() => setCurrent(later), LATE_MS);
    return () => window.clearTimeout(timer);
  }, [later]);

  const onSubmit = (input: SubmitDailyReportInput) => {
    setSent(input);
    const was = current.report?.status === "submitted" ? current.report : null;
    const at = new Date().toISOString();
    // as the base does: the same words keep the director's marks, new ones take them off
    const kept = was && (was.summary ?? "").trim() === input.summary.trim() ? was : null;
    setCurrent({
      ...current,
      report: report({
        seen_at: kept?.seen_at ?? null,
        checked_at: kept?.checked_at ?? null,
        checked_by: kept?.checked_by ?? null,
        changed_after_check_at: kept ? (kept.changed_after_check_at ?? null) : was?.checked_at ? at : null,
        summary: input.summary,
        tasks: current.tasks,
        in_work: current.in_work ?? [],
        day_load: input.day_load === "" ? null : (input.day_load ?? was?.day_load ?? null),
        submitted_at: was?.submitted_at ?? at,
        updated_at: at,
        points: was?.points ?? 1,
      }),
    });
    if (!was) setTimeout(() => setPop({ key: Date.now(), amount: 1 }), 350);
  };

  return (
    <>
      <MyReportView day={current} history={[]} now={NOW} onSubmit={onSubmit} pop={pop} />
      <pre className="mx-auto mb-24 w-full max-w-lg whitespace-pre-wrap break-all px-5 text-[12px] leading-4 text-muted" data-testid="sandbox-sent">
        {sent ? JSON.stringify({ ...sent, client_request_id: "…" }) : "ничего не отправлено"}
      </pre>
    </>
  );
}
