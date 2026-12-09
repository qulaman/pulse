"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode, type RefObject } from "react";

import { DeadlinePill, isUrgentNow, PersonChip, StatusEyebrow, TaskRail } from "@/components/tasks/TaskChrome";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import type { BoardTask } from "@/lib/pulse/board";
import type { DeskAction } from "@/lib/tasks/reasons";
import { isWorking } from "@/lib/tasks/lifecycle";
import type { QuickAnswer } from "@/lib/tasks/answers";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";
import { BUTTON, deadlineLabel, reworkBannerText, STATUS_LABEL, TEXT } from "@/lib/tasks/status-text";
import { isStaleUnaccepted } from "@/lib/tasks/attention";
import { useUndoWindow } from "@/lib/tasks/grace";
import { bossLead, delegateStage, directorByline, holderByline, type Delegate } from "@/lib/tasks/issued";
import { shortName } from "@/lib/people/names";
import { statusWord } from "@/lib/tasks/overview";
import { toneOf } from "@/lib/tasks/tone";
import { usePressGuard } from "@/lib/ui/pressGuard";
import { AudioOriginal } from "./AudioOriginal";
import { DeliveryStatus } from "./DeliveryStatus";
import { Icon, type IconName } from "./icons";
import { QuickAnswers, sendQuickAnswer } from "./director/QuickAnswers";
import { ACTION_ICON, ACTION_LABEL, allActionsFor, isPrimaryKey, LifecycleNotes, wideLabelOf } from "./list/DirectorTaskCard";
import { EmployeeKeys, type EmployeeAction } from "./list/EmployeeKeys";
import { useDirectorControls } from "./list/useDirectorControls";
import { useEmployeeControls } from "./list/useEmployeeControls";
import { Note, RevokedNote, TimeRequestNote, TranscriptSpoiler } from "./TaskNotes";

export type TaskCardVariant = "employee" | "director";

/** A board row carries what the task row does not — a request for time, a suggestion (D-128). */
type CardTask = TaskWithPeople & Partial<Pick<BoardTask, "time_request" | "suggestion" | "nudged_at" | "partial" | "rework_comment">>;

export type TaskCardProps = {
  task: CardTask;
  variant: TaskCardVariant;
  actions: TaskActions;
  companyId: string;
  /** Reason of a decline — it lives in the thread, so only the thread has it. */
  declineReason?: string | null;
  /** The employee's open question — the director answers it right on the card. */
  question?: string | null;
  /** Omitted inside the thread itself: the card must not link to its own page. */
  href?: string;
  /** The director's card: the assignee's pushes do not reach them, so an untaken task is amber at once (D-195). */
  unreachable?: boolean;
  /**
   * A task its head passed down (D-223): the subtask — for the director «Марат · делает Ерлан», for the
   * head holding it «делает Ерлан · в работе» in the place of the keys.
   */
  delegate?: Delegate | null;
  /** The employee's card of a head (D-223, D-226): «Делегировать» in the place of «Уточнить», to these people. */
  delegateTo?: ReadonlySet<string> | null;
  /** The reader, when a manager: «Не могу → Это не ко мне» hands the task over himself (D-226). */
  me?: Pick<Me, "userId" | "role"> | null;
  /** The director's card of a department's task waiting for him — nobody heads its branch (D-224): the department's name. */
  vacant?: string | null;
  /**
   * The screen's clock (`useNow`): a card that stays on screen turns «просрочена» when its time runs out.
   * Absent — the clock read once at mount, for a card that lives only as long as a sheet.
   */
  now?: Date;
};

/* -------------------------------------------------------------------------- */

/**
 * The full card of a task where a list is not the point — Пульс (the director's and the employee's), a person's card.
 * Its buttons are the hooks of «Задачи» (D-83, D-128), so a button means the same thing on
 * every screen: the employee's «Не могу» asks for time or names a colleague here too, the
 * director answers a request for time and hands a task to the suggested person in one tap.
 *
 * Each variant mounts only its own controls: an employee's card never reads the director's lists
 * (rules of repeating tasks, their channel), nor a director's the employee's roster and branch.
 */
