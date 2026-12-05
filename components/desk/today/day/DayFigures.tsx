"use client";

import { BellRing, Check, ClipboardCheck, MonitorUp, TrendingUp, Trophy } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { afterWindow, beforeWindow, type ReminderReader } from "@/components/desk/reports/RollCall";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { toast } from "@/components/ui/Toast";
import { useRemindDailyReport } from "@/lib/daily-report/actions";
import { shortHm, timeOf } from "@/lib/daily-report/format";
import { reminderWho, reportsHand } from "@/lib/daily-report/hand";
import { useReportSettings } from "@/lib/daily-report/queries";
import type { DailyReportReminder, TeamDay, TeamDayRow } from "@/lib/daily-report/types";
import { springs } from "@/lib/design/tokens";
import { topOf } from "@/lib/desk/home";
import { shortName } from "@/lib/people/names";
import type { RatingRow } from "@/lib/points/queries";
import { DELIVERY_WINDOW_DEFAULTS } from "@/lib/settings-plain";
import { pluralRu } from "@/lib/tasks/status-text";
import { useTvControl } from "@/lib/tv/mutations";
import { useNow } from "@/lib/useNow";

import { Card, Ghost, Head, Person, Pill } from "./kit";

/*
 * «Отчёты» and «Неделя» of the «День» column (D-196, D-250): one big figure each. A figure rolls
 * when it grows (RollingNumber, D-45: a fall changes at once). The day's reports: the figure, a
 * segment a person, and two labelled rows of circles — who handed in, who not yet; a person's
 * circle moves from one row to the other as they hand in; «Напомнить» in the head reminds everyone
 * still owing it (D-251). The week: a race where every racer's circle rides their track at their
 * share of the leader's points, the crown flies to a new leader. Every figure is the same query as
 * before (D-152, D-123).
 */

const HAND_ORDER: Partial<Record<TeamDayRow["state"], number>> = { submitted: 0, pending: 1, missed: 2 };
const HAND_WORD: Partial<Record<TeamDayRow["state"], string>> = { submitted: "сдал отчёт", missed: "нет отчёта", pending: "ещё не сдал" };
/** A row of circles: their size and the room between them (today-figures.css, `.day-faces`). */
const FACE = 24;
const FACE_GAP = 8;
/** A row stands at most this many lines; the rest are «+N». */
const FACE_LINES = 2;
/** How long the circles' first showing lasts: a circle that comes later is a move, not an arrival. */
const ARRIVE_MS = 900;

/**
 * The day's reports, «3/9» (D-152): the figure, a segment a person, «сдали» and «ещё нет» as rows of
 * circles; for the one who may remind (D-251), «Напомнить» in the head for everyone still owing it.
 */
