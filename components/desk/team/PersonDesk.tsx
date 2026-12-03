"use client";

import { ArrowRight, Bell, BellOff, CalendarOff, ClipboardCheck, Phone } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, ViewTransition, type ReactNode } from "react";

import { useDeskParams, writeDeskAddress } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { Morph } from "@/components/desk/ui/Morph";
import { DataGrid, type Column } from "@/components/desk/ui/DataGrid";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import type { Tone } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { usePushTest } from "@/components/push/usePushTest";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { useMinute } from "@/components/tasks/list/TaskList";
import { Button } from "@/components/ui/Button";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { SWITCH_SWAP } from "@/lib/desk/motion";
import { humanAqtobe } from "@/lib/ai/time";
import { timeOf } from "@/lib/daily-report/format";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { pointsTone } from "@/lib/desk/format";
import { DESK_STATUS_LABEL } from "@/lib/desk/tasks";
import { useCompanySettings } from "@/lib/dictionary-queries";
import { assignableRoles, canChangeAccess, canEditPerson, canHeadEdit, canIssueCode, canResetLogin, type Who } from "@/lib/people/access";
import { usePhones, useSavePhone, useSavePhoto, useSetWorking, useStanding } from "@/lib/people/card-queries";
import { alarmLoad, useOwnRule, useTeamLoads } from "@/lib/people/loads";
import { bossOf, branchOf, departmentOf, departmentPath, hasDepartment, headedBy, looseManager, type Department } from "@/lib/people/org";
import { useDepartments, useMyBranch } from "@/lib/people/org-queries";
import { cleanPhone, phoneHref } from "@/lib/people/phone";
import {
  AVAILABILITY_LABEL,
  ROLE_LABEL,
  usePeople,
  usePerson,
  usePersonMessages,
  useUpdatePerson,
  type Person,
  type PersonMessage,
} from "@/lib/people/queries";
import { useTeamBalances } from "@/lib/points/queries";
import { usePushHealth } from "@/lib/push/health-query";
import { canManageTeam } from "@/lib/routes";
import { useComposeStore } from "@/lib/store/compose";
import { useMe, useMyTasks, type TaskWithPeople } from "@/lib/tasks/queries";
import { personFeedHref } from "@/lib/desk/reports-address";
import { deadlineLabel, isOverdue, type TaskStatus } from "@/lib/tasks/status-text";

import { deskDraftOf, deskPatchOf, headPatchOf } from "./draft";
import { NextWithoutLogin } from "./NextWithoutLogin";
import { CopyButton, FormRow } from "./fields";
import { dropHandover, peekHandover } from "./handoff";
import { CardSection, HeroFacts, SectionTabs, type HeroFact, type PageSectionLink } from "./Hero";
import { useScreenKeys } from "./keys";
import { LoginBlock } from "./LoginBlock";
import { PersonEditor } from "./PersonEditor";
import { PersonMovesBar, usePersonMoves, type MoveHandlers } from "./PersonMoves";
import { personFacts } from "./PersonPeek";
import { PersonStats } from "./PersonStats";
import { RemoveDialog, type RemoveMode } from "./RemoveDialog";
import { addressOf, AVAILABILITY_TONE, GridBone, LoadFailed, loadWords, reviveWords, roleLine, StateWord, workNote } from "./shared";
import { stateTone, TileFace, tileState } from "./TeamGrid";

const OPEN: TaskStatus[] = ["scheduled", "sent", "accepted", "in_progress", "rework"];
const CLOSED: TaskStatus[] = ["done", "declined", "revoked"];
const NO_DEPARTMENTS: Department[] = [];
const NO_PERSON_TASKS: TaskWithPeople[] = [];

/** A message in one line: the new state, the photo's caption or the words; empty — nothing to show. */
function messageLine(m: PersonMessage): string {
  if (m.type === "status_change") {
    const next = (m.meta as { new_status?: TaskStatus } | null)?.new_status;
    return next ? `→ ${DESK_STATUS_LABEL[next]}` : "";
  }
  if (m.type === "photo") return `Фото: ${m.content ?? "к отчёту"}`;
  return m.content?.trim() ?? "";
}

/** A person who gets the work — the dashboard, the load and the ring are theirs (the grid's rule). */
function isCrew(person: Person): boolean {
  return person.role !== "director" && person.role !== "tv";
}

/** The ring of the face, the director's: read from the team's loads, the alarm from his own tasks (R17). */
function LoadedFace({ person, size }: { person: Person; size: number }) {
  const loads = useTeamLoads();
  return <TileFace person={person} size={size} state={tileState(person, alarmLoad(loads.data?.[person.id]), isCrew(person))} />;
}

