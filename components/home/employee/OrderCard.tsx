"use client";

import Link from "next/link";
import { memo, useRef, useState } from "react";

import { Burst, CardHead, HomeIcon, KeyLook, Kicker, Quote, Receipt, TimeBar, TimeLeft, ToneCard, type HomeIconName, type KeyStrength } from "@/components/home/kit";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { EmployeeKeys, type EmployeeAction, type KeysSize } from "@/components/tasks/list/EmployeeKeys";
import { TimeRequestNote } from "@/components/tasks/TaskNotes";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { countdownWords, startIsoOf } from "@/lib/home/countdown";
import { STAGE_LABEL, stageCalls, stageOf, stageTone, type HomeStage } from "@/lib/home/stage";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { bossLead, bossText, delegateStage, fromName, type Delegate } from "@/lib/tasks/issued";
import { isWorking } from "@/lib/tasks/lifecycle";
import { reworkBannerText, TEXT } from "@/lib/tasks/status-text";
import { deadlineToneOf, TONE_VAR, type Tone } from "@/lib/tasks/tone";

/** The sign of each stage: read before the words are. */
export const STAGE_ICON: Record<HomeStage, HomeIconName> = {
  waiting: "inbox",
  working: "work",
  soon: "flame",
  overdue: "alarm",
  rework: "rework",
  review: "review",
};

/** A stage the person has just walked the order into by their own tap: the card celebrates it. */
function walkedInto(from: HomeStage, to: HomeStage): boolean {
  if (to === "review") return from !== "review";
  return from === "waiting" && (to === "working" || to === "soon" || to === "overdue");
}

/**
 * Who gave the order — «от Тимура», «от Марата» (`fromName`, the words of a department's card, D-222).
 * It stands right after the stage, so it is said with «от»: «Ожидает принятия · от Тимура» names the
 * giver, where a bare name would read as the one who is to take it.
 */
function fromWhom(task: BoardTask): string | null {
  return fromName(task.author?.full_name) || null;
}

/** The room the keys take, by their size (`EmployeeKeys`): the main key over the two others, or one row. */
const KEYS_ROOM: Record<KeysSize, string> = { xl: "min-h-[116px]", lg: "min-h-[108px]", md: "min-h-[48px]" };
/** The room of «Нужно больше времени» under the keys. */
const DOOR_ROOM = "h-[38px]";

/**
 * What stands under an order where its keys are (D-264), on its own card and on the deadline card
 * alike: the product's three keys (`EmployeeKeys`, principle 2); in their place, for a moment after
 * the tap, the receipt of what the tap did — «Принято · в работе», or «Сдано · ждёт директора» for
 * work handed in — the keys' room kept, so a second tap lands on nothing; or, for an order passed
 * down, who does it and where it is (D-223). `timeDoor` — the quiet way to the deadline's own sheet
 * under the keys (D-187): not a key of its own. `doorRoom` — that way is not there yet (a new order)
 * but will be after «Принял»: its room is kept, so the card is as tall before the tap as after it.
 * `look` — how strong the main key is drawn, in `tone` (`KeyStrength`); null — as the product draws
 * it, in the accent: the one such key of a screen.
 */
export function OrderKeys({
  task,
  size,
  settled = false,
  delegable = false,
  delegate = null,
  timeDoor = false,
  doorRoom = false,
  timeDoorTestId = "order-more-time",
  look = null,
  tone = "muted",
  onPress,
}: {
  task: BoardTask;
  size: KeysSize;
  settled?: boolean;
  delegable?: boolean;
  delegate?: Delegate | null;
  timeDoor?: boolean;
  doorRoom?: boolean;
  timeDoorTestId?: string;
  look?: KeyStrength | null;
  tone?: Tone;
  onPress: (action: EmployeeAction) => void;
}) {
  if (delegate) {
    // passed down (D-223): who does it and where it is, in the place of the head's keys
    return (
      <p className="mt-3 flex min-h-[48px] items-center gap-2 rounded-[16px] bg-surface-2/70 px-3 text-[15px] leading-5 text-text/85" data-testid="card-doing">
        <HomeIcon name="delegate" size={18} />
        <span className="min-w-0 truncate">
          делает {shortName(delegate.assignee?.full_name) || "сотрудник"} · {delegateStage(delegate)}
        </span>
      </p>
    );
  }
  // the room under the keys: the way to more time, or its place while the keys are answered or not there yet
  const door = timeDoor && !settled ? (
    <button
      type="button"
      onClick={() => onPress("time")}
      className="relative mx-auto -mb-2.5 mt-1 flex min-h-[44px] items-center gap-1.5 px-3 text-[14px] font-medium leading-5 text-muted transition-transform duration-[120ms] ease-out active:scale-[0.97]"
      data-testid={timeDoorTestId}
    >
      <HomeIcon name="clockPlus" size={16} />
      {TEXT.cantTime}
      <HapticSwitch />
    </button>
  ) : timeDoor || doorRoom ? (
    <div aria-hidden className={DOOR_ROOM} />
  ) : null;
  if (settled) {
    const handedIn = task.status === "pending_review";
    // the tap is written; its answer stands where the keys were
    return (
      <>
        <div className={`mt-3 flex items-center justify-center ${KEYS_ROOM[size]}`} data-testid="order-settled">
          {/* what the tap did — «Принял» also when the deadline is close and the card's own stage says that;
              handed-in work waits for whoever runs the order (D-222) — said short: with «руководителя»
              the words still stand on the plate's one line */}
          <Receipt plate tone="ok" icon={handedIn ? "checks" : "check"}>
            {handedIn ? bossText("Сдано · ждёт директора", task) : STAGE_LABEL.working}
          </Receipt>
        </div>
        {door}
      </>
    );
  }
  return (
    <>
      <KeyLook look={look} tone={tone}>
        <EmployeeKeys status={task.status} delegable={delegable} size={size} onPress={onPress} className="!mt-3" />
      </KeyLook>
      {door}
    </>
  );
}

