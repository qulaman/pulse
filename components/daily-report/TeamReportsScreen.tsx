"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { periodOf, type PeriodKind } from "@/lib/daily-report/format";
import { EMPTY_BRANCH_WORDS, NO_BRANCH_WORDS, reportsHand, type ReportsHand } from "@/lib/daily-report/hand";
import { DailyReportFailure, useTeamDailyReportPeriod } from "@/lib/daily-report/queries";
import { useReportsFeed, useUncheckedReportsCount } from "@/lib/daily-report/review";
import { readReportsAddress, reportsHref, type ReportsAddress } from "@/lib/daily-report/team-feed";
import { todayYmd, type Ymd } from "@/lib/datetime/calendar";
import { shortName, useNamesKey } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { useMe } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";
import { useNow } from "@/lib/useNow";

import { TeamReportsSkeleton } from "./TeamSkeletons";
import { TeamReportsView } from "./TeamReportsView";

/**
 * «Отчёты» of the director on the phone (D-152, D-198) with its data. Everything on screen lives in
 * the address (`?tab=period`, `?who`, `?only=new`, `?day` — lib/daily-report/team-feed.ts): a person
 * or «не проверены» is a step of the browser's history, so «‹ Назад» comes back to the whole feed;
 * the tab is swapped in place, like «Настройки». The native history calls keep Next's
 * `useSearchParams` in step without a round trip to the server.
 */
export function TeamReportsScreen() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const me = useMe();
  const now = useNow();
  const today = todayYmd(now);
  const params = useSearchParams();
  const address = useMemo(() => readReportsAddress(params), [params]);

  const [kind, setKind] = useState<PeriodKind>("week");
  const [custom, setCustom] = useState<{ from: Ymd; to: Ymd } | null>(null);
  const range = kind === "custom" && custom ? custom : periodOf(kind === "month" ? "month" : "week", today);

  const companyId = me.data?.companyId;
  // the director reads the team and marks it; a head reads his branch and reminds it (Q6b)
  const hand = reportsHand(me.data?.role) ?? NO_HAND;
  const director = hand.review;
  const ofBranch = hand.scope === "branch";
  const { branch, department, isLoading: branchLoading } = useMyBranch(me.data?.userId, ofBranch);
  // the roster names who pressed «Напомнить» in the receipts: «Марат напомнил 18:04»
  const people = usePeople();
  const role = me.data?.role;
  const userId = me.data?.userId;
  const reader = useMemo(
    () => ({ role, userId, nameOf: (id: string) => shortName(people.data?.find((person) => person.id === id)?.full_name) || null }),
    [role, userId, people.data],
  );
  // «не проверены» is the director's (D-198): a head's address never narrows to it
  const shown = useMemo(() => (director || !address.unchecked ? address : { ...address, unchecked: false }), [director, address]);
  const filter = useMemo(() => ({ who: shown.who, q: "", unchecked: shown.unchecked }), [shown.who, shown.unchecked]);
  const feed = useReportsFeed(filter, companyId, address.tab === "feed");
  const period = useTeamDailyReportPeriod(range.from, range.to, address.tab === "period" && Boolean(companyId));
  const unchecked = useUncheckedReportsCount(companyId, director);
  // a head the database gives no branch (he leads no department): one calm line instead of the tabs
  const refused = ofBranch && (feed.refused || (period.error instanceof DailyReportFailure && period.error.code === "forbidden" && !period.data));
  // …and one whose department has nobody yet: no empty strip over an empty feed
  const emptyBranch = ofBranch && !branchLoading && department !== null && branch.size === 0;
  const notice = refused ? NO_BRANCH_WORDS : emptyBranch ? EMPTY_BRANCH_WORDS : null;

  const go = useCallback(
    (patch: Partial<ReportsAddress>, how: "push" | "replace" = "push") => {
      const href = reportsHref({ ...address, ...patch });
      // a state of our own (null), not Next's: with Next's marks the router skips the sync
      if (how === "push") window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    [address],
  );

  // the day and its words come from the phone's clock: the server's HTML is the skeleton
  const hydrated = useHydrated();
  if (!hydrated) return <TeamReportsSkeleton tab={address.tab} />;

  return (
    <TeamReportsView
      address={shown}
      // a filter or a person is a step back; the tab and the day it opened on are not
      onTab={(tab) => go({ tab, day: null }, "replace")}
      onPerson={(who) => go({ tab: "feed", who, day: null })}
      onUnchecked={(on) => go({ unchecked: on, day: null })}
      today={today}
      now={now}
      companyId={companyId}
      feed={feed}
      uncheckedCount={unchecked}
      periodKind={kind}
      onPeriodKind={(next) => {
        // «Свой» starts from what is on screen, so the first pick moves one end only
        if (next === "custom" && !custom) setCustom(range);
        setKind(next);
      }}
      range={range}
      onRange={setCustom}
      period={period.data}
      periodStale={period.isPlaceholderData}
      periodFailed={period.isError && !period.data}
      onRetryPeriod={() => void period.refetch()}
      hand={hand}
      scope={ofBranch ? branch : null}
      reader={reader}
      notice={notice}
    />
  );
}

/** A reader the screen does not know yet (or no team reader): reads, marks nothing — the layout lets only readers in. */
const NO_HAND: ReportsHand = { scope: "team", review: false, settle: false, remind: false, settings: false };