/** The load in words, as the grid's card says it. */
function LoadChip({ person }: { person: Person }) {
  const loads = useTeamLoads();
  if (!loads.data) return null;
  const load = alarmLoad(loads.data[person.id]);
  return (
    <span className="team-chip" data-tone={stateTone(tileState(person, load, true))}>
      {loadWords(load)}
    </span>
  );
}

/** Their phone does not hear the work: said at the top, where it is seen before a task is given. */
function DeafChip({ personId }: { personId: string }) {
  const health = usePushHealth();
  const push = health.data?.get(personId);
  if (!push || (push.state !== "off" && push.state !== "broken")) return null;
  return (
    <span className="team-chip" data-tone="danger" title="Пока пуши не доходят, человек узнаёт о задачах, только открыв Pulse">
      <BellOff size={14} aria-hidden />
      {push.state === "broken" ? "пуш не прошёл" : "уведомления не включены"}
    </span>
  );
}

/**
 * The person at the top of their page (D-174), in the language of the grid's card: the big circle
 * with the ring of their state, the name, the position and the role, the chips — away, the load,
 * the phone, a deaf phone — and the moves on the right; for the director, under them, the load as
 * numbers that lead to «Задачи», the points and today's report.
 */
function PersonHero({
  person,
  director,
  phone,
  pushKnown,
  moves,
  children,
}: {
  person: Person;
  director: boolean;
  phone: string | null;
  /** the push health is the editor's to read */
  pushKnown: boolean;
  moves: ReactNode;
  children?: ReactNode;
}) {
  const works = person.is_active && person.role !== "tv";
  const away = works && person.availability !== "active";
  // a manager who heads no department: the role is said with it (D-221, A-4)
  const loose = looseManager(person, useDepartments().data ?? NO_DEPARTMENTS);
  const line = [roleLine(person), loose ? "не ведёт отдел" : null, person.is_active ? null : "не в команде"].filter(Boolean).join(" · ");
  return (
    <section className="person-hero" data-testid="desk-person-identity" data-gone={person.is_active ? undefined : ""}>
      <div className="person-hero-top">
        {/* the circle and the name came from the tile or the card in «Команда» (D-184) */}
        <span className="person-hero-face">
          <Morph part="face" id={person.id}>
            {director && works ? <LoadedFace person={person} size={88} /> : <TileFace person={person} size={88} state={tileState(person, undefined, false)} />}
          </Morph>
        </span>
        <div className="person-hero-who">
          <Morph part="name" id={person.id}>
            <h1 className="person-hero-name" title={person.full_name}>
              {person.full_name}
            </h1>
          </Morph>
          <p className="person-hero-line">{line}</p>
          <p className="person-hero-chips">
            {away ? (
              <span className="team-chip" data-tone="muted">
                <CalendarOff size={14} aria-hidden />
                {AVAILABILITY_LABEL[person.availability].toLowerCase()}
              </span>
            ) : null}
            {director && works && isCrew(person) ? <LoadChip person={person} /> : null}
            {phone && person.role !== "tv" ? (
              <span className="team-chip" data-tone="muted">
                <Phone size={14} aria-hidden />
                <a href={phoneHref(phone)} className="nums hover:underline">
                  {phone}
                </a>
                <CopyButton text={() => phone} label="Скопировать телефон" done="Скопировал телефон" />
              </span>
            ) : null}
            {pushKnown && works ? <DeafChip personId={person.id} /> : null}
          </p>
        </div>
        <div className="person-hero-moves">{moves}</div>
      </div>
      {children ? <div className="person-hero-stats">{children}</div> : null}
    </section>
  );
}

/** Today's report as a tile beside the load, leading to «Отчёты»: «сдан в 18:04» / «ещё не сдан». */
function TodayReport({ personId, companyId, now }: { personId: string; companyId: string | undefined; now: Date }) {
  const settings = useCompanySettings();
  const day = useTeamDailyReportDay(todayYmd(now), companyId, settings.data?.daily_report.enabled === true);
  const row = day.data?.rows.find((r) => r.user_id === personId);
  if (!row || row.state === "off") return null;
  const text =
    row.state === "submitted"
      ? `сдан в ${timeOf(row.report?.submitted_at)}`
      : row.state === "pending"
        ? "ещё не сдан"
        : row.state === "missed"
          ? "не сдан"
          : row.availability === "sick"
            ? "на больничном"
            : "в отпуске";
  return (
    <Link href={personFeedHref(personId, todayYmd(now))} className="person-report" data-state={row.state} data-testid="desk-person-report">
      <ClipboardCheck size={16} className="person-report-icon" aria-hidden />
      <span className="flex min-w-0 flex-col">
        <span className="person-report-value">{text}</span>
        <span className="person-report-label">отчёт за сегодня</span>
      </span>
      <ArrowRight size={14} className="person-report-arrow" aria-hidden />
    </Link>
  );
}

