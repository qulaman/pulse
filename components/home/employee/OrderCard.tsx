"use client";

import Link from "next/link";
import { memo, useRef, useState } from "react";

import { Burst, CardHead, DueLine, HomeIcon, KeyLook, Kicker, Quote, Receipt, TimeBar, TimeFoot, TimeLeft, ToneCard, turnAttrs, useTurn, type HomeIconName, type KeyStrength } from "@/components/home/kit";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { EmployeeKeys, type EmployeeAction, type KeysSize } from "@/components/tasks/list/EmployeeKeys";
import { TimeRequestNote } from "@/components/tasks/TaskNotes";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { startIsoOf } from "@/lib/home/countdown";
import { checkOf, STAGE_LABEL, stageCalls, stageOf, stageTone, type HomeStage } from "@/lib/home/stage";
import type { BoardTask } from "@/lib/pulse/board";
import { RELAY_LABEL, relayDetail, relayOf, relayTone } from "@/lib/tasks/chain";
import { bossLead, bossText, fromName, type Delegate } from "@/lib/tasks/issued";
import { moveWords, useMoveWay } from "@/lib/tasks/in-flight";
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

/**
 * «Нужно больше времени» (D-187) — the quiet way to the deadline's own sheet: at the right end of
 * the card's last line, beside when the order was handed out (`TimeFoot door`). Not a key of the
 * card's three. The line keeps its room without it, so a new order's card is as tall before «Принял»
 * as after; the tap target is 44 px over a line of 24.
 */
export function TimeDoor({ onPress, testId = "order-more-time" }: { onPress: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="relative -my-2.5 -mr-1 flex min-h-[44px] shrink-0 items-center gap-1.5 pl-3 pr-1 text-[13px] font-medium leading-4 text-muted transition-transform duration-[120ms] ease-out active:scale-[0.97]"
      data-testid={testId}
    >
      <HomeIcon name="clockPlus" size={15} />
      {TEXT.cantTime}
      <HapticSwitch />
    </button>
  );
}

/**
 * What stands under an order where its keys are (D-264), on its own card and on the deadline card
 * alike: the product's three keys (`EmployeeKeys`, principle 2); in their place, for a moment after
 * the tap, the receipt of what the tap did — «Принято · в работе», or «Сдано · ждёт директора» for
 * work handed in — the keys' room kept, so a second tap lands on nothing; or, for an order passed
 * down, who does it and where it is (D-223).
 * `look` — how strong the main key is drawn, in `tone` (`KeyStrength`); null — as the product draws
 * it, in the accent: the one such key of a screen.
 */
