"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

import { ErrandCards } from "@/components/secretary/ErrandCards";
import { PageHead } from "@/components/ui/PageHead";
import { Sheet } from "@/components/ui/Sheet";
import { SecretarySkeleton } from "@/components/secretary/SecretarySkeleton";
import { atAqtobe, humanAqtobe } from "@/lib/ai/time";
import { ERRAND_STATUS_WORD, isActive, useErrandHistory, waitedFor, type Errand } from "@/lib/errands/queries";
import { averageDoneMinutes, humanMinutes, tallyByPerson, unclaimedCount } from "@/lib/errands/stats";
import { shortName, useNamesKey } from "@/lib/people/names";
import { useMe } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";

const STATUS_WORD: Record<string, string> = ERRAND_STATUS_WORD;

/**
 * /secretary — the requests in one list. For the director: what is going on now and what there was
 * over thirty days, who took how many and how fast they close. For the secretary: the live requests
 * and her own closed today. A push leads here with `?e=<id>` — the card opens as a sheet over the list.
 */
export default function SecretaryPage() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  return (
    <Suspense fallback={<SecretarySkeleton />}>
      <SecretaryScreen />
    </Suspense>
  );
}

function SecretaryScreen() {
  const me = useMe();
  const now = useNow();
  const params = useSearchParams();
  const deepLink = params.get("e");
  const history = useErrandHistory(30, Boolean(me.data));
  const rows = useMemo(() => history.data ?? [], [history.data]);
  const [openId, setOpenId] = useState<string | null>(null);
  // the request a push led to, once its sheet is closed: it does not come back by itself
  const [dismissed, setDismissed] = useState<string | null>(null);

  const isDirector = me.data?.role === "director";
  const meId = me.data?.userId ?? "";
  const active = rows.filter(isActive);
  const linked = deepLink !== null && deepLink !== dismissed ? deepLink : null;
  const focused = rows.find((row) => row.id === (openId ?? linked)) ?? null;
  const closeSheet = () => {
    setOpenId(null);
    if (!deepLink) return;
    setDismissed(deepLink);
    // the push's `?e=` leaves the address too: a reload or a return here shows the list, not the sheet
    window.history.replaceState(null, "", window.location.pathname);
  };

  const today = useMemo(() => {
    // the company's day (Asia/Aqtobe), whatever time zone the phone is set to
    const start = atAqtobe(now, 0, 0, 0);
    return rows.filter((row) => !isActive(row) && new Date(row.created_at) >= start);
  }, [rows, now]);

  if (me.isLoading || history.isLoading) return <SecretarySkeleton />;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead title="Заявки" />

      {isDirector ? (
        <>
          <DirectorStats rows={rows} />
          <h2 className="mt-6 text-[13px] font-semibold uppercase tracking-wide text-muted">Сейчас</h2>
          {active.length === 0 ? (
            <p className="mt-2 text-[16px] leading-[22px] text-muted">Ничего не ждёт ответа.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {active.map((row) => (
                <li key={row.id}>
                  <ErrandLine errand={row} now={now} onOpen={() => setOpenId(row.id)} />
                </li>
              ))}
            </ul>
          )}
          <h2 className="mt-6 text-[13px] font-semibold uppercase tracking-wide text-muted">За 30 дней</h2>
          {rows.length === 0 ? (
            <p className="mt-2 text-[16px] leading-[22px] text-muted">Заявок ещё не было.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {rows.filter((row) => !isActive(row)).map((row) => (
                <li key={row.id}>
                  <ErrandLine errand={row} now={now} onOpen={() => setOpenId(row.id)} />
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/settings?tab=app&focus=secretary"
            className="mt-4 flex min-h-[52px] items-center justify-between gap-3 card px-4 text-[16px] leading-[22px]"
          >
            Каталог кнопок
            <span className="text-[13px] leading-4 text-muted">надписи, значки, повтор пуша ›</span>
          </Link>
        </>
      ) : (
        <>
          <div className="mt-3">
            <ErrandCards errands={rows} meId={meId} now={now} />
          </div>
          <h2 className="mt-6 text-[13px] font-semibold uppercase tracking-wide text-muted">Сегодня закрыто</h2>
          {today.length === 0 ? (
            <p className="mt-2 text-[16px] leading-[22px] text-muted">Пока ничего.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {today.map((row) => (
                <li key={row.id}>
                  <ErrandLine errand={row} now={now} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Sheet open={Boolean(focused)} onClose={closeSheet} title={focused?.label ?? ""}>
        {focused ? (
          isDirector || !isActive(focused) ? (
            <div className="flex flex-col gap-1">
              {focused.note ? <p className="text-[16px] leading-[22px]">{focused.note}</p> : null}
              <p className="text-[14px] leading-[18px] text-muted">
                {STATUS_WORD[focused.status]}
                {focused.claimed?.full_name ? ` · ${shortName(focused.claimed.full_name)}` : ""}
                {focused.decline_reason ? ` · ${focused.decline_reason}` : ""}
              </p>
            </div>
          ) : (
            <ErrandCards errands={[focused]} meId={meId} now={now} />
          )
        ) : null}
      </Sheet>
    </main>
  );
}

function DirectorStats({ rows }: { rows: readonly Errand[] }) {
  const tally = tallyByPerson(rows);
  const average = humanMinutes(averageDoneMinutes(rows));
  const unclaimed = unclaimedCount(rows);

  return (
    <div className="mt-4 card px-4 py-3">
      <p className="text-[15px] leading-5">
        Среднее «попросил → готово»: <span className="font-semibold">{average}</span>
        {unclaimed > 0 ? <span className="text-muted"> · без ответа: {unclaimed}</span> : null}
      </p>
      {tally.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1">
          {tally.map((row) => (
            // без рода: «взято», «готово», «отказ» (docs/DESIGN.md)
            <li key={row.name} className="text-[14px] leading-[18px] text-muted">
              {row.name} · взято {row.taken}
              {row.done > 0 ? ` · готово ${row.done}` : ""}
              {row.declined > 0 ? ` · отказ ${row.declined}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ErrandLine({ errand, now, onOpen }: { errand: Errand; now: Date; onOpen?: () => void }) {
  const who = shortName(errand.claimed?.full_name ?? "");
  const body = (
    <>
      <span className="text-[15px] leading-5">
        {errand.label}
        {errand.note ? <span className="text-muted"> · {errand.note}</span> : null}
      </span>
      <span className="shrink-0 text-[13px] leading-4 text-muted">
        {STATUS_WORD[errand.status]}
        {/* a live one — how long it waits; a closed one — when it was asked («600 ч» said nothing, D-146) */}
        {who ? ` · ${who}` : ""} · {isActive(errand) ? waitedFor(errand, now) : humanAqtobe(new Date(errand.created_at), now)}
      </span>
    </>
  );
  const className = "flex w-full items-center justify-between gap-3 card px-4 py-3 text-left";
  return onOpen ? (
    <button type="button" className={className} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