export function TaskCard(props: TaskCardProps) {
  return props.variant === "employee" ? <EmployeeTaskCard {...props} /> : <DirectorCard {...props} />;
}

function EmployeeTaskCard(props: TaskCardProps) {
  const { task, actions, companyId, delegateTo = null, me = null } = props;
  const view = useCardView(props);
  const employee = useEmployeeControls({ actions, companyId, tasks: [task], branch: delegateTo, me });
  // the card itself: on Лента a press answers by sending a copy of it flying (D-167)
  const card = useRef<HTMLElement>(null);
  return (
    <CardBody
      props={props}
      view={view}
      cardRef={card}
      onPress={(action) => employee.press(action, task, card.current)}
      onDirectorPress={NO_PRESS}
      onWords={NO_WORDS}
      sheets={employee.sheets}
    />
  );
}

function DirectorCard(props: TaskCardProps) {
  const { task, actions, companyId, question, href } = props;
  const router = useRouter();
  const view = useCardView(props);
  const { request, suggestion, now } = view;
  const director = useDirectorControls({
    base: actions,
    companyId,
    tasks: [task],
    questionOf: () => question ?? null,
    requestOf: () => request,
    suggestionOf: () => suggestion,
    now,
    // on the task's own page there is nothing left to look at
    afterRemove: href ? undefined : () => router.back(),
  });
  const card = useRef<HTMLElement>(null);
  return (
    <CardBody
      props={props}
      view={view}
      cardRef={card}
      onPress={NO_PRESS}
      onDirectorPress={(key) => director.press(key, task)}
      onWords={() => director.answer(task, null)}
      sheets={director.sheets}
    />
  );
}

const NO_PRESS = () => {};
const NO_WORDS = () => {};

type CardView = ReturnType<typeof useCardView>;

/** What both variants read off the task: the clock, the deadline, the tone, a request for time, a suggestion. */
function useCardView({ task, variant, unreachable = false, now: screenNow }: TaskCardProps) {
  // without the screen's clock it is read once per mount: a lazy initializer is allowed where render is not
  const [mounted] = useState(() => new Date());
  const now = screenNow ?? mounted;
  const deadline = deadlineLabel(task, now);
  // the holder reads a new task and a return in their own colours (`mine`); to the director a new task is
  // amber once nobody has taken it for half an hour — or at once when the assignee's pushes do not reach them
  const tone = toneOf(task.status, deadline.overdue, {
    mine: variant === "employee",
    attention: variant !== "employee" && (isStaleUnaccepted(task, now) || (unreachable && task.status === "sent")),
  });
  const request = task.time_request && isWorking(task.status) ? task.time_request : null;
  const suggestion = task.status === "declined" ? (task.suggestion ?? null) : null;
  return { now, deadline, tone, request, suggestion };
}

