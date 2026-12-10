"use client";

import Link from "next/link";
import { memo } from "react";

import { CardHead, Countdown, Fold, Glide, GlideList, HomeIcon, SectionHead, TimeBar, ToneCard } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { startIsoOf } from "@/lib/home/countdown";
import { checkedBy, handedHint, handedLabel, handedTitle, PASSED_SHOWN, type OwnChain, type PassedOrder } from "@/lib/home/team/relay";
import { RELAY_LABEL, relayDetail, relayTone } from "@/lib/tasks/chain";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { deadlineToneOf } from "@/lib/tasks/tone";

/** The order as the block draws it: the rows of his board. */
type Order = TaskWithPeople;

/**
 * His own orders out of his hands (D-269) — a block of their own on the head's home, under what waits
 * for his decision. «Делегировано · N» — the orders he passed down, in the stage's own colour, with
 * where the work stands («Ерлан · в работе», «… · сдано · ждёт вашей проверки» amber, «… · отказ ·
 * решение за вами» red) and its deadline in one line — the time left counted down, the bar of it,
 * the hour. What waits for him below comes first (handed in, refused, late), then the nearest
 * deadline; three stand as cards, the rest is one row «Ещё делегированные · N» opened in place —
 * the heading says them all. Then «Сдано директору · N» — the orders he handed in, waiting for the
 * check above: nothing waits for his tap there, so it is a folded row of the home (`Fold`), open by
 * itself while nothing on the screen calls him (`handedOpen`). An order stays on the screen from
 * the tap of «Делегировать» (`useDelegatingStore` stands in for the subtask until the server has
 * made it) to the director's «Принять». A tap on a card opens the task; no keys here — the decision
 * about the work handed in is the loud card of the decisions above.
 */
export const HeadRelay = memo(function HeadRelay({ chain, now, handedOpen, i = 0 }: { chain: OwnChain<Order>; now: Date; /** «Сдано директору» opens by itself: nothing on the screen calls him */ handedOpen: boolean; i?: number }) {
  const { passed, handed } = chain;
  const by = checkedBy(handed);
  const shown = passed.slice(0, PASSED_SHOWN);
  const more = passed.slice(PASSED_SHOWN);
  return (
    <section className="flex flex-col gap-3" data-testid="head-relay" data-passed={passed.length} data-handed={handed.length}>
      <GlideList>
        {passed.length > 0 ? (
          <Glide key="head:passed" testId="head-relay-passed">
            <SectionHead title="Делегировано" count={passed.length} tone="relay" />
          </Glide>
        ) : null}
        {shown.map((one) => (
          <Glide key={one.task.id}>
            <PassedCard one={one} now={now} />
          </Glide>
        ))}
        {more.length > 0 ? (
          <Glide key="head:passed-more">
            <Fold id="head:passed-more" i={i} icon="delegate" tone="relay" title="Ещё делегированные" count={more.length} hint={more.map((one) => one.task.title).join(" · ")} testId="head-relay-more">
              <div className="flex flex-col gap-3">
                {more.map((one) => (
                  <PassedCard key={one.task.id} one={one} now={now} />
                ))}
              </div>
            </Fold>
          </Glide>
        ) : null}
        {handed.length > 0 ? (
          <Glide key="head:handed">
            <Fold id="head:handed" defaultOpen={handedOpen} i={i} icon="review" title={handedTitle(by)} count={handed.length} hint={handedHint(handed, by)} testId="head-relay-handed">
              <div className="flex flex-col gap-3">
                <GlideList>
                  {handed.map((task) => (
                    <Glide key={task.id}>
                      <HandedCard task={task} now={now} />
                    </Glide>
                  ))}
                </GlideList>
              </div>
            </Fold>
          </Glide>
        ) : null}
      </GlideList>
    </section>
  );
});

/** The title of a card of the block: two lines at most, the line the task's screen grows its own from. */
function Title({ text }: { text: string }) {
  return (
    <span className="mt-0.5 flex items-start gap-1 font-display text-[17px] font-bold leading-[22px] tracking-[-0.015em] text-text">
      <span className="line-clamp-2 min-w-0" role="heading" aria-level={3} data-open-title>
        {text}
      </span>
      <span className="mt-[3px] shrink-0 text-muted">
        <HomeIcon name="arrow" size={16} />
      </span>
    </span>
  );
}

