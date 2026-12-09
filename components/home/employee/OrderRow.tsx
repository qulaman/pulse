"use client";

import { memo, useRef, useState, type Ref } from "react";

import { ActionButton, Badge, Burst, Glide, HomeIcon, Receipt, ToneCard, turnAttrs, useOpen, useTurn, type KeyStrength } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import type { EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { dueFigure } from "@/lib/desk/cards";
import { spanShort } from "@/lib/home/countdown";
import { STAGE_LABEL, stageCalls, stageOf, stageTone } from "@/lib/home/stage";
import type { BoardTask } from "@/lib/pulse/board";
import { moveWords, useMoveWay } from "@/lib/tasks/in-flight";
import { bossLead, bossText, type Delegate } from "@/lib/tasks/issued";
import { BUTTON, reworkBannerText, TEXT } from "@/lib/tasks/status-text";
import { deadlineToneOf } from "@/lib/tasks/tone";
import { usePressGuard } from "@/lib/ui/pressGuard";

import { OrderCard, STAGE_ICON } from "./OrderCard";

/** The compact card's one key: 44 px, the card's own corner. */
const KEY = "!min-h-[44px] !rounded-[14px] !px-3 !text-[15px]";

type RowProps = {
  task: BoardTask;
  now: Date;
  onAction: (action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => void;
  /** the person has just tapped the main key here: its place says so, nothing in it is pressed twice */
  settled?: boolean;
  delegable?: boolean;
  delegate?: Delegate | null;
  keyLook?: KeyStrength | null;
};

/**
 * The deadline in the words of one short line: «сегодня до 19:00», «12.12 до 18:00»; past it — how
 * late («на 1 ч 35 мин» right after the stage's own «Просрочено», «просрочено на 2 ч» after another stage's word).
 */
function dueWords(deadline: Date, now: Date, late: boolean): string {
  const left = deadline.getTime() - now.getTime();
  if (left < 0) return `${late ? "" : "просрочено "}на ${spanShort(left)}`;
  const caption = humanAqtobe(deadline, now);
  const due = dueFigure(caption);
  if (!due) return `срок ${caption}`;
  return /^\d{1,2}:\d{2}$/.test(due.figure) ? `${due.word} до ${due.figure}` : `${due.figure} до ${due.word}`;
}

/**
 * An order folded into a compact card (D-268): the sign and the word of its stage with the deadline
 * beside them, the title on one or two lines, and one key at the right — the main key of its stage
 * («Принял» / «Выполнено»), so the tap the card waits for is still one tap. Anywhere else a tap
 * unfolds the card in place (`onUnfold`). An order sent back shows the first of the words it came
 * back with on one line. After the tap on its key the card keeps its size: the stage on its first
 * line turns («Принято · в работе», or how the move's way stands while the server has not answered,
 * D-266) and a tick stands where the key was.
 */
const OrderLine = memo(function OrderLine({ task, now: clock, onAction, settled = false, keyLook = "plain", onUnfold }: RowProps & { onUnfold: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  // the deadline comes while the card is looked at: it turns over, as every card of the home does
  const { now, turning } = useTurn(clock, task.deadline);
  const stage = stageOf(task, now) ?? "working";
  const tone = stageTone(stage);
  const calls = stageCalls(stage);
  // the person's own tap moved the order on: one small celebration over data already written (principle 1a)
  const [seen, setSeen] = useState(stage);
  const [party, setParty] = useState(0);
  if (seen !== stage) {
    if (seen === "waiting" && stage !== "review") setParty((key) => key + 1);
    setSeen(stage);
  }
  // the tap the server has not answered yet (D-266)
  const way = useMoveWay(task.id, task.status);
  // «Принял» turns into «Выполнено» under the thumb: a drumming finger takes one step (D-266)
  const guard = usePressGuard(task.status);
  const deadline = task.deadline ? new Date(task.deadline) : null;
  const fresh = task.status === "sent";
  const dueTone = deadlineToneOf(task, now);
  const press = (action: EmployeeAction) => onAction(action, task, card.current);
  // answered, the first line is the receipt — the words the whole card's plate says (`OrderCard`), in
  // its green, whatever stage the order stepped into; the tick stands where the key was
  const label = !settled ? STAGE_LABEL[stage] : way ? moveWords(way, true) : task.status === "pending_review" ? bossText("Сдано · ждёт директора", task) : STAGE_LABEL.working;
  const labelTone = settled ? "ok" : tone;

  return (
    <div ref={card} data-testid="home-order" data-compact="" data-task={task.id} data-stage={stage} {...turnAttrs(turning)}>
      <ToneCard tone={tone} weight={calls ? "loud" : "normal"} stage={stage}>
        <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5">
          {/* the whole card but its key unfolds it: the button lies under the words, the key over it */}
          <button type="button" onClick={onUnfold} aria-expanded={false} aria-label={`${STAGE_LABEL[stage]}: ${task.title}`} className="absolute inset-0 rounded-[24px]" data-testid="order-unfold">
            <HapticSwitch />
          </button>
          <span className="pointer-events-none relative col-start-1 row-span-2 row-start-1 self-center">
            <Badge icon={STAGE_ICON[stage]} tone={tone} size={36} />
            <Burst playKey={party} tone={tone} />
          </span>
          <p className="pointer-events-none col-span-2 col-start-2 row-start-1 flex min-w-0 items-baseline gap-1.5">
            <span className={`${kit.tone} ${kit.toneText} shrink-0 font-display text-[13px] font-bold leading-[18px]`} data-tone={labelTone} data-testid="order-stage">
              {label}
            </span>
            {deadline && !settled ? (
              <span className={`${kit.tone} ${dueTone === "muted" ? "text-muted" : kit.toneText} nums min-w-0 flex-1 truncate text-[13px] leading-[18px]`} data-tone={dueTone} data-testid="order-due">
                {stage === "overdue" ? "" : "· "}
                {dueWords(deadline, now, stage === "overdue")}
              </span>
            ) : (
              <span className="flex-1" />
            )}
            {/* «⌄»: the card unfolds in place */}
            <span aria-hidden className={`${kit.chevDown} flex shrink-0 self-center text-muted`}>
              <HomeIcon name="arrow" size={16} />
            </span>
          </p>
          <span className="pointer-events-none col-start-2 row-start-2 line-clamp-2 self-center font-display text-[16px] font-semibold leading-[21px] tracking-[-0.01em] text-text" role="heading" aria-level={3}>
            {task.title}
          </span>
          {/* the key keeps its room whatever stands in it: nothing moves under a thumb that taps twice */}
          <span className="relative col-start-3 row-start-2 flex min-h-[44px] min-w-[44px] items-center justify-center" {...guard}>
            {settled ? (
              <>
                {/* the room of the key that was tapped, to the pixel: the title beside it does not re-flow, and a
                    drumming finger lands on nothing — not on the card under the key, which would unfold */}
                <ActionButton size="md" block={false} look="plain" icon="check" disabled className={`invisible ${KEY}`}>
                  {task.status === "pending_review" ? BUTTON.complete : BUTTON.accept}
                </ActionButton>
                <span className="absolute inset-0 flex items-center justify-center">
                  <Receipt tone="ok" icon={task.status === "pending_review" ? "checks" : "check"} className="!text-[color:var(--tone)] [&>svg]:h-[22px] [&>svg]:w-[22px]" testId="order-settled">
                    {null}
                  </Receipt>
                </span>
              </>
            ) : (
              <ActionButton
                size="md"
                block={false}
                look={keyLook ?? undefined}
                icon="check"
                className={KEY}
                testId={fresh ? "task-action-accept" : "task-action-complete"}
                onClick={() => press(fresh ? "accept" : "complete")}
              >
                {fresh ? BUTTON.accept : BUTTON.complete}
              </ActionButton>
            )}
          </span>
          {task.status === "rework" ? (
            // the first of the words it came back with, on one line; unfolded, the card shows them whole
            <p className={`${kit.tone} pointer-events-none col-span-2 col-start-2 row-start-3 mt-1 truncate border-l-2 pl-2 text-[13px] leading-[18px] text-text/80`} style={{ borderColor: "var(--tone)" }} data-tone="redo" data-testid="order-back-words">
              {bossLead(task.rework_comment ? reworkBannerText(task.rework_comment) : TEXT.reworkBanner, task)}
            </p>
          ) : null}
        </div>
      </ToneCard>
    </div>
  );
});

/**
 * A row of «Ещё ждут вас» on the employee's home (D-268): an order that waits for the person's tap
 * beside the main deed. The screen has one large card — the main deed's; every other order that
 * calls is a compact card (`OrderLine`) with the one key of its stage, so a day with six things to
 * press is not six cards of a screen's height each. A tap on the card — not on its key — unfolds it
 * in place into the whole card of the order (`OrderCard`: the words it came back with, «Уточнить» and
 * «Не могу», the way to its own screen), and «⌄» at its corner folds it back. What the person
 * unfolded stays unfolded for the day and is there in the first frame after «Назад» (`useOpen`,
 * `memory` — the screen's name in it). The row is a `Glide` itself: unfolding it moves everything
 * under it in one glide.
 */
export const OrderRow = memo(function OrderRow({ memory, i = 0, ref, ...card }: RowProps & { memory: string; i?: number; ref?: Ref<HTMLDivElement> }) {
  const [open, setOpen] = useOpen(`${memory}:order:${card.task.id}`, false);
  return (
    <Glide i={i} ref={ref} front={open}>
      {/* an order passed down has no key of its own to show: its card says who does it */}
      {open || card.delegate ? <OrderCard {...card} roomy onFold={card.delegate ? undefined : () => setOpen(false)} /> : <OrderLine {...card} onUnfold={() => setOpen(true)} />}
    </Glide>
  );
});