export function ReportsTile({
  day,
  index,
  remind = null,
  now,
}: {
  day: TeamDay;
  index: number;
  /**
   * Who reads the tile, when he may press «Напомнить» (`reportsHand(role).remind`: the director, a
   * head for his branch): his role and id say whose the receipt is. null — no button.
   */
  remind?: ReminderReader | null;
  /** the screen's minute: the delivery window is read against it; absent — the tile's own clock */
  now?: Date;
}) {
  const due = day.rows.filter((row) => row.state === "submitted" || row.state === "pending" || row.state === "missed");
  const handed = due.filter((row) => row.state === "submitted").length;
  const missed = due.filter((row) => row.state === "missed").length;
  const all = due.length > 0 && handed === due.length;
  // handed in first, then not yet, then missed: the bar reads left to right as the day did
  const bar = [...due].sort((a, b) => (HAND_ORDER[a.state] ?? 3) - (HAND_ORDER[b.state] ?? 3));
  // who handed in, in the order they did — the next one takes the end of the row
  const done = due.filter((row) => row.state === "submitted").sort((a, b) => (a.report?.submitted_at ?? "").localeCompare(b.report?.submitted_at ?? ""));
  // who not yet: a missed report first, in its red ring
  const waiting = due.filter((row) => row.state !== "submitted").sort((a, b) => Number(b.state === "missed") - Number(a.state === "missed"));
  const arrive = useArrive();
  // the circles fly between the rows of this tile only
  const group = useId();
  const quiet = !day.workday ? "Сегодня не рабочий день — отчёты не ждём" : due.length === 0 ? "Сегодня отчёт сдавать некому" : null;
  // a reminder is about today, to those who still may hand it in: a missed day is closed
  const owing = waiting.filter((row) => row.state === "pending" && !row.gone);
  const reminds = Boolean(remind && reportsHand(remind.role)?.remind) && day.today && day.workday && owing.length > 0;
  return (
    <Card ink="ok" ok={all} index={index} testId="today-reports">
      <Head icon={ClipboardCheck} sign="reports" title="Отчёты" href="/desk/reports">
        {missed > 0 ? <Pill ink="pencil">нет отчёта · {missed}</Pill> : null}
        {/* keyed by the day: what was pressed yesterday is not remembered over today's people */}
        {reminds && remind ? <RemindAll key={day.date} owing={owing} reader={remind} now={now} /> : null}
      </Head>
      {quiet ? (
        <p className="py-2 text-[13px] leading-5 day-muted">{quiet}</p>
      ) : (
        <div className="flex flex-col gap-2.5 pb-1" data-testid="today-reports-day">
          <span className="flex items-baseline gap-2">
            <span className="day-figure nums">
              <RollingNumber value={handed} />
              <span className="day-figure-of">/{due.length}</span>
            </span>
            <span className="text-[12px] day-muted">{all ? "все сдали" : handed === 0 ? "пока никто не сдал" : "сдали"}</span>
          </span>
          <span className="day-segs" data-all={all ? "" : undefined} role="img" aria-label={`Сдали ${handed} из ${due.length}`}>
            {bar.map((row, i) => (
              <span
                key={row.user_id}
                className="day-seg"
                title={`${shortName(row.full_name)} — ${HAND_WORD[row.state] ?? ""}`}
                style={{ "--i": i, "--on": row.state === "pending" ? 0 : 1, "--seg": row.state === "missed" ? "var(--pencil)" : "var(--ok-ink)" } as CSSProperties}
              >
                <i />
              </span>
            ))}
          </span>
          {/* one circle a person, in one of two rows: handing in moves it across */}
          <LayoutGroup id={`today-reports-${group}`}>
            <div className="day-hands" data-arrive={arrive ? "" : undefined}>
              {done.length > 0 ? <HandRow label="сдали" rows={done} /> : null}
              {waiting.length > 0 ? <HandRow label="ещё нет" rows={waiting} /> : null}
            </div>
          </LayoutGroup>
        </div>
      )}
    </Card>
  );
}

/** The route takes at most this many people a call (`/api/reports/remind`); the rest stay on the button for the next press. */
const REMIND_AT_ONCE = 100;
/** How long «Напомнил» stands on the button before the receipt takes its place. */
const DONE_MS = 1600;
/** The delivery window when the company's settings have not come yet: the schema's own default. */
const DEFAULT_HOURS = DELIVERY_WINDOW_DEFAULTS;

/** The day's latest reminder: the rows' own, or the press of this tile while the rows are not back yet. */
function latestOf(reminders: readonly (DailyReportReminder | null | undefined)[]): DailyReportReminder | null {
  let latest: DailyReportReminder | null = null;
  for (const one of reminders) if (one && (!latest || Date.parse(one.at) > Date.parse(latest.at))) latest = one;
  return latest;
}

/**
 * «Напомнить» on the tile (D-251): the move of «Отчёты» (D-183 — «Напомнить всем» of the roll call)
 * without leaving «Сегодня», through the same mutation and so the same rules: one push a person a
 * day, the evening sweep's own included; a head reminds his branch only; before the delivery window
 * the pushes wait for its start; after it nothing goes (a push would come tomorrow, about a day that
 * is over), so the button is not offered. One press reminds everyone who still owes today's report
 * and has not been reminded today; it says «Напомнил» with a check for a moment (the mutation's toast
 * says to how many), then gives way to the receipt — whose reminder and when — off until tomorrow.
 */
