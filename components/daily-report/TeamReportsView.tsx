"use client";

import { PageHead } from "@/components/ui/PageHead";
import type { PeriodKind } from "@/lib/daily-report/format";
import { reportsHand, type ReportsHand } from "@/lib/daily-report/hand";
import type { ReportsFeed } from "@/lib/daily-report/review";
import type { ReportsAddress, ReportsTab } from "@/lib/daily-report/team-feed";
import type { TeamPeriod } from "@/lib/daily-report/types";
import type { Ymd } from "@/lib/datetime/calendar";

import { Segments } from "./Segments";
import type { ReminderReader } from "./TeamDayPanel";
import { TeamFeedPanel } from "./TeamFeedPanel";
import { TeamPeriodPanel } from "./TeamPeriodPanel";

const DIRECTOR_HAND = reportsHand("director") as ReportsHand;

export const REPORTS_TABS = [
  { key: "feed", label: "Подряд" },
  { key: "period", label: "Период" },
] as const satisfies readonly { key: ReportsTab; label: string }[];

/**
 * «Отчёты» of the director on the phone (D-152, D-198): «Подряд» — every report, days in a row
 * down, today on top, the words in sight, «Проверить» on each; «Период» — the team over a week,
 * a month or any stretch, a person's row leads to their reports. The data is the page's.
 */
export function TeamReportsView({
  address,
  onTab,
  onPerson,
  onUnchecked,
  today,
  now,
  companyId,
  feed,
  uncheckedCount,
  periodKind,
  onPeriodKind,
  range,
  onRange,
  period,
  periodStale,
  periodFailed,
  onRetryPeriod,
  hand = DIRECTOR_HAND,
  scope = null,
  reader,
  notice = null,
}: {
  address: ReportsAddress;
  onTab: (tab: ReportsTab) => void;
  onPerson: (userId: string | null) => void;
  onUnchecked: (on: boolean) => void;
  today: Ymd;
  now: Date;
  companyId: string | undefined;
  feed: ReportsFeed;
  uncheckedCount: number | undefined;
  /** What the reader's hand may do (`reportsHand`): a head reads his branch and reminds (Q6b). */
  hand?: ReportsHand;
  /** A head's branch — whom «Человек ▾» offers; null — the team. */
  scope?: ReadonlySet<string> | null;
  /** Who reads: the receipts of another's «Напомнить» name who pressed it. */
  reader?: ReminderReader;
  /**
   * One calm line instead of the tabs (Q6b): the database gives the reader no branch to read (a head
   * who leads no department), or his department has nobody yet — said, not an error or empty lists.
   */
  notice?: { title: string; hint: string } | null;
  periodKind: PeriodKind;
  onPeriodKind: (kind: PeriodKind) => void;
  range: { from: Ymd; to: Ymd };
  onRange: (range: { from: Ymd; to: Ymd }) => void;
  period: TeamPeriod | undefined;
  periodStale?: boolean;
  periodFailed?: boolean;
  onRetryPeriod?: () => void;
}) {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      {/* a head reads his branch's (Q6b): the title says whose; «‹ Назад» leads to his own «Отчёты» */}
      <PageHead title={hand.scope === "branch" ? "Отчёты отдела" : "Отчёты"} />
      {notice ? (
        <div className="mt-4 flex flex-col items-center rounded-[20px] border border-border/70 px-6 py-8 text-center" data-testid="reports-notice">
          <p className="font-display text-[17px] font-semibold">{notice.title}</p>
          <p className="mt-1 text-[14px] leading-[19px] text-muted">{notice.hint}</p>
        </div>
      ) : (
        <>
          <Segments id="reports-tab" label="Вид отчётов" items={REPORTS_TABS} value={address.tab} onChange={onTab} className="mt-3" />
          <div className="mt-2.5">
            {address.tab === "feed" ? (
              <TeamFeedPanel
                // a filter starts its own list: the reports folded under «Не проверены» belong to it
                key={`${address.who ?? ""}:${address.unchecked}`}
                address={address}
                onPerson={onPerson}
                onUnchecked={onUnchecked}
                today={today}
                now={now}
                companyId={companyId}
                feed={feed}
                uncheckedCount={uncheckedCount}
                review={hand.review}
                scope={scope}
                reader={reader}
              />
            ) : (
              <div className="mt-1.5">
                <TeamPeriodPanel
                  kind={periodKind}
                  onKind={onPeriodKind}
                  range={range}
                  onRange={onRange}
                  today={today}
                  period={period}
                  stale={periodStale}
                  failed={periodFailed}
                  onRetry={onRetryPeriod}
                  now={now}
                  onPerson={(userId) => onPerson(userId)}
                />
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}
