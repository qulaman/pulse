"use client";

import Link from "next/link";
import { memo, useRef, useState } from "react";

import { CardHead, Glide, GlideList, HomeIcon, Quote, SectionHead, ToneCard, type HomeIconName, type StampLook } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { QuickAnswers } from "@/components/tasks/director/QuickAnswers";
import { allActionsFor, DirectorKeys, listKeysFor } from "@/components/tasks/list/DirectorTaskCard";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { moveGroups, openByItself, type MoveGroup } from "@/lib/home/team/figures";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { isWorking, untilWords } from "@/lib/tasks/lifecycle";
import { REASON_TONE } from "@/lib/tasks/overview";
import { firstMoveOf, type DeskAction, type DeskItem, type DeskReason } from "@/lib/tasks/reasons";
import { pluralRu, wordText } from "@/lib/tasks/status-text";
import { useDeadlineCeiling } from "@/lib/tasks/task-cache";

/** How many cards of a group stand on the home; the rest are one tap away. */
const SHOWN: Record<MoveGroup["key"], number> = { late: 3, decisions: 4 };

/** A group's own words — the tile's and the verdict's. */
const GROUP_TITLE: Record<MoveGroup["key"], string> = { late: "Просрочено", decisions: "Ждут решения" };

/** The reason as the card's own word — its state, in the words of the head's push. */
const STATE: Record<DeskReason, string> = {
  review: "На приёмку",
  time: "Просит срок",
  question: "Вопрос",
  declined: "Не может",
  overdue: "Просрочена",
};

const SIGN: Record<DeskReason, HomeIconName> = {
  review: "review",
  time: "clockPlus",
  question: "question",
  declined: "x",
  overdue: "alarm",
};

/** The moves that are done by the press itself — no sheet asks first: the answer plays at once. */
const INSTANT: ReadonlySet<DeskAction> = new Set(["approve", "insist", "grant", "keep", "nudge", "sendNow"]);

/** What the answer over a move looks like: the kit's stamp — the sign of what was done, in its colour. */
export type Answer = StampLook;
const ANSWER: Partial<Record<DeskAction, Answer>> = {
  approve: { icon: "checks", tone: "gold" },
  insist: { icon: "send", tone: "warn" },
  grant: { icon: "clockPlus", tone: "ok" },
  keep: { icon: "clock", tone: "warn" },
  nudge: { icon: "send", tone: "warn" },
  sendNow: { icon: "send", tone: "ok" },
};

export type DecisionControls = {
  press: (action: DeskAction, task: BoardTask) => void;
  answer: (task: BoardTask, text: string | null, deadlineIso?: string) => void;
  more: (task: BoardTask, shown?: readonly DeskAction[]) => void;
};

/**
 * What waits for the head, on the home itself (D-264): the late tasks he runs and the decisions only
 * he can make — work handed in, a refusal, a question, a request for time — each a card with its keys,
 * so he decides without opening «Отдел». Two groups, each under its own word and number — the tile's
 * and the verdict's — in the order the verdict names them (`moveGroups`): the late first, never behind
 * «ещё» without a word. The keys are the very keys of a card of «Отдел» (`listKeysFor`,
 * `DirectorKeys`) and do what `useDirectorControls` does — one meaning per button on every screen,
 * «Отменить» included. One card stands open and calls — the first decision, settled in one tap; the
 * rest are rows that open by a tap, one at a time. The cards are rows of one gliding list (the kit's
 * motion): a card that has just come arrives with a flash, a decided one leaves and the rest close
 * up — over data already written (1a).
 */