/**
 * One order of the person on the home dashboard (D-264). The card wears its stage — the colour, the
 * sign and the words change as the order goes «Ожидает принятия» → «Принято · в работе» → «Срок
 * близко» → «Просрочено», or comes back for rework, or waits on review — and carries the buttons of
 * that stage, three at most (principle 2). The buttons are the product's own (`EmployeeKeys`); what
 * they do is the screen's one `useEmployeeControls`, handed in as `onAction`.
 *
 * Its head is the kit's `CardHead` — the same anatomy a decision has on the head's home: the sign,
 * the stage with who gave it beside it, the title under them. `hero` — the card of «Главное сейчас»:
 * larger, the title on its own lines, the deadline counted down inside it and the main key 60 px
 * high. `settled` — the person has just tapped the main key here («Принял», or «Выполнено» through
 * its sheet): the keys' place says so for a moment, nothing in it can be pressed twice, and the card
 * keeps the size it had under the thumb. `keyLook` — how strong the main key is drawn; the accent is
 * for the one main deed of a screen.
 */
export const OrderCard = memo(function OrderCard({
  task,
  now,
  onAction,
  hero = false,
  settled = false,
  delegable = false,
  delegate = null,
  keyLook = null,
}: {
  task: BoardTask;
  now: Date;
  onAction: (action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => void;
  hero?: boolean;
  settled?: boolean;
  keyLook?: KeyStrength | null;
  /** a head holding the order may pass it down: «Делегировать» in the place of «Уточнить» (D-223) */
  delegable?: boolean;
  /** passed down already: who does it and where it is, in the place of the keys (D-223) */
  delegate?: Delegate | null;
}) {
  const card = useRef<HTMLDivElement>(null);
  const stage = stageOf(task, now) ?? "working";
  const tone = stageTone(stage);
  const calls = stageCalls(stage);
  // the person's own tap moved the order on: one small celebration over data already written (principle 1a)
  const [seen, setSeen] = useState(stage);
  const [party, setParty] = useState(0);
  if (seen !== stage) {
    setSeen(stage);
    if (walkedInto(seen, stage)) setParty((key) => key + 1);
  }
  // the deadline moved under the person's eyes: the card flashes once
  const [deadlineSeen, setDeadlineSeen] = useState(task.deadline);
  const [flash, setFlash] = useState(0);
  if (deadlineSeen !== task.deadline) {
    setDeadlineSeen(task.deadline);
    setFlash((key) => key + 1);
  }

  const review = stage === "review";
  const deadline = task.deadline ? new Date(task.deadline) : null;
  const late = stage === "overdue";
  // the deadline is behind, whatever the stage: a new order past it still waits, and its figures count up
  const past = deadline !== null && deadline.getTime() < now.getTime();
  const request = task.time_request && isWorking(task.status) && task.status !== "sent" ? task.time_request : null;
  // «Нужно больше времени» from where the deadline stands (D-187) — not on a new order, whose
  // «Не могу» is the same sheet, and not while a request already waits
  const timeDoor = Boolean(hero && deadline && isWorking(task.status) && task.status !== "sent" && !request && !delegate);
  // …and a new order on the main card keeps that way's room: «Принял» does not make the card taller
  const doorRoom = Boolean(hero && deadline && task.status === "sent" && !delegate);
  const by = fromWhom(task);
  const dueTone = deadlineToneOf(task, now);
  const barTone = late ? "danger" : dueTone === "warn" ? "warn" : tone;
  const href = `/tasks/${task.id}`;
  const press = (action: EmployeeAction) => onAction(action, task, card.current);
  const urgent =
    task.priority === "high" && !late ? (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[12px] font-semibold leading-4 text-warn">
        <HomeIcon name="flame" size={13} weight={2.2} />
        {TEXT.urgent}
      </span>
    ) : null;
  // when the order's time started: a held one — when it was sent
  const startIso = startIsoOf(task);
  const title = (
    <span className={`block ${hero ? "mt-2.5" : "mt-0.5"}`}>
      <span className={`font-display font-bold tracking-[-0.015em] text-text ${hero ? "line-clamp-3 text-[22px] leading-[27px]" : "line-clamp-2 text-[17px] leading-[22px]"}`} role="heading" aria-level={3}>
        {task.title}
      </span>
      {/* the words of the order where they are needed to decide: on the main deed and on one not taken yet */}
      {task.body && (hero || stage === "waiting") ? <span className="mt-1.5 line-clamp-2 whitespace-pre-line text-[15px] leading-[21px] text-text/75">{task.body}</span> : null}
    </span>
  );

  return (
    <div ref={card} data-testid={hero ? "home-focus" : "home-order"} data-task={task.id} data-stage={stage}>
      <ToneCard tone={tone} weight={calls || hero ? "loud" : review ? "quiet" : "normal"} sweep={hero && calls && !settled} flashKey={flash} className="p-4" stage={stage}>
        {/* the whole head — the sign, the stage, the title — is the way to the order: a target a thumb finds,
            not one line of words; per-card links do not prefetch (D-126) */}
        <Link href={href} prefetch={false} className="relative block transition-transform duration-[120ms] ease-out active:scale-[0.99]" data-testid="order-open">
        <CardHead
          icon={STAGE_ICON[stage]}
          tone={tone}
          label={STAGE_LABEL[stage]}
          meta={by}
          size={hero ? "lg" : "md"}
          look={review ? "hollow" : "solid"}
          ping={calls && hero && !settled}
          burst={<Burst playKey={party} tone={review ? "ok" : tone} />}
          kicker={
            hero ? (
              // «срочно» stands in the kicker's row: the state and who gave the order keep the whole line under it
              <div className="flex min-h-[20px] items-center justify-between gap-2">
                <Kicker live tone={tone}>
                  <span className="text-muted">Главное сейчас</span>
                </Kicker>
                {urgent}
              </div>
            ) : null
          }
          title={hero ? null : title}
          aside={hero ? null : urgent}
          labelTestId="order-stage"
        />
        {hero ? title : null}
        <HapticSwitch />
        </Link>

        {/* the director's own words with a return, when the board has them (D-173) */}
        {task.status === "rework" ? (
          // somebody's own words on a card are the kit's quote — the same block the head reads a hand-in in
          <Quote tone="warn" className="mt-3">
            <span className="line-clamp-3">{bossLead(task.rework_comment ? reworkBannerText(task.rework_comment) : TEXT.reworkBanner, task)}</span>
          </Quote>
        ) : null}
        {request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
        {task.source_audio_path && (hero || task.status === "sent") ? <AudioOriginal path={task.source_audio_path} /> : null}

        {/* the deadline: counted down in large figures over its bar on the hero; on the rest a thin bar of the
            time left with its end beside it. Handed in, the order has no clock — but the card just
            answered keeps its size for the moment it stands */}
        {deadline && (!review || settled) ? (
          hero ? (
            <TimeLeft
              deadlineIso={task.deadline!}
              startIso={startIso}
              tone={review ? "muted" : barTone}
              late={past && !review}
              loud={dueTone !== "muted"}
              dueCaption={humanAqtobe(deadline, now)}
              startCaption={`выдана ${humanAqtobe(new Date(startIso), now)}`}
              size={46}
              barHeight={12}
              className="mt-3"
              testId="focus-deadline"
            />
          ) : (
            <div className="mt-3 flex items-center gap-3">
              <TimeBar startIso={startIso} deadlineIso={task.deadline!} tone={barTone} height={6} className="min-w-0 flex-1" />
              <span className="nums shrink-0 text-[13px] font-semibold leading-4 transition-colors duration-[400ms]" style={{ color: dueTone === "muted" ? "var(--text-muted)" : TONE_VAR[dueTone] }}>
                {late ? countdownWords(deadline.getTime() - now.getTime()) : `срок ${humanAqtobe(deadline, now)}`}
              </span>
            </div>
          )
        ) : null}

        {review && !settled ? (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-[18px] text-muted">
            <span className="text-ok">
              <HomeIcon name="checks" size={15} weight={2.2} />
            </span>
            <span className="nums min-w-0 truncate">
              {task.completed_at ? `сдано ${humanAqtobe(new Date(task.completed_at), now)} · ` : ""}
              {bossText("проверяет директор", task)}
            </span>
          </p>
        ) : (
          <OrderKeys
            task={task}
            size={hero ? "xl" : calls ? "lg" : "md"}
            settled={settled}
            delegable={delegable}
            delegate={delegate}
            // handed in a moment ago, the main card still keeps the room of the way to more time
            timeDoor={timeDoor || (hero && settled && review && deadline !== null)}
            doorRoom={doorRoom}
            look={keyLook}
            tone={tone}
            onPress={press}
          />
        )}
      </ToneCard>
    </div>
  );
});