/**
 * One order passed down: «Делегирована», whose work it is and where it stands, the deadline. The
 * colour is the holder's (`relayTone`): lime while the work goes, amber when it is handed in to him,
 * red when it is refused or late; the clock wears the deadline's own colour — amber inside a day. The
 * deadline is one line, as on the cards of «Ваши дела» (`OrderCard`): five orders passed down are a
 * list, not five screens — the large clock is the card that calls him.
 */
function PassedCard({ one, now }: { one: PassedOrder<Order>; now: Date }) {
  const { task, relay, overdue } = one;
  const tone = relayTone(relay, "holder", overdue);
  const deadline = task.deadline ? new Date(task.deadline) : null;
  const due = deadlineToneOf(task, now);
  const clock = overdue || due === "danger" ? "danger" : due === "warn" ? "warn" : tone;
  return (
    <ToneCard tone={tone} weight="normal" className="p-4" testId="head-relay-card" stage={relay.step}>
      <div data-task={task.id} data-step={relay.step}>
        <Link href={`/tasks/${task.id}`} prefetch={false} className={`${kit.press} relative block`} data-testid="head-relay-open">
          <CardHead icon="delegate" tone={tone} label={RELAY_LABEL} title={<Title text={task.title} />} labelTestId="head-relay-stage" />
          <p className={`${kit.tone} ${tone === "relay" ? "text-text/85" : kit.toneText} mt-2.5 flex items-center gap-1.5 text-[15px] font-medium leading-5`} data-tone={tone} data-testid="head-relay-detail">
            <span className={`${kit.tone} ${kit.toneText} flex shrink-0`} data-tone={tone}>
              <HomeIcon name="person" size={16} weight={2.2} />
            </span>
            <span className="min-w-0 truncate">{relayDetail(relay, "holder")}</span>
          </p>
          {deadline ? (
            // the clock wears the deadline's own colour, which is not always its card's
            <div className={`${kit.tone} mt-3 flex items-center gap-3`} data-tone={clock} data-testid="head-relay-time">
              <Countdown deadlineIso={task.deadline!} size={22} heats late={overdue} className={overdue || due !== "muted" ? kit.toneText : "text-text"} />
              <TimeBar startIso={startIsoOf(task)} deadlineIso={task.deadline!} tone={clock} height={6} late={overdue} className="min-w-0 flex-1" />
              <span className={`nums shrink-0 text-[13px] font-medium leading-[18px] ${overdue ? kit.toneText : "text-muted"}`}>{overdue ? "просрочено" : humanAqtobe(deadline, now)}</span>
            </div>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-[18px] text-muted" data-testid="head-relay-no-deadline">
              <HomeIcon name="clock" size={15} />
              без срока
            </p>
          )}
          <HapticSwitch />
        </Link>
      </div>
    </ToneCard>
  );
}

/**
 * One order he handed in, waiting for the check above: «На проверке у директора» (or «у
 * руководителя»), grey — it waits for the other side; its clock stands, as the doer's does.
 */
function HandedCard({ task, now }: { task: Order; now: Date }) {
  const handedAt = task.completed_at ? `сдано ${humanAqtobe(new Date(task.completed_at), now)}` : null;
  return (
    <ToneCard tone="muted" weight="quiet" className="p-4" testId="head-handed-card" stage="review">
      <div data-task={task.id}>
        <Link href={`/tasks/${task.id}`} prefetch={false} className={`${kit.press} relative block`} data-testid="head-handed-open">
          <CardHead icon="review" tone="muted" look="hollow" label={handedLabel(task)} title={<Title text={task.title} />} labelTestId="head-handed-stage" />
          {handedAt ? (
            <p className="nums mt-2 flex items-center gap-1.5 text-[13px] leading-[18px] text-muted">
              <span className="text-ok">
                <HomeIcon name="checks" size={15} weight={2.2} />
              </span>
              {handedAt}
            </p>
          ) : null}
          <HapticSwitch />
        </Link>
      </div>
    </ToneCard>
  );
}
