"use client";

import Link from "next/link";
import { useState } from "react";

import { Mascot } from "@/components/brand/Mascot";
import { AwardSheet, type AwardTarget } from "@/components/rating/AwardSheet";
import { DisputesBlock } from "@/components/rating/DisputesBlock";
import { Podium } from "@/components/rating/Podium";
import { PeriodChips } from "@/components/rating/PeriodChips";
import { PointsSheet } from "@/components/rating/PointsSheet";
import { Button } from "@/components/ui/Button";
import { RatingListBone } from "@/components/ui/PageSkeletons";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { formatNum } from "@/lib/desk/format";
import { shortName, initialsOf } from "@/lib/people/names";
import { usePeople } from "@/lib/people/queries";
import { useAwardPoints, useBalance, useRating, type RatingPeriod, type RatingRow } from "@/lib/points/queries";
import { myRatingWords, ratingLineView, ratingSummary } from "@/lib/points/rating-view";

const RING = ["var(--gold)", "#B8C2CC", "#C98A5B"];

function Delta({ value }: { value: number | null }) {
  if (!value) return null;
  const up = value > 0;
  return (
    <span className="nums shrink-0 whitespace-nowrap text-[13px] leading-4" style={{ color: up ? "var(--ok)" : "var(--danger)" }}>
      {up ? "↑" : "↓"}
      {formatNum(Math.abs(value))}
    </span>
  );
}