function CardBody({
  props,
  view,
  cardRef,
  onPress,
  onDirectorPress,
  onWords,
  sheets,
}: {
  props: TaskCardProps;
  view: CardView;
  cardRef: RefObject<HTMLElement | null>;
  onPress: (action: EmployeeAction) => void;
  onDirectorPress: (key: DeskAction) => void;
  onWords: () => void;
  sheets: ReactNode;
}) {
  const { task, variant, actions, companyId, declineReason, question, href, delegate = null, delegateTo = null, vacant = null } = props;
  const { now, deadline, tone, request, suggestion } = view;
  // who gave it and who does it (D-222, D-223, D-224): «Марат → Ерлан», «Марат · делает Ерлан · в работе»,
  // «Ерлан · Склад · без руководителя» to the director, «от Марата» to the holder of a department's task;
  // null — the name as always
  const passed = variant === "director" ? directorByline(task, delegate, vacant) : holderByline(task);
  const byline = passed && variant === "director" && delegate ? `${passed} · ${delegateStage(delegate)}` : passed;
  const dimmed = task.status === "revoked" || task.status === "done";

  const urgent = (
    <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[12px] font-semibold leading-4 text-warn">
      <Icon name="flame" size={13} />
      {TEXT.urgent}
    </span>
  );

  const title = <h2 className="text-[19px] font-semibold leading-6 text-text">{task.title}</h2>;

  return (
    <article
      ref={cardRef}
      className={[
        "card relative overflow-hidden p-4 pl-5 transition-transform duration-[120ms] active:scale-[0.995]",
        dimmed ? "opacity-70" : "",
      ].join(" ")}
      data-tone={tone}
    >
      {/* the state reads before the text does: rail and tint, then the two facts of row 1 */}
      <TaskRail tone={tone} />

      {/* row 1: status and due */}
      <div className="relative flex items-center justify-between gap-2">
        <StatusEyebrow status={task.status} overdue={deadline.overdue} tone={tone} word={statusWord(task, variant, now)} />
        <DeadlinePill task={task} now={now} />
      </div>

      {/* row 2: title; per-card links do not prefetch — forty cards were forty background
          renders of the task's layout, each with its own session check (D-126) */}
      <div className="relative mt-2">
        {href ? (
          <Link href={href} prefetch={false} className="block">
            {title}
          </Link>
        ) : (
          title
        )}
      </div>

      {/* row 3: who and how urgent — the other side of the order: the holder to the director, who
          gave it to the employee (the list and the task's screen say the same, D-194) */}
      {(variant === "director" ? task.assignee : task.author) || (task.priority === "high" && !isUrgentNow(task)) ? (
        <div className="relative mt-3 flex flex-wrap items-center gap-2">
          {variant === "director" && task.assignee ? <PersonChip fullName={task.assignee.full_name} label={byline ?? undefined} /> : null}
          {variant === "employee" && task.author ? <PersonChip fullName={task.author.full_name} label={byline ?? undefined} /> : null}
          {task.priority === "high" && !isUrgentNow(task) ? urgent : null}
        </div>
      ) : null}

      {task.body ? <p className="relative mt-1.5 text-[15px] leading-[21px] text-muted">{task.body}</p> : null}

      {variant === "director" && task.status !== "scheduled" && task.status !== "revoked" ? (
        <div className="relative">
          <DeliveryStatus taskId={task.id} status={task.status} assigneeId={task.assignee_id} onSendNow={() => actions.sendNow(task.id)} />
        </div>
      ) : null}

      {task.source_audio_path ? (
        <div className="relative">
          <AudioOriginal path={task.source_audio_path} />
        </div>
      ) : null}

      <TranscriptSpoiler task={task} className="relative" />

      <StatusNote task={task} declineReason={declineReason} />

      {variant === "employee" && request ? <TimeRequestNote proposed={request.proposed} now={now} className="relative" boss={task} /> : null}
      {variant === "director" ? (
        <div className="relative">
          <LifecycleNotes task={task} request={request} suggestion={suggestion} partial={Boolean(task.partial)} nudgedAt={task.nudged_at ?? null} now={now} />
        </div>
      ) : null}

      {variant === "director" && question ? (
        <QuestionBanner
          question={question}
          deadline={task.deadline}
          now={now}
          onAnswer={(answer) => {
            sendQuickAnswer(actions, task.id, companyId, answer);
            toast("Ответил");
          }}
          onWords={onWords}
        />
      ) : null}

      {variant === "employee" && delegate ? (
        // passed down (D-223): who does it and where it is, in the place of the head's keys
        <p className="relative mt-4 flex min-h-[44px] items-center gap-2 rounded-[12px] bg-surface-2/70 px-3 text-[14px] text-muted" data-testid="card-doing">
          <Icon name="swap" size={16} />
          <span className="min-w-0 truncate">
            делает {shortName(delegate.assignee?.full_name) || "сотрудник"} · {delegateStage(delegate)}
          </span>
        </p>
      ) : variant === "employee" ? (
        <EmployeeKeys status={task.status} className="relative" delegable={Boolean(delegateTo)} onPress={onPress} />
      ) : (
        <DirectorButtons
          taskId={task.id}
          actions={allActionsFor(task, { request: Boolean(request), suggestion: Boolean(suggestion) })}
          label={(key) => wideLabelOf(key, request, suggestion, now) ?? (key === "reassign" ? BUTTON.reassign : ACTION_LABEL[key])}
          onPress={onDirectorPress}
        />
      )}

      {sheets}
    </article>
  );
}