/**
 * The director's numbers of the hero: the load that leads to the tasks, the points, today's report.
 * «в работе» is all the person's work; «просрочено» and «на проверке» — the director's own (R17).
 */
function DirectorFacts({ person, companyId, pointsOn, now }: { person: Person; companyId: string | undefined; pointsOn: boolean; now: Date }) {
  const loads = useTeamLoads();
  const balances = useTeamBalances(pointsOn);
  const load = alarmLoad(loads.data?.[person.id]);
  const works = person.is_active && person.role !== "tv";
  // a director's card shows the load only when somebody did give them a task
  const loaded = works && (person.role !== "director" || (load?.active ?? 0) > 0);
  if (!loaded) return null;
  const balance = balances.data?.[person.id] ?? 0;
  const facts: HeroFact[] = personFacts(person.id, load);
  // no points came: no figure, rather than a zero
  if (pointsOn && person.role !== "director" && !balances.isLoadingError) {
    facts.push({ key: "points", value: balance, label: "очков", tone: pointsTone(balance), href: "/desk/rating", title: "Рейтинг" });
  }
  return (
    <>
      {loads.isLoading ? (
        <span className="skeleton block h-[58px] w-[420px] max-w-full rounded-[8px] bg-surface-2" />
      ) : loads.isLoadingError ? (
        <LoadFailed what="нагрузку" onRetry={() => void loads.refetch()} />
      ) : (
        <HeroFacts facts={facts} className="person-facts" />
      )}
      <TodayReport personId={person.id} companyId={companyId} now={now} />
    </>
  );
}

/**
 * The person's tasks — all their work, whoever gave it (R17, A-7): a department's task says whose
 * it is («Продажи · от Марата»), a late deadline is red only on the director's own; what waits for
 * the director first. And the last words they wrote in them.
 */
