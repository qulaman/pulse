"use client";

import Link from "next/link";

import { Icon } from "@/components/tasks/icons";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { branchTodayWords } from "@/lib/daily-report/hand";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { useMyBranch } from "@/lib/people/org-queries";
import { useMe } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";

import { ReportIcon } from "./icons";

/**
 * A head's way into his branch's daily reports on the phone (Q6b, the owner: «руководитель видит
 * отчёты своего отдела и может напомнить их сдать»): one row in his own «Отчёты», under his own
 * form — «Отчёты отдела · сдали 6 из 8 ›» → `/reports`, where «Напомнить» is. No new tab, no ball,
 * nothing on the way to his own report (principle 1). Only for a head who leads a department; a
 * day the database will not give him yet — the row without a figure.
 */
export function BranchReportsRow() {
  const me = useMe();
  const head = me.data?.role === "manager";
  const { department } = useMyBranch(me.data?.userId, head);
  const now = useNow(60_000);
  const day = useTeamDailyReportDay(todayYmd(now), me.data?.companyId, head && Boolean(department));
  if (!head || !department) return null;
  const words = branchTodayWords(day.data);
  return (
    <Link
      href="/reports"
      className="card relative mt-2 flex min-h-[56px] items-center gap-3 px-3.5 transition-transform duration-[120ms] active:scale-[0.99]"
      data-testid="branch-reports"
    >
      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 text-text">
        <ReportIcon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[16px] font-semibold leading-[22px] tracking-[-0.01em]">Отчёты отдела</span>
        <span className="block truncate text-[13px] leading-[18px] text-muted">{department.name}</span>
      </span>
      {words ? <span className="nums shrink-0 text-[13px] font-semibold leading-4 text-muted">{words}</span> : null}
      <span className="shrink-0 text-muted">
        <Icon name="open" size={14} />
      </span>
      <HapticSwitch />
    </Link>
  );
}