/* -------------------------------------------------------------------------- */

function QuestionBanner({
  question,
  deadline,
  now,
  onAnswer,
  onWords,
}: {
  question: string;
  deadline: string | null;
  now: Date;
  onAnswer: (answer: QuickAnswer) => void;
  onWords: () => void;
}) {
  return (
    <div className="mt-3">
      <Note tone="warn" icon={<Icon name="question" size={15} />} className="relative">
        {question}
      </Note>
      <QuickAnswers question={question} deadline={deadline} now={now} onAnswer={onAnswer} onWords={onWords} />
    </div>
  );
}

/** The state said in words where the head does not say enough: a return, a refusal, a recall, «принята». */
function StatusNote({ task, declineReason }: { task: CardTask; declineReason?: string | null }) {
  if (task.status === "rework") {
    // the director's own words with the return, when the board has them — not a pointer to
    // «комментарий внутри» behind a link nobody sees as one (D-173)
    return (
      <Note tone="redo" icon={<Icon name="rotate" size={15} />} className="relative">
        <span className="line-clamp-3">{bossLead(task.rework_comment ? reworkBannerText(task.rework_comment) : TEXT.reworkBanner, task)}</span>
      </Note>
    );
  }
  if (task.status === "declined") {
    return (
      <Note tone="danger" icon={<Icon name="hand" size={15} />} className="relative">
        Отказ{declineReason ? `: ${declineReason}` : ""}
      </Note>
    );
  }
  if (task.status === "revoked") return <RevokedNote task={task} className="relative" />;
  if (task.status === "done") {
    return (
      <Note tone="gold" icon={<Icon name="check" size={15} />} className="relative">
        {STATUS_LABEL.done}
      </Note>
    );
  }
  return null;
}

/**
 * Every move the task allows, in the order of «Все действия»; the first is loud when it closes the director's turn.
 * While «Принято · Отменить» is up «Выдать снова» does not stand where «Принять» was, and a key that took a pressed
 * one's place waits out the double tap (D-266).
 */
function DirectorButtons({
  taskId,
  actions: all,
  label,
  onPress,
}: {
  taskId: string;
  actions: DeskAction[];
  label: (key: DeskAction) => string;
  onPress: (key: DeskAction) => void;
}) {
  const accepting = useUndoWindow(taskId);
  const actions = accepting ? all.filter((key) => key !== "reissue") : all;
  const guard = usePressGuard(actions.join());
  return (
    <div className="relative mt-4 flex flex-wrap gap-2" {...guard}>
      {actions.map((key, index) => {
        const quiet = key === "remove" || key === "cancel" || key === "revoke" || key === "keep";
        const icon = ACTION_ICON[key];
        return (
          <Button
            key={key}
            data-testid={`task-action-${key}`}
            variant={index === 0 && isPrimaryKey(key, null) ? "primary" : quiet ? "ghost" : "secondary"}
            className={key === "remove" ? "!text-danger/80" : ""}
            icon={icon ? <Icon name={icon as IconName} /> : undefined}
            onClick={() => onPress(key)}
          >
            {key === "remove" ? BUTTON.remove : label(key)}
          </Button>
        );
      })}
    </div>
  );
}