function DirectorLists({ person, meId, now }: { person: Person; meId: string; now: Date }) {
  const router = useRouter();
  const loads = useTeamLoads();
  const mine = useMyTasks(person.id);
  const owns = useOwnRule();
  const departments = useDepartments().data ?? NO_DEPARTMENTS;
  const messages = usePersonMessages(person.id);
  const [showClosed, setShowClosed] = useState(false);
  const load = loads.data?.[person.id];
  const works = person.is_active && person.role !== "tv";
  const givable = works && person.role !== "director" && person.id !== meId;
  const loaded = works && (person.role !== "director" || (load?.active ?? 0) > 0);
  const tasks = mine.data ?? NO_PERSON_TASKS;
  const review = tasks.filter((t) => t.status === "pending_review");
  const open = tasks.filter((t) => OPEN.includes(t.status));
  const closed = tasks.filter((t) => CLOSED.includes(t.status));
  // what waits for the director first — his own handed in; the rest by urgency, the stage rings tell
  // the rest, no group titles over the rows
  const rows = [...review.filter(owns), ...open, ...review.filter((t) => !owns(t)), ...(showClosed ? closed : [])];
  const openTask = (id: string) => router.push(`/desk/tasks?id=${id}`);
  const shown = (messages.data ?? []).filter((m) => messageLine(m)).slice(0, 8);
  const noteOf = (t: TaskWithPeople) => (t.department_id ? workNote(departments.find((d) => d.id === t.department_id)?.name, t.author?.full_name) : null);

  const columns: Column<TaskWithPeople>[] = [
    {
      key: "title",
      title: "Задача",
      render: (t) => {
        const note = noteOf(t);
        return (
          <span className="flex min-w-0 items-center gap-2.5">
            <StatusGlyph status={t.status} overdue={owns(t) && isOverdue(t, now)} size={16} />
            <span className="truncate" title={note ? `${t.title} · ${note}` : t.title}>
              {t.title}
              {note ? (
                <span className="text-muted" data-testid="desk-person-task-note">
                  {" "}
                  · {note}
                </span>
              ) : null}
            </span>
          </span>
        );
      },
    },
    {
      key: "status",
      title: "Статус",
      width: "132px",
      // late is told by the ring and the deadline, the word stays the state's (lib/tasks/status-text)
      // a task handed to someone else is «передана» here as in «Задачи», not «отозвана» (D-128)
      render: (t) => <StateWord tone="muted">{t.status === "revoked" && t.passed_to ? "передана" : DESK_STATUS_LABEL[t.status].toLowerCase()}</StateWord>,
    },
    {
      key: "deadline",
      title: "Срок",
      width: "136px",
      sort: (a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"),
      render: (t) => {
        const label = deadlineLabel(t, now);
        // the red pencil only on the director's own (R17): a department's late task is its head's to chase
        const late = owns(t) && isOverdue(t, now);
        return (
          <When overdue={late} className={label.none ? "text-muted" : ""}>
            {label.text}
          </When>
        );
      },
    },
  ];

  return (
    <>
      {loaded || tasks.length > 0 ? (
        <CardSection
          id="person-tasks"
          title="Задачи"
          count={review.length + open.length}
          testId="desk-person-tasks"
          bare
          end={
            <>
              {closed.length > 0 ? (
                <button type="button" className="person-section-move" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}>
                  {showClosed ? "Скрыть закрытые" : `Закрытые · ${closed.length}`}
                </button>
              ) : null}
              {tasks.length > 0 ? (
                <Link href={`/desk/tasks?who=${person.id}&whose=all`} className="person-section-move">
                  Все в «Задачах»
                  <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </>
          }
        >
          {mine.isLoading ? (
            <GridBone rows={3} columns={3} />
          ) : mine.isLoadingError ? (
            <LoadFailed what="задачи" onRetry={() => void mine.refetch()} />
          ) : (
            <DataGrid
              aria-label="Задачи"
              columns={columns}
              rows={rows}
              rowKey={(t) => t.id}
              onActivate={(t) => openTask(t.id)}
              onRowClick={(t) => openTask(t.id)}
              empty={<EmptyState tone={works ? "ok" : undefined} title="Открытых задач нет" hint={givable ? "«Дать задачу» (T) — и строка поручения уже знает, кому" : undefined} />}
            />
          )}
        </CardSection>
      ) : null}

      <CardSection id="person-messages" title="Последние сообщения" count={shown.length} testId="desk-person-messages">
        {messages.isLoading ? (
          <SkeletonGroup>
            <Bone h={34} />
          </SkeletonGroup>
        ) : messages.isLoadingError ? (
          <LoadFailed what="сообщения" onRetry={() => void messages.refetch()} />
        ) : shown.length === 0 ? (
          <p className="person-empty">Пока ни одного сообщения в задачах</p>
        ) : (
          <ul className="person-messages">
            {shown.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => openTask(m.task_id)}
                  className="person-message grid w-full grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto] items-baseline gap-x-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40"
                >
                  <span className="truncate text-[14px] leading-5">{messageLine(m)}</span>
                  <span className="truncate text-[13px] leading-5 text-muted">{m.task?.title ?? "Задача"}</span>
                  <When className="shrink-0 text-[13px] leading-5 text-muted">{humanAqtobe(new Date(m.created_at), now)}</When>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardSection>
    </>
  );
}

/** Under a head on the card: so many names, then «и ещё N» — the whole branch is in «Структура». */
const TEAM_NAMES = 8;

/** The card read as facts — the same rows the editor turns into fields (a double click edits). */
export function CardFacts({ person, phone, people, onEdit }: { person: Person; phone: string | null; people: Person[]; onEdit?: () => void }) {
  // the structure (D-221): the department, whom the person answers to (from it), the branch they head
  const departments = useDepartments().data ?? NO_DEPARTMENTS;
  const department = departmentOf(person, departments);
  const led = headedBy(person.id, departments);
  const boss = bossOf(person, people, departments);
  const branch = led ? branchOf(person.id, people, departments) : null;
  const team = branch ? people.filter((p) => p.is_active && branch.has(p.id)).sort((a, b) => a.full_name.localeCompare(b.full_name, "ru")) : [];
  const muted = (text: string) => <span className="text-muted">{text}</span>;
  return (
    <div
      className={`desk-list person-facts-list ${onEdit ? "cursor-text" : ""}`}
      onDoubleClick={onEdit}
      title={onEdit ? "Двойной щелчок — изменить" : undefined}
      data-testid="desk-person-facts"
    >
      {person.role !== "tv" ? (
        <>
          <FormRow label="Должность" align="text">
            {person.position || muted("—")}
          </FormRow>
          <FormRow label="Телефон" align="text">
            {phone ? (
              <span className="-my-1 flex items-center gap-1">
                <a href={phoneHref(phone)} className="nums hover:underline" data-testid="desk-person-phone">
                  {phone}
                </a>
                <CopyButton text={() => phone} label="Скопировать телефон" done="Скопировал телефон" />
              </span>
            ) : (
              muted("—")
            )}
          </FormRow>
          <FormRow label="Как называет директор" align="text">
            {person.aliases.length ? person.aliases.join(", ") : muted("—")}
          </FormRow>
        </>
      ) : null}
      <FormRow label="Роль" align="text">
        {ROLE_LABEL[person.role]}
      </FormRow>
      {/* the director, the secretary and the wall stand outside the departments (D-236) */}
      {hasDepartment(person.role) ? (
        <>
          <FormRow label="Отдел" align="text">
            <span data-testid="desk-person-department">
              {led ? `Ведёт отдел «${departmentPath(led, departments)}»` : department ? departmentPath(department, departments) : muted("без отдела")}
            </span>
          </FormRow>
          <FormRow label="Подчиняется" align="text">
            <span data-testid="desk-person-boss">{boss ? boss.full_name : muted("директору")}</span>
          </FormRow>
        </>
      ) : null}
      {team.length > 0 ? (
        <FormRow label="Подчинённые" align="text">
          <span data-testid="desk-person-team">
            {team.slice(0, TEAM_NAMES).map((p, index) => (
              <span key={p.id}>
                {index > 0 ? ", " : null}
                <Link href={`/desk/team/${p.id}`} className="hover:underline">
                  {p.full_name}
                </Link>
              </span>
            ))}
            {team.length > TEAM_NAMES ? (
              <>
                {" "}
                <Link href="/desk/team?view=structure" className="text-muted hover:text-text hover:underline">
                  и ещё {team.length - TEAM_NAMES}
                </Link>
              </>
            ) : null}
          </span>
        </FormRow>
      ) : null}
      {person.role !== "tv" ? (
        <FormRow label="Доступность" align="text">
          {person.is_active ? <StateWord tone={AVAILABILITY_TONE[person.availability]}>{AVAILABILITY_LABEL[person.availability]}</StateWord> : muted("не в команде — вход закрыт")}
        </FormRow>
      ) : null}
    </div>
  );
}

/** Does their phone hear the work (D-114): the truth in one line and «Прислать проверку» — a real push, pressed by a person only. */
export function PushBlock({ userId }: { userId: string }) {
  const health = usePushHealth();
  const test = usePushTest(userId);
  const verdict = health.data?.get(userId);
  // the red pencil for a push that failed; a phone without pushes is said in plain print
  const tone: Tone = !verdict || verdict.state === "idle" ? "muted" : verdict.state === "broken" ? "danger" : "ok";
  const deaf = verdict && (verdict.state === "off" || verdict.state === "broken");
  return (
    <CardSection id="person-push" title="Уведомления" testId="desk-person-push">
      <div className="person-push" data-tone={tone}>
        <span className="person-push-icon" aria-hidden>
          {deaf ? <BellOff size={16} /> : <Bell size={16} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium leading-5">
            <StateWord tone={tone}>{verdict?.text ?? "…"}</StateWord>
          </span>
          <span className="block text-[12px] leading-4 text-muted">Пуши о задачах на телефон человека</span>
        </span>
        <Button size="sm" variant="secondary" disabled={test.busy} onClick={() => void test.run()} data-testid="desk-push-test">
          {test.busy ? "Проверяю…" : "Прислать проверку"}
        </Button>
      </div>
      {verdict && verdict.state !== "ok" ? (
        <p className="person-push-note">
          Пока пуши не доходят, человек узнаёт о задачах, только открыв Pulse. Попросите открыть Pulse на телефоне и нажать «Включить уведомления»; на iPhone — сначала «На экран „Домой“».
        </p>
      ) : null}
      {test.verdict ? (
        <p
          className="person-push-note"
          style={{ color: test.verdict.tone === "ok" ? "var(--ok)" : test.verdict.tone === "warn" ? "var(--danger)" : "var(--text-muted)" }}
        >
          {test.verdict.text}
        </p>
      ) : null}
    </CardSection>
  );
}

function PersonBone() {
  return (
    <DeskPage>
      <Bone h={16} w={90} />
      <div className="person-hero" aria-hidden>
        <div className="person-hero-top">
          <Bone round w={88} h={88} />
          <SkeletonGroup>
            <Bone h={28} w={260} />
            <Bone h={14} w={180} className="mt-2" />
            <Bone h={24} w={220} className="mt-3" />
          </SkeletonGroup>
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-6 min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
        <SkeletonGroup grow>
          <Bone h={240} />
          <Bone h={200} className="mt-6" />
        </SkeletonGroup>
        <SkeletonGroup>
          <Bone h={220} />
          <Bone h={96} className="mt-6" />
        </SkeletonGroup>
      </div>
    </DeskPage>
  );
}

/**
 * The person's card on the desk (D-153, tasks/022 B.2; wave 3, D-158): «Команда ›» over the name,
 * the role beside it, the moves in the head (Дать задачу — T, Изменить — E, «⋯»). Under them the
 * total — the photo and, for the director, how loaded and today's report. On the left the card's
 * facts, which «Изменить» turns into fields in place (`?edit=1` opens it at once; Ctrl+S saves,
 * Esc cancels), the tasks and the last messages. On the right the login: the code with a large QR, the email, the password,
 * «Выйти со всех устройств» (`?login=1` — opened from the team's menu, the code's button under
 * the caret), and the pushes; another director's card has the code alone. The secretary gets what
 * her phone editor gives her (D-104).
 * «⋯» holds the move that ends something — «Удалить…» (Delete), one word for everybody: the dialog
 * says whether the card is erased or the person leaves the team with their history (D-160); for a
 * person who left the head says «Вернуть в команду», «⋯» — «Удалить насовсем…». A person who left
 * has no login to manage: the login block and «Следующий без входа» are for the team.
 */
export function PersonDesk({ id }: { id: string }) {
  const { role, pointsEnabled } = useDeskScope();
  const director = role === "director";
  const me = useMe();
  const person = usePerson(id);
  const people = usePeople();
  const update = useUpdatePerson();
  const savePhoto = useSavePhoto();
  const savePhone = useSavePhone();
  const phones = usePhones();
  const phone = phones.data?.[id] ?? null;
  const setWorking = useSetWorking();
  // a head who heads nothing comes back an employee: the toast of «Вернуть» says so (R13)
  const departments = useDepartments().data;
  // a head (D-229): the cards of his own branch, in his own way; the role is read from `me`
  const isHead = me.data?.role === "manager";
  const mine = useMyBranch(isHead ? me.data?.userId : undefined, isHead);
  const moves = usePersonMoves("page", isHead ? mine.branch : undefined);
  const now = useMinute();
  const router = useRouter();
  const pathname = usePathname();
  const params = useDeskParams();
  const editing = params.get("edit") === "1";
  const focusLogin = params.get("login") === "1";
  // a person just created here: their code (or first password) comes with them, once
  const [handed] = useState(() => peekHandover(id));
  useEffect(() => dropHandover(id), [id]);
  const [removing, setRemoving] = useState<RemoveMode | null>(null);

  // the card turns into its editor and back in place, no trip to the server (D-184)
  const setEditing = (on: boolean) => writeDeskAddress(on ? `${pathname}?edit=1` : pathname, { type: "desk-switch" });
  // the facts stand under the work for the director (D-194): «Изменить» brings their editor into view
  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => document.getElementById("person-card")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  // the roster carries the same row: one of the two answering is enough to know the person
  const p = person.data ?? people.data?.find((row) => row.id === id);
  const editor: Who | null = me.data ? { id: me.data.userId, role: me.data.role } : null;
  const mayEdit = Boolean(p && editor && (isHead ? canHeadEdit(editor, p, mine.branch) : canEditPerson(editor, p)));
  // only «Передать задачи…» of a person who left waits on it: «Удалить…» is never late (D-160)
  const standing = useStanding(id, Boolean(p && !p.is_active && editor && canChangeAccess(editor, p)));
  const works = Boolean(p?.is_active && p.role !== "tv");
  const removable = Boolean(p && editor && canChangeAccess(editor, p));
  const givable = Boolean(director && p && works && p.role !== "director" && p.id !== editor?.id);
  const give = () => p && useComposeStore.getState().request("", { id: p.id, name: p.full_name, address: addressOf(p) });

  useScreenKeys(
    (event) => {
      if (event.code === "KeyE" && mayEdit && !editing) {
        setEditing(true);
        return true;
      }
      if (event.code === "KeyT" && givable) {
        give();
        return true;
      }
      if (event.code === "Delete" && removable && !editing && p) {
        setRemoving(p.is_active ? "remove" : "erase");
        return true;
      }
      return false;
    },
    Boolean(p),
  );
  useShortcuts("Карточка сотрудника", [
    ...(mayEdit ? [{ keys: ["E"], label: "Изменить карточку" }] : []),
    ...(givable ? [{ keys: ["T"], label: "Дать задачу" }] : []),
    ...(mayEdit ? [{ keys: ["Ctrl S"], label: "Сохранить изменения" }, { keys: ["Esc"], label: "Отменить (спросит, если что-то вписано)" }] : []),
    ...(removable ? [{ keys: ["Del"], label: "Удалить" }] : []),
  ]);

  // «нет такого человека» is said only when the roster says so, never because a request failed
  if (me.isLoadingError || (!p && people.isLoadingError)) {
    return (
      <DeskPage>
        <PageTitle title="Карточка" />
        <EmptyState
          title="Не смог загрузить карточку"
          hint="Проверьте связь и попробуйте ещё раз"
          action={
            <Button
              size="sm"
              variant="secondary"
              loading={people.isFetching || person.isFetching || me.isFetching}
              onClick={() => {
                void me.refetch();
                void people.refetch();
                void person.refetch();
              }}
              data-testid="desk-load-retry"
            >
              Повторить
            </Button>
          }
        />
      </DeskPage>
    );
  }
  // the roster's row is enough to draw the card at once — from «Команда» the person is always in
  // it, so the page lands with its circle in the first frame (D-184) instead of a bone, then a card
  if (!me.data || (!p && (person.isLoading || people.isLoading)) || (isHead && mine.isLoading)) return <PersonBone />;
  // a head's «Команда» is his branch (D-229): a card outside it is not his to open here
  if (isHead && p && p.id !== me.data.userId && !mine.branch.has(p.id)) {
    return (
      <DeskPage>
        <PageTitle title="Карточка" />
        <EmptyState
          title="Этот человек не в вашей команде"
          hint="Здесь — карточки людей вашего отдела и его групп"
          action={
            <Link href="/desk/team">
              <Button size="sm" variant="secondary">
                Открыть «Команду»
              </Button>
            </Link>
          }
        />
      </DeskPage>
    );
  }
  if (!p || !editor) {
    return (
      <DeskPage>
        <PageTitle title="Сотрудник не найден" />
        <EmptyState
          title="Такого человека нет в команде"
          hint="Возможно, ссылка устарела"
          action={
            <Link href="/desk/team">
              <Button size="sm" variant="secondary">
                Открыть «Команду»
              </Button>
            </Link>
          }
        />
      </DeskPage>
    );
  }

  const access = canChangeAccess(editor, p);
  const roster = people.data ?? [];
  const manageLogin = canResetLogin(editor, p);
  // the code is the card's for the director and the secretary (another director's too, by its own
  // rule); one's own other device is the profile's, so a head's own card has none
  const issueCode = canManageTeam(editor.role) && canIssueCode(editor, p);
  const revive = () =>
    setWorking.mutate(
      { id: p.id, working: true },
      {
        onSuccess: () => toast(reviveWords(p, departments)),
        onError: (error) => toast(error.message),
      },
    );
  // the page's own ways of the moves every desk card has (D-194): it edits here, its dialogs are here
  const handlers: MoveHandlers = {
    give,
    edit: () => setEditing(true),
    revive,
    login: () => writeDeskAddress(`${pathname}?login=1`),
    pass: () => setRemoving("pass"),
    remove: () => setRemoving(p.is_active ? "remove" : "erase"),
  };

  const crew = isCrew(p);
  // the page's sections as tabs that lead: only where the page is long — the director's look at a person at work
  // one order with the card under a tile of «Команда» (D-194): the numbers, the work, the facts
  const tabs: PageSectionLink[] =
    director && works && crew
      ? [
          { id: "person-stats", label: "Показатели" },
          { id: "person-tasks", label: "Задачи" },
          { id: "person-messages", label: "Сообщения" },
          { id: "person-card", label: "Данные" },
        ]
      : [];
  // the director's look at a person at work: the facts after the work, as the tabs say
  const factsLast = director && crew;
  const bar = (
    <PersonMovesBar
      person={p}
      moves={moves}
      handlers={handlers}
      held={standing.data?.open.movable ?? 0}
      testId="desk-person"
      keys
      // the fill is the screen's one: while a form or a code is open, theirs
      quietGive={editing || focusLogin}
      // not from the editor: a card about to go has no draft worth a question
      hide={editing ? ["edit", "remove"] : []}
    />
  );

  const facts = (
    <ViewTransition update={SWITCH_SWAP} default="none">
      <CardSection
        id="person-card"
        title="Карточка"
        testId="desk-person-card"
        end={editing ? <span className="person-editing-tag">правка</span> : null}
      >
        {!mayEdit ? (
          <>
            <CardFacts person={p} phone={phone} people={roster} />
            {isHead ? (
              // a head's own card is the director's and the secretary's to change (A-13, R12); who left is history (D-229)
              p.id === editor.id ? <p className="person-note">Свою карточку меняют директор и секретарь</p> : null
            ) : (
              <p className="person-note">Карточку директора меняет только директор</p>
            )}
          </>
        ) : editing && phones.isPending ? null : editing ? (
          <PersonEditor
            key={p.id}
            mode="edit"
            draftKey={p.id}
            personId={p.id}
            photoUrl={p.avatar_url}
            initial={deskDraftOf(p, phone)}
            roles={assignableRoles(editor.role, p.role)}
            lockedRole={
              access
                ? undefined
                : editor.id === p.id
                  ? "Свою роль и доступ здесь не меняют — иначе можно закрыть себе вход в настройки"
                  : "Роль директора меняет только директор"
            }
            roster={roster.filter((m) => m.id !== id && m.is_active && m.role !== "tv")}
            pending={update.isPending || savePhoto.isPending || savePhone.isPending}
            head={isHead ? { tree: mine.reach.departments } : undefined}
            onSubmit={async (draft, photo, { leaving }) => {
              // the photo first: it is what fails, and then nothing else has been written
              await savePhoto.mutateAsync({ id, companyId: me.data.companyId, photo });
              await update.mutateAsync({ id, patch: isHead ? headPatchOf(draft) : deskPatchOf(draft, access) });
              const typed = cleanPhone(draft.phone);
              if (typed !== phone) await savePhone.mutateAsync({ id, companyId: me.data.companyId, phone: typed });
              if (!leaving) setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <CardFacts person={p} phone={phone} people={roster} onEdit={() => setEditing(true)} />
        )}
      </CardSection>
    </ViewTransition>
  );

  return (
    <DeskPage>
      <nav aria-label="Путь" className="person-crumbs">
        {/* in full, ahead (D-184): back lands on the card in one go, not on the screen's bone, so the
            circle and the name fly home */}
        <Link href={`/desk/team?p=${p.id}`} prefetch data-testid="desk-person-back">
          Команда
        </Link>
        <span aria-hidden>›</span>
        <span className="truncate text-text">{p.full_name}</span>
      </nav>
      <PersonHero person={p} director={director} phone={phone} pushKnown={mayEdit} moves={bar}>
        {director ? <DirectorFacts person={p} companyId={me.data.companyId} pointsOn={pointsEnabled} now={now} /> : null}
      </PersonHero>
      {tabs.length > 0 ? <SectionTabs sections={tabs} label="Оглавление карточки" /> : null}
      {/* two columns while the screen's own width allows — the panel takes 440 px of the window */}
      <div className="@container">
        <div className="person-columns grid items-start gap-x-8 gap-y-7 @min-[920px]:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]" data-testid="desk-person">
          <div className="flex min-w-0 flex-col gap-7">
            {factsLast ? null : facts}
            {/* a person who left still has their last 30 days */}
            {director && crew ? (
              <div id="person-stats" className="person-anchor">
                <PersonStats person={p} now={now} />
              </div>
            ) : null}
            {director ? <DirectorLists person={p} meId={me.data.userId} now={now} /> : null}
            {factsLast ? facts : null}
          </div>

          <div className="person-side flex min-w-0 flex-col gap-7">
            {/* a login just created is handed over even where it cannot be managed later; who left has none */}
            {p.is_active && (issueCode || manageLogin || handed) ? (
              <LoginBlock person={p} handed={handed} code={issueCode} manage={manageLogin} focus={focusLogin} />
            ) : null}
            {p.is_active && manageLogin ? <NextWithoutLogin personId={p.id} /> : null}
            {/* «Прислать проверку» is the director's and the secretary's (D-229) */}
            {mayEdit && works && !isHead ? <PushBlock userId={p.id} /> : null}
          </div>
        </div>
      </div>
      {moves.node}
      {removing ? (
        <RemoveDialog
          person={p}
          roster={roster}
          director={director}
          mode={removing}
          onClose={() => setRemoving(null)}
          // out of the team or erased: back to the team, the toast holds «Вернуть»
          onDone={() => router.replace("/desk/team")}
        />
      ) : null}
    </DeskPage>
  );
}