export const Decisions = memo(function Decisions({
  queue,
  now,
  controls,
  delegates,
  standIns,
  noPush,
  onlyIds,
  arrived,
  onAnswered,
  moreHref,
  onMoreLate,
  i = 0,
}: {
  queue: readonly DeskItem[];
  now: Date;
  controls: DecisionControls;
  /** the live subtask of a task passed down: who really does it */
  delegates: ReadonlyMap<string, BoardTask>;
  /** «за Ерлана: в отпуске» by task id (D-236) */
  standIns: ReadonlyMap<string, string>;
  noPush?: ReadonlySet<string>;
  onlyIds: ReadonlySet<string>;
  /** the ids that have just come: their cards flash once */
  arrived: ReadonlySet<string>;
  /** an instant move was pressed on this card: the screen plays the answer where it stood */
  onAnswered: (answer: Answer, card: HTMLElement | null) => void;
  /** «Отдел»: the decisions the home has no room for */
  moreHref: string;
  /** the late tasks the home has no room for: the list behind the «Просрочено» tile */
  onMoreLate: () => void;
  /** the place of its head in the screen's entrance cascade */
  i?: number;
}) {
  // the card opened by hand; undefined — nothing chosen yet, the group's own choice stands open;
  // null — the open one was folded by hand: none stands open until another is tapped
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  if (queue.length === 0) return null;
  const groups = moveGroups(queue).map((group) => ({ ...group, shown: group.items.slice(0, SHOWN[group.key]) }));
  const onScreen = groups.flatMap((group) => group.shown);
  const lead = openByItself(groups.map((group) => ({ key: group.key, items: group.shown })));
  // a card that was opened and has left (decided) hands the open place back to the lead
  const openId = picked === null ? null : picked !== undefined && onScreen.some((item) => item.task.id === picked) ? picked : lead;
  let step = i;

  return (
    <section className="flex flex-col gap-2" data-testid="head-decisions" data-count={queue.length} id="head-decisions">
      <GlideList>
        {groups.flatMap((group) => {
          const rest = group.items.length - group.shown.length;
          const late = group.key === "late";
          return [
            <Glide key={`head:${group.key}`} i={step++}>
              <div id={`head-moves-${group.key}`} className={`scroll-mt-3 ${late ? "" : "pt-1"}`} data-testid={`head-moves-${group.key}`} data-count={group.items.length}>
                <SectionHead title={GROUP_TITLE[group.key]} count={group.items.length} tone={late ? "danger" : "warn"} />
              </div>
            </Glide>,
            ...group.shown.map((item) => (
              <Glide key={item.task.id} i={step++} front={openId === item.task.id}>
                <DecisionCard
                  item={item}
                  now={now}
                  open={openId === item.task.id}
                  lead={lead === item.task.id}
                  fresh={arrived.has(item.task.id)}
                  onToggle={() => setPicked(openId === item.task.id ? null : item.task.id)}
                  controls={controls}
                  doer={delegates.get(item.task.id)?.assignee?.full_name ?? null}
                  standIn={standIns.get(item.task.id) ?? null}
                  noPush={noPush}
                  onlyIds={onlyIds}
                  onAnswered={onAnswered}
                />
              </Glide>
            )),
            rest > 0 ? (
              <Glide key={`more:${group.key}`} i={step}>
                {late ? (
                  // the late are never left behind a nameless «ещё»: the link says what it holds and opens their list here
                  <button type="button" onClick={onMoreLate} className={`${kit.press} nums relative flex min-h-[44px] w-full items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-danger`} data-testid="head-late-more">
                    Ещё {rest} {pluralRu(rest, ["просрочка", "просрочки", "просрочек"])}
                    <HomeIcon name="arrow" size={16} />
                    <HapticSwitch />
                  </button>
                ) : (
                  <Link href={moreHref} prefetch={false} className={`${kit.press} nums relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="head-decisions-more">
                    Ещё {rest} — в «Отделе»
                    <HomeIcon name="arrow" size={16} />
                    <HapticSwitch />
                  </Link>
                )}
              </Glide>
            ) : null,
          ];
        })}
      </GlideList>
    </section>
  );
});

function DecisionCard({
  item,
  now,
  open,
  lead,
  fresh,
  onToggle,
  controls,
  doer,
  standIn,
  noPush,
  onlyIds,
  onAnswered,
}: {
  item: DeskItem;
  now: Date;
  open: boolean;
  lead: boolean;
  fresh: boolean;
  onToggle: () => void;
  controls: DecisionControls;
  doer: string | null;
  standIn: string | null;
  noPush?: ReadonlySet<string>;
  onlyIds: ReadonlySet<string>;
  onAnswered: (answer: Answer, card: HTMLElement | null) => void;
}) {
  const { task, reason } = item;
  const tone = REASON_TONE[reason];
  const question = task.question ?? null;
  const request = task.time_request && isWorking(task.status) ? task.time_request : null;
  const suggestion = task.status === "declined" ? (task.suggestion ?? null) : null;
  const flags = { question: Boolean(question), request: Boolean(request), suggestion: Boolean(suggestion) };
  const offered = listKeysFor(task, flags, now);
  // whoever asked is waiting for the answer himself: there is nothing to remind him of
  const keys = reason === "question" ? offered.filter((key) => key !== "nudge") : offered;
  const hidden: readonly DeskAction[] = reason === "question" ? [...keys, "nudge"] : keys;
  const reach = firstMoveOf(task, keys, { noPush });
  const more = allActionsFor(task, flags).filter((action) => !hidden.includes(action) && action !== "remove");
  // a subtask's request past its order's date is no one-press «Согласовать» (D-242)
  const ceiling = useDeadlineCeiling(task);
  const holder = shortName(task.assignee?.full_name) || "без исполнителя";
  const who = doer ? `${holder} · делает ${shortName(doer)}` : holder;
  // folded, a late card says how late in its one line: the date is the fact he reads it for, so it
  // stands first — what a narrow line cuts is the end of a long name, never the hour
  const meta = !open && reason === "overdue" && task.deadline ? `${humanAqtobe(new Date(task.deadline), now)} · ${who}` : who;
  const last = task.last_message ? wordText(task.last_message) : "";
  // the answer plays where the card stood
  const card = useRef<HTMLDivElement>(null);

  const press = (action: DeskAction, node: HTMLElement | null) => {
    const answer = INSTANT.has(action) ? ANSWER[action] : undefined;
    // the answer plays over a move already made (1a): the press writes first
    controls.press(action, task);
    if (answer) onAnswered(answer, node);
  };
  const note = "mt-1 block text-[13px] leading-[18px]";

  return (
    <ToneCard tone={tone} weight={lead && open ? "loud" : "normal"} sweep={lead && open} flashKey={fresh ? 1 : 0} className="overflow-hidden" testId="head-decision" stage={reason}>
      <div ref={card} data-task={task.id} data-open={open ? "" : undefined}>
        {/* the head is the card's own of both homes: the sign, the state in its colour, who, the title */}
        <button type="button" onClick={onToggle} aria-expanded={open} className={`relative block w-full text-left ${open ? "px-4 pb-3 pt-4" : "px-4 py-3"}`}>
          <CardHead
            icon={SIGN[reason]}
            tone={tone}
            label={STATE[reason]}
            meta={meta}
            size={open ? "lg" : "md"}
            look={open ? "solid" : "hollow"}
            ping={lead && open}
            title={<span className={`block font-display font-bold tracking-[-0.01em] text-text ${open ? "mt-0.5 text-[17px] leading-[22px]" : "line-clamp-2 text-[15px] leading-5"}`}>{task.title}</span>}
            aside={
              <span aria-hidden className={`${kit.chev} mt-2.5 shrink-0 text-muted`} data-open={open ? "" : undefined}>
                <HomeIcon name="arrow" size={18} />
              </span>
            }
          />
          <HapticSwitch />
        </button>

        {open ? (
          <div className="px-4 pb-3">
            {standIn ? <p className="mb-2 text-[13px] leading-[18px] text-muted">{standIn}</p> : null}

            {reason === "question" && question ? (
              <>
                <Quote tone={tone}>«{question}»</Quote>
                <QuickAnswers
                  question={question}
                  deadline={task.deadline}
                  now={now}
                  onAnswer={(answer) => controls.answer(task, answer.text, answer.deadlineIso)}
                  onWords={() => controls.answer(task, null)}
                  // an answer chip sends at once: on the dashboard each is a full tap target, a thumb apart
                  className="mt-3 gap-2.5 [&>button]:min-h-[44px] [&>button]:min-w-[60px] [&>button]:justify-center [&>button]:px-4 [&>button]:text-[14px]"
                />
              </>
            ) : null}

            {reason === "declined" ? (
              <Quote tone={tone}>
                {task.decline_reason ? `«${task.decline_reason}»` : "Причина не названа"}
                {suggestion ? <span className={`${note} text-muted`}>Предлагает передать: {shortName(suggestion.name)}</span> : null}
              </Quote>
            ) : null}

            {reason === "time" && request ? (
              <Quote tone={tone}>
                <span className="nums font-semibold">Сдаст {untilWords(request.proposed, now)}</span>
                {request.words ? ` · «${request.words}»` : ""}
                {task.deadline ? <span className={`nums ${note} text-muted`}>сейчас срок {humanAqtobe(new Date(task.deadline), now)}</span> : null}
              </Quote>
            ) : null}

            {reason === "review" ? (
              <Quote tone={tone}>
                {last ? `«${last}»` : "Сдано — посмотрите и примите"}
                {task.partial ? <span className={`${note} text-warn`}>Сдано не всё — что осталось, в отчёте</span> : null}
              </Quote>
            ) : null}

            {reason === "overdue" && task.deadline ? (
              <Quote tone={tone} className="nums">
                Срок был {humanAqtobe(new Date(task.deadline), now)}
                {task.nudged_at ? <span className={`${note} text-muted`}>напомнили {humanAqtobe(new Date(task.nudged_at), now)}</span> : null}
              </Quote>
            ) : null}

            <DirectorKeys
              keys={keys}
              reason={reason}
              request={request}
              suggestion={suggestion}
              now={now}
              onPress={(key) => press(key, card.current)}
              reach={reach}
              onlyIds={onlyIds}
              ceiling={ceiling}
              size="lg"
            />

            <div className="-mb-1 mt-1 flex items-center justify-between">
              <Link href={`/tasks/${task.id}`} prefetch={false} className="relative -ml-2 flex min-h-[44px] items-center gap-1 rounded-[10px] px-2 text-[14px] font-semibold leading-5 text-muted" data-testid="head-decision-open">
                Открыть задачу
                <HomeIcon name="arrow" size={16} />
                <HapticSwitch />
              </Link>
              {more.length > 0 ? (
                <button type="button" onClick={() => controls.more(task, hidden)} className="relative -mr-2 flex min-h-[44px] items-center rounded-[10px] px-2 text-[14px] font-semibold leading-5 text-muted" data-testid="head-decision-more">
                  Ещё
                  <HapticSwitch />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </ToneCard>
  );
}