/** One person's line; `/dev/points` draws it on its own (D-165). */
export function RatingRowLine({
  row,
  streak,
  canAward,
  onAward,
  onOpen,
}: {
  row: RatingRow;
  /** Handovers in time in a row, counted by the database (И-69); shown from two. */
  streak: number;
  canAward: boolean;
  onAward: (row: RatingRow) => void;
  onOpen: (row: RatingRow) => void;
}) {
  const ring = row.points > 0 && row.rank <= 3 ? RING[row.rank - 1] : null;
  // somebody else's zero or minus is just the name (D-45): no number, no fall
  const view = ratingLineView(row);
  // my own row is framed in the accent only for a place earned; my zero or minus stays in a neutral frame
  const framed = row.is_me && row.points > 0;
  return (
    <li
      className="flex items-center gap-3 rounded-[16px] border px-3 py-3"
      style={{
        borderColor: framed ? "color-mix(in srgb, var(--accent) 55%, transparent)" : row.is_me ? "var(--border-strong, var(--border))" : "var(--border)",
        background: framed ? "color-mix(in srgb, var(--accent) 8%, var(--surface))" : "var(--surface)",
      }}
    >
      <button type="button" onClick={() => onOpen(row)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`${row.display_name}: подробности`}>
        <span className="nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold text-muted">
          {row.rank}
        </span>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-bg"
          style={{
            background: "linear-gradient(135deg, var(--accent), #1FA88F)",
            boxShadow: ring ? `0 0 0 2px var(--surface), 0 0 0 4px ${ring}` : undefined,
          }}
        >
          {initialsOf(row.display_name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] leading-[22px]">
            {row.display_name}
            {row.is_me ? <span className="ml-1 text-[13px] text-muted">· вы</span> : null}
          </span>
          <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-[13px] leading-4 text-muted">
            <Delta value={view.delta} />
            {row.on_time_pct !== null ? <span className="nums truncate">{row.on_time_pct}% в срок</span> : <span className="truncate">без закрытых</span>}
            {streak >= 2 ? (
              <span className="nums font-semibold" style={{ color: "var(--gold)" }} data-testid="streak">
                🔥 {streak} подряд
              </span>
            ) : null}
          </span>
        </span>
        {view.points !== null ? (
          // a long number stays whole on its line; the name gives way (4.5)
          <span className="nums shrink-0 whitespace-nowrap text-[19px] font-semibold leading-6" style={{ color: view.points > 0 ? "var(--gold)" : "var(--text-muted)" }}>
            <RollingNumber value={view.points} />
          </span>
        ) : null}
      </button>
      {canAward ? (
        <Button variant="secondary" className="!min-h-[36px] !px-3 !text-[13px]" onClick={() => onAward(row)} aria-label={`Поощрить: ${row.display_name}`}>
          +
        </Button>
      ) : null}
    </li>
  );
}

/**
 * The rating: a podium for the top three, the team's totals for the period, the
 * person's own place with what it takes to climb, then every row — tap a row for
 * the story behind the points, «+» to award (director).
 */
export function RatingList({
  canAward,
  pointsEnabled,
  isDirector,
}: {
  canAward: boolean;
  /** null while the switch is still loading: no «очки выключены» for a moment that is not true (D-122) */
  pointsEnabled: boolean | null;
  isDirector: boolean;
}) {
  const [period, setPeriod] = useState<RatingPeriod>("week");
  const [target, setTarget] = useState<AwardTarget | null>(null);
  const [open, setOpen] = useState<RatingRow | null>(null);
  const rating = useRating(period);
  const award = useAwardPoints();
  // the streak lives on the profile (И-69, D-133): the team list already carries it
  const people = usePeople();
  const streakOf = (userId: string) => (pointsEnabled ? (people.data?.find((person) => person.id === userId)?.streak_count ?? 0) : 0);

  const rows = rating.data ?? [];
  // what the team earned — the minuses are nobody's public business (D-45, 2.4)
  const summary = ratingSummary(rows);
  const me = rows.find((r) => r.is_me);
  const ahead = me ? rows.find((r) => r.rank === me.rank - 1) : undefined;
  // a minus for the period is said beside the whole ledger: one story with «Профиль» (2.4)
  const balance = useBalance(me && me.points < 0 && !isDirector ? me.user_id : undefined);
  const mine = me ? myRatingWords(me, ahead, period, balance.data) : null;

  const startAward = (row: RatingRow) => {
    setOpen(null);
    setTarget({ user_id: row.user_id, display_name: row.display_name });
  };

  return (
    <div className="mt-4">
      <PeriodChips value={period} onChange={setPeriod} />

      {pointsEnabled === false ? (
        <p className="mt-4 rounded-[12px] border border-warn/40 bg-warn/10 px-3 py-2 text-[13px] leading-4 text-warn">
          {isDirector ? (
            <>
              Очки выключены.{" "}
              {/* `tab` is the desk's twin of the address, `focus` — the rule in the phone's list (D-244) */}
              <Link href="/settings?tab=team&focus=points" className="underline underline-offset-2">
                Включить в «Компании»
              </Link>
            </>
          ) : (
            "Очки пока выключены"
          )}
        </p>
      ) : null}

      {/* what the team disputes waits on top, where the points are (D-14) */}
      {isDirector ? <DisputesBlock /> : null}

      {rating.isLoading ? (
        <RatingListBone withAward={canAward} />
      ) : (
        <>
          {summary.scored === 0 ? (
            <div className="mt-4 flex items-center gap-3 card px-4 py-3 text-left">
              <Mascot state="calm" size={44} />
              <div>
                <p className="text-[16px] leading-[22px]">Пока никто не набрал очков</p>
                <p className="mt-0.5 text-[13px] leading-4 text-muted">
                  {canAward ? "Нажмите «+» у сотрудника или скажите «Марату плюс десять за скорость»" : "Первые очки придут за закрытые в срок задачи"}
                </p>
              </div>
            </div>
          ) : (
            <>
              <Podium rows={rows} onPick={setOpen} />
              {/* no «в срок» tile: fn_rating gives a percent without how many tasks it stands on, so the
                  bar of lib/people/enough.ts cannot be checked — «100 %» over one task is no verdict (8.3) */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { value: formatNum(summary.earned), label: "очков за период" },
                  { value: summary.scored, label: "с очками" },
                ].map((stat) => (
                  <div key={stat.label} className="min-w-0 rounded-[12px] bg-surface-2 px-2 py-2 text-center">
                    <p className="nums truncate whitespace-nowrap text-[19px] font-bold leading-6">{stat.value}</p>
                    <p className="text-[11px] leading-4 text-muted">{stat.label}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          {me && mine && !isDirector ? (
            // the accent frame only around a place; a minus or nothing is said in a neutral frame
            <div className={`mt-3 flex items-center gap-3 rounded-[16px] border bg-surface px-4 py-3 ${mine.kind === "place" ? "border-accent/40" : "border-border"}`}>
              {/* at a penalty the face is neutral (D-45) */}
              <Mascot state={me.points > 0 ? "happy" : "calm"} size={36} />
              <p className="nums min-w-0 text-[14px] leading-[18px]">
                {mine.kind === "place" ? (
                  <>
                    Вы на <span className="font-semibold">{mine.rank}</span> месте
                    {mine.gap !== null && ahead ? (
                      <>
                        {" "}
                        · {shortName(ahead.display_name)} впереди на{" "}
                        <span className="font-semibold" style={{ color: "var(--gold)" }}>
                          {formatNum(mine.gap)}
                        </span>
                      </>
                    ) : mine.leader ? (
                      " · вы лидер"
                    ) : null}
                  </>
                ) : (
                  // about the one who looks, not the list under it: the rest of the team may well have points
                  mine.text
                )}
              </p>
            </div>
          ) : null}

          {rows.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rows.map((row) => (
                <RatingRowLine key={row.user_id} row={row} streak={streakOf(row.user_id)} canAward={canAward && pointsEnabled === true} onAward={startAward} onOpen={setOpen} />
              ))}
            </ul>
          ) : null}
        </>
      )}

      <PointsSheet
        row={open}
        canRead={isDirector || open?.is_me === true}
        canAward={canAward && pointsEnabled === true}
        onClose={() => setOpen(null)}
        onAward={startAward}
      />

      <AwardSheet
        target={target}
        onClose={() => setTarget(null)}
        pending={award.isPending}
        onSubmit={(amount, reason, isPublic) => {
          if (!target) return;
          award.mutate({ userId: target.user_id, amount, reason, isPublic });
          setTarget(null);
        }}
      />
    </div>
  );
}