export function OrderKeys({
  task,
  size,
  settled = false,
  delegable = false,
  delegate = null,
  look = null,
  tone = "muted",
  rowKey = false,
  onPress,
}: {
  task: BoardTask;
  size: KeysSize;
  settled?: boolean;
  delegable?: boolean;
  delegate?: Delegate | null;
  look?: KeyStrength | null;
  tone?: Tone;
  /** a one-row set on a card that calls (late, returned): its main key wears the card's colour too */
  rowKey?: boolean;
  onPress: (action: EmployeeAction) => void;
}) {
  // the tap the server has not answered yet: the receipt waits for the answer (D-266)
  const way = useMoveWay(task.id, task.status);
  const moving = way?.to ?? null;
  const relay = relayOf(task, delegate);
  if (relay) {
    // passed down (D-223, D-269): who does it and where it is, in the holder's words and in the card's
    // colour (`relayTone`) — the hand-in is the head's own move (amber), a refusal his to solve (red)
    const loud = tone === "warn" || tone === "danger";
    return (
      <p className="mt-3 flex min-h-[48px] items-center gap-2 rounded-[16px] bg-surface-2/70 px-3 text-[15px] leading-5 text-text/85" data-testid="card-doing" data-step={relay.step}>
        <span className="flex shrink-0" style={{ color: TONE_VAR[tone] }}>
          <HomeIcon name="delegate" size={18} />
        </span>
        <span className="min-w-0 truncate" style={loud ? { color: TONE_VAR[tone] } : undefined}>
          {relayDetail(relay, "holder")}
        </span>
      </p>
    );
  }
  if (settled) {
    const handedIn = task.status === "pending_review";
    // the tap is written; its answer stands where the keys were
    return (
        <div className={`mt-3 flex items-center justify-center ${KEYS_ROOM[size]}`} data-testid="order-settled">
          {/* what the tap did — «Принял» also when the deadline is close and the card's own stage says that;
              handed-in work waits for whoever runs the order (D-222) — said short: with «руководителя»
              the words still stand on the plate's one line */}
          <Receipt plate tone="ok" icon={handedIn ? "checks" : "check"}>
            {moving ? moveWords(way, true) : handedIn ? bossText("Сдано · ждёт директора", task) : STAGE_LABEL.working}
          </Receipt>
        </div>
    );
  }
  return (
    <KeyLook look={look} tone={tone} row={rowKey}>
      <EmployeeKeys status={task.status} delegable={delegable} size={size} onPress={onPress} className="!mt-3" />
    </KeyLook>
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
  now: clock,
  onAction,
  hero = false,
  settled = false,
  delegable = false,
  delegate = null,
  keyLook = null,
  lead = hero,
  onFold,
  roomy = false,
}: {
  task: BoardTask;
  now: Date;
  onAction: (action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => void;
  hero?: boolean;
  settled?: boolean;
  keyLook?: KeyStrength | null;
  /** the one card that leads the screen — the main deed, or the first of a head's own orders on top: in the calm look it alone keeps its colour and light */
  lead?: boolean;
  /** a head holding the order may pass it down: «Делегировать» in the place of «Уточнить» (D-223) */
  delegable?: boolean;
  /** passed down already: who does it and where it is, in the place of the keys (D-223) */
  delegate?: Delegate | null;
  /** the card was unfolded from a compact one (`OrderRow`): «⌄» at its corner folds it back */
  onFold?: () => void;
  /** the card stands where the person came to decide — a tile's sheet, a compact card unfolded: all three keys are drawn as keys, the main one on a row of its own */
  roomy?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  // handed in and waiting on a check — the person's own, or accepted by their head while the order
  // above is open (D-269): the words and the colour of who checks it (`checkOf`)
  const check = checkOf(task);
  // the deadline comes while the card is looked at: it turns over, and its other face is «Просрочено» —
  // the old face stands till the card is edge-on (`now` is the clock of the face shown). Handed-in work has no clock.
  const { now, turning } = useTurn(clock, task.deadline, check === null);
  const stage = stageOf(task, now) ?? "working";
  // passed down: «Делегирована» in the holder's colour, whatever the order's own stage (D-269)
  const relay = relayOf(task, delegate);
  const relayLate = relay !== null && task.deadline !== null && new Date(task.deadline).getTime() < now.getTime();
  const tone = relay ? relayTone(relay, "holder", relayLate) : check ? check.tone : stageTone(stage);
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
  // «Не могу» is the same sheet, not while a request already waits, and not while a tap is being answered
  const timeDoor = Boolean(hero && deadline && isWorking(task.status) && task.status !== "sent" && !request && !delegate && !settled);
  const by = fromWhom(task);
  const dueTone = deadlineToneOf(task, now);
  // the bar is the deadline's: red past it (a new order and a return too — their card keeps its stage colour), amber inside a day
  const barTone = late || dueTone === "danger" ? "danger" : dueTone === "warn" ? "warn" : tone;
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
    <div ref={card} data-testid={hero ? "home-focus" : "home-order"} data-task={task.id} data-stage={stage} {...turnAttrs(turning)}>
      <ToneCard tone={tone} weight={calls || hero ? "loud" : review ? "quiet" : "normal"} sweep={hero && calls && !settled} flashKey={flash} className="p-4" stage={stage} lead={lead}>
        {/* the whole head — the sign, the stage, the title — is the way to the order: a target a thumb finds,
            not one line of words; per-card links do not prefetch (D-126) */}
        <Link href={href} prefetch={false} className="relative block transition-transform duration-[120ms] ease-out active:scale-[0.99]" data-testid="order-open">
        <CardHead
          icon={relay ? "delegate" : check?.returned ? "rework" : STAGE_ICON[stage]}
          tone={tone}
          label={relay ? RELAY_LABEL : check ? check.label : STAGE_LABEL[stage]}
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
            ) : urgent ? (
              // on a card of the list too: beside the head it took the room of who gave the order («от Т…» at 393 px)
              <div className="mb-1 flex">{urgent}</div>
            ) : null
          }
          title={hero ? null : title}
          labelTestId="order-stage"
          // the room of «⌄», which lies over the head's corner
          aside={onFold ? <span className="w-7 shrink-0" aria-hidden /> : undefined}
        />
        {hero ? title : null}
        <HapticSwitch />
        </Link>
        {onFold ? (
          // unfolded from a compact card: the same sign, turned over, folds it back
          <button type="button" onClick={onFold} aria-expanded aria-label="Свернуть" className="absolute right-1 top-1 z-[1] flex h-11 w-11 items-center justify-center text-muted transition-transform duration-[120ms] ease-out active:scale-[0.94]" data-testid="order-fold">
            <span aria-hidden className={`${kit.chevDown} flex`} data-open="">
              <HomeIcon name="arrow" size={18} />
            </span>
            <HapticSwitch />
          </button>
        ) : null}

        {/* the director's own words with a return, when the board has them (D-173) */}
        {task.status === "rework" ? (
          // somebody's own words on a card are the kit's quote — the same block the head reads a hand-in in
          <Quote tone="redo" className="mt-3">
            <span className="line-clamp-3">{bossLead(task.rework_comment ? reworkBannerText(task.rework_comment) : TEXT.reworkBanner, task)}</span>
          </Quote>
        ) : null}
        {request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
        {task.source_audio_path && (hero || task.status === "sent") ? <AudioOriginal path={task.source_audio_path} /> : null}

        {/* the deadline is the card's one figure: on the hero the time left, counted down in the largest
            figures of the screen over its bar; on the rest the deadline's hour — the computer's «сегодня до
            18:00» — before a thin bar of the time left. Handed in, the order has no clock — but the card
            just answered keeps its size for the moment it stands */}
        {deadline && (!review || settled) ? (
          hero ? (
            <TimeLeft
              deadlineIso={task.deadline!}
              startIso={startIso}
              tone={review ? "muted" : barTone}
              // handed in, the order has no clock running: the figures and the bar stand where they were at the tap
              stopped={review}
              late={past && !review}
              loud={dueTone !== "muted"}
              dueCaption={humanAqtobe(deadline, now)}
              className="mt-3.5"
              testId="focus-deadline"
            />
          ) : (
            <div className="mt-2.5 flex items-center gap-3">
              <DueLine deadline={deadline} now={now} caption={humanAqtobe(deadline, now)} tone={dueTone} late={past} />
              <TimeBar startIso={startIso} deadlineIso={task.deadline!} tone={barTone} height={6} late={past} stopped={review} className="min-w-0 flex-1" />
            </div>
          )
        ) : null}

        {review && !settled ? (
          // the stage over it says who checks it; the quiet line — what has already happened: when it was
          // handed in, or that the head has accepted it (D-269) — the words turn in place, the card stays
          <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-[18px] text-muted" data-testid="order-check">
            <span style={{ color: TONE_VAR[check?.returned ? "redo" : "ok"] }}>
              <HomeIcon name={check?.returned ? "rework" : "checks"} size={15} weight={2.2} />
            </span>
            <span className="nums min-w-0 truncate">
              {check?.note ?? (task.completed_at ? `сдано ${humanAqtobe(new Date(task.completed_at), now)}` : "сдано")}
            </span>
          </p>
        ) : (
          <OrderKeys
            task={task}
            // the tall stack is the main deed's and a new order's («Принял» is the tap the screen is for);
            // work in hand — late or returned too — keeps one row, as the deadline card does
            // …and the receipt of «Принял» stands in the room the tapped keys had: nothing under the card moves up
            size={hero ? "xl" : stage === "waiting" || roomy || (settled && task.status !== "pending_review") ? "lg" : "md"}
            settled={settled}
            delegable={delegable}
            delegate={delegate}
            look={keyLook}
            tone={tone}
            rowKey={calls}
            onPress={press}
          />
        )}
        {/* the last line of the main deed: when it was handed out, and the way to more time at its right
            end — the line keeps its room on a new order too, so the card is as tall before «Принял» as after */}
        {hero && deadline && (!review || settled) ? (
          <TimeFoot startCaption={`выдана ${humanAqtobe(new Date(startIso), now)}`} door={timeDoor ? <TimeDoor onPress={() => press("time")} /> : null} className="mt-2" />
        ) : null}
      </ToneCard>
    </div>
  );
});