function RemindAll({ owing, reader, now }: { owing: readonly TeamDayRow[]; reader: ReminderReader; now?: Date }) {
  const remind = useRemindDailyReport();
  const settings = useReportSettings();
  const clock = useNow();
  const at = now ?? clock;
  // answered here, the day's rows not back yet: nobody is offered twice meanwhile
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  // this press, as the receipt says it until the rows carry it
  const [pressed, setPressed] = useState<DailyReportReminder | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);

  const hours = settings.data?.delivery_window ?? DEFAULT_HOURS;
  const late = afterWindow(at, hours);
  const early = beforeWindow(at, hours);
  const askable = owing.filter((row) => !row.reminded && !answered.has(row.user_id));
  const reminded = owing.filter((row) => row.reminded);
  const latest = latestOf([...reminded.map((row) => row.reminded), pressed]);
  const asker = reader.role === "manager" ? "Руководитель" : "Директор";

  const send = () => {
    const ids = askable.slice(0, REMIND_AT_ONCE).map((row) => row.user_id);
    if (ids.length === 0 || remind.isPending) return;
    remind.mutate(
      { userIds: ids },
      {
        onSuccess: (answer) => {
          // reminded, or not to be reminded today (already, handed in, away); a shut window leaves them offered
          const settled = [...answer.reminded, ...answer.skipped.filter((item) => item.reason !== "late").map((item) => item.user_id)];
          setAnswered((was) => new Set([...was, ...settled]));
          if (answer.reminded.length === 0) return;
          setPressed({ at: new Date().toISOString(), by: reader.role === "manager" ? "manager" : "director", by_id: reader.userId ?? null, sent_at: null, seen_at: null });
          setDone(true);
        },
      },
    );
  };

  // «напомнил 17:40», «авто 18:00», «директор напомнил 17:40» — the receipt of the reports' roll call
  const receipt = latest ? `${reminderWho(latest, reader)} ${timeOf(latest.at)}` : null;
  const seen = reminded.filter((row) => row.reminded?.seen_at).length;
  const queued = reminded.filter((row) => !row.reminded?.sent_at).length;
  const receiptTitle = receipt
    ? [
        receipt.charAt(0).toUpperCase() + receipt.slice(1),
        reminded.length > 0 ? `увидели ${seen} из ${reminded.length}` : null,
        early && queued > 0 ? `уйдёт в ${shortHm(hours.from)}` : null,
        "второй раз сегодня не шлю",
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  if (done) {
    return (
      <Ghost icon={Check} done onPress={() => undefined} title={receiptTitle} testId="today-reports-remind">
        Напомнил
      </Ghost>
    );
  }
  if (askable.length > 0 && !late) {
    const one = askable.length === 1 ? askable[0] : null;
    const title = [
      early
        ? `${askable.length > 1 ? "Пуши уйдут" : "Пуш уйдёт"} в ${shortHm(hours.from)} — ночью не будим`
        : one
          ? `Один пуш: «${asker} ждёт отчёт за день» — ${shortName(one.full_name)}`
          : `Один пуш каждому, кто ещё не сдал: «${asker} ждёт отчёт за день» — ${askable.length} ${pluralRu(askable.length, ["человек", "человека", "человек"])}`,
      receipt ? `остальным: ${receipt}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <Ghost icon={BellRing} onPress={send} disabled={remind.isPending} title={title} testId="today-reports-remind">
        {askable.length > 1 ? `Напомнить · ${askable.length}` : "Напомнить"}
      </Ghost>
    );
  }
  // everyone owing it was reminded today: when, and nothing more until tomorrow
  if (receipt) {
    return (
      <Ghost icon={BellRing} disabled onPress={() => undefined} title={receiptTitle} testId="today-reports-remind">
        {receipt}
      </Ghost>
    );
  }
  return null;
}

/** true for the tile's first showing: the circles pop in once; a circle that comes later only moves. */
function useArrive(): boolean {
  const [arrive, setArrive] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setArrive(false), ARRIVE_MS);
    return () => clearTimeout(timer);
  }, []);
  return arrive;
}

/** How many circles a line of the row holds, by the row's own width. */
function usePerLine() {
  const ref = useRef<HTMLSpanElement>(null);
  const [perLine, setPerLine] = useState(9);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setPerLine(Math.max(1, Math.floor((node.clientWidth + FACE_GAP) / (FACE + FACE_GAP))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, perLine };
}

/** A labelled row of circles, at most two lines of them, the rest «+N». */
function HandRow({ label, rows }: { label: string; rows: readonly TeamDayRow[] }) {
  const { ref, perLine } = usePerLine();
  const room = perLine * FACE_LINES;
  const cut = rows.length > room ? room - 1 : rows.length;
  const hidden = rows.slice(cut);
  return (
    <div className="day-hands-row">
      <span className="day-hands-label">{label}</span>
      <span ref={ref} className="day-faces">
        {rows.slice(0, cut).map((row) => (
          <motion.span
            key={row.user_id}
            layoutId={row.user_id}
            layout="position"
            transition={springs.object}
            className="day-hand"
            data-state={row.state}
            title={`${shortName(row.full_name)} — ${HAND_WORD[row.state] ?? ""}`}
          >
            <Person id={row.user_id} name={row.full_name} size={FACE} />
          </motion.span>
        ))}
        {hidden.length > 0 ? (
          <span className="day-hand-more nums" title={hidden.map((row) => shortName(row.full_name)).join(", ")}>
            +{hidden.length}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** «Отчёты» when the day did not load: the tile stays, with what happened in it. */
export function ReportsFailedTile({ note, index }: { note: ReactNode; index: number }) {
  return (
    <Card ink="ok" index={index} testId="today-reports">
      <Head icon={ClipboardCheck} sign="reports" title="Отчёты" href="/desk/reports" />
      {note}
    </Card>
  );
}

/** The crown: lucide's own outline, filled. */
function CrownGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" />
    </svg>
  );
}

/** How many of the week stand on the tile: the leader big, two behind. */
const RACERS = 3;
/** A racer's circle: the leader's, the others'. */
const LEAD_FACE = 34;
const RACER_FACE = 22;

/**
 * «Неделя» (D-123, D-196, D-250): the week's top as a race — each racer a row: the name, a thin
 * track with their circle standing on it at their share of the leader's points (it glides when the
 * points change), the number. The leader's circle is bigger and wears the crown; an overtake
 * changes the rows' places and the crown flies to the new leader, who breathes one gold ring.
 * «На экран» puts the week's five on the wall. Only where the company plays the points game; with
 * no points this week the screen draws no tile (TodayScreen).
 */
export function WeekTile({
  rows,
  index,
  branch = false,
}: {
  rows: readonly RatingRow[];
  index: number;
  /** a head's «Неделя отдела» (D-245): his branch's race, no «На экран», no way into «Рейтинг» */
  branch?: boolean;
}) {
  const control = useTvControl();
  const racers = useMemo(() => topOf(rows, RACERS), [rows]);
  const top = Math.max(1, racers[0]?.points ?? 1);
  const leader = racers[0]?.user_id;
  // a new leader breathes one gold ring; the leader the screen opened with does not
  const [firstLeader] = useState(leader);
  const crowned = leader !== firstLeader;
  const [onWall, setOnWall] = useState(false);
  useEffect(() => {
    if (!onWall) return;
    const timer = window.setTimeout(() => setOnWall(false), 1600);
    return () => clearTimeout(timer);
  }, [onWall]);
  // the crown flies between the rows of this tile only
  const group = useId();
  return (
    <Card ink="gold" index={index} testId="home-rating">
      <Head icon={Trophy} sign="rating" title={branch ? "Неделя отдела" : "Неделя"} href={branch ? undefined : "/desk/rating"}>
        {branch ? null : (
          <Ghost
            icon={onWall ? Check : MonitorUp}
            done={onWall}
            disabled={control.isPending}
            onPress={() =>
              control.mutate(
                { scene: "rating", rating: "week" },
                {
                  onSuccess: () => {
                    setOnWall(true);
                    toast("На стене — рейтинг недели");
                  },
                },
              )
            }
            title="Показать пятёрку недели на экране в офисе"
            testId="home-rating-wall"
          >
            {onWall ? "На стене" : "На экран"}
          </Ghost>
        )}
      </Head>
      <LayoutGroup id={`today-week-${group}`}>
        <ol className="day-race" data-testid="home-rating-list">
          {racers.map((row, place) => {
            const first = place === 0;
            const share = Math.max(0, Math.min(1, row.points / top));
            return (
              <motion.li
                key={row.user_id}
                layout="position"
                transition={springs.object}
                className="day-racer"
                data-first={first ? "" : undefined}
                style={{ "--share": share, "--face": `${first ? LEAD_FACE : RACER_FACE}px` } as CSSProperties}
                data-testid="home-rating-row"
              >
                <span className="day-racer-name" title={row.display_name}>
                  {shortName(row.display_name)}
                </span>
                {/* the track: filled up to the circle, the circle standing at the racer's share */}
                <span className="day-track" title={`${shortName(row.display_name)} — ${row.points}`}>
                  <i aria-hidden className="day-track-fill" />
                  <span className="day-ride">
                    <span className="day-racer-face">
                      <Person id={row.user_id} name={row.display_name} size={first ? LEAD_FACE : RACER_FACE} />
                      {first ? (
                        <motion.span layoutId="today-crown" transition={springs.alive} className="day-crown" style={{ x: "-50%", y: "-62%", rotate: -8 }} title="1 место">
                          <CrownGlyph />
                        </motion.span>
                      ) : null}
                      {first && crowned ? <span key={leader} aria-hidden className="day-lead-ring" /> : null}
                    </span>
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="day-racer-score nums">
                    <RollingNumber value={row.points} />
                  </span>
                  {first && row.delta_vs_prev > 0 ? (
                    <span className="nums inline-flex items-center gap-0.5 text-[11px]" style={{ color: "var(--ok-ink)" }} title={`На ${row.delta_vs_prev} больше, чем за прошлую неделю`}>
                      <TrendingUp size={11} aria-hidden />
                      {row.delta_vs_prev}
                    </span>
                  ) : null}
                </span>
              </motion.li>
            );
          })}
        </ol>
      </LayoutGroup>
    </Card>
  );
}
