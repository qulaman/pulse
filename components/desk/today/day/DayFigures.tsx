"use client";

import { Check, ClipboardCheck, MonitorUp, TrendingUp, Trophy } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { RollingNumber } from "@/components/ui/RollingNumber";
import { toast } from "@/components/ui/Toast";
import type { TeamDay, TeamDayRow } from "@/lib/daily-report/types";
import { springs } from "@/lib/design/tokens";
import { topOf } from "@/lib/desk/home";
import { shortName } from "@/lib/people/names";
import type { RatingRow } from "@/lib/points/queries";
import { useTvControl } from "@/lib/tv/mutations";

import { Card, Ghost, Head, Person, Pill } from "./kit";

/*
 * «Отчёты» and «Неделя» of the «День» column (D-196, D-250): one big figure each. A figure rolls
 * when it grows (RollingNumber, D-45: a fall changes at once). The day's reports: the figure, a
 * segment a person, and two labelled rows of circles — who handed in, who not yet; a person's
 * circle moves from one row to the other as they hand in. The week: a race where every racer's
 * circle rides their track at their share of the leader's points, the crown flies to a new leader.
 * Every figure is the same query as before (D-152, D-123).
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

/** The day's reports, «3/9» (D-152): the figure, a segment a person, «сдали» and «ещё нет» as rows of circles. */
export function ReportsTile({ day, index }: { day: TeamDay; index: number }) {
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
  return (
    <Card ink="ok" ok={all} index={index} testId="today-reports">
      <Head icon={ClipboardCheck} sign="reports" title="Отчёты" href="/desk/reports">
        {missed > 0 ? <Pill ink="pencil">нет отчёта · {missed}</Pill> : null}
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
