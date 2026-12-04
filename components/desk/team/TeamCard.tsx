"use client";

import { BellOff, CalendarOff, Phone } from "lucide-react";
import type { ReactNode } from "react";

import { Face } from "@/components/desk/ui/Face";
import { Morph } from "@/components/desk/ui/Morph";
import { SegmentTabs } from "@/components/desk/ui/Toolbar";
import { assignableRoles, canChangeAccess, canEditPerson, canHeadEdit, type Who } from "@/lib/people/access";
import { useSavePhone, useSavePhoto } from "@/lib/people/card-queries";
import { positionBeyondRole } from "@/lib/people/labels";
import type { Load } from "@/lib/people/loads";
import { looseManager } from "@/lib/people/org";
import { useDepartments } from "@/lib/people/org-queries";
import { cleanPhone, phoneHref } from "@/lib/people/phone";
import { AVAILABILITY_LABEL, ROLE_LABEL, useUpdatePerson, type Person } from "@/lib/people/queries";
import type { Health } from "@/lib/push/health";

import { deskDraftOf, deskPatchOf, headPatchOf } from "./draft";
import type { HeadScope } from "./head";
import { CopyButton } from "./fields";
import { CardFacts, PushBlock } from "./PersonDesk";
import { OpenTasks, type OpenList } from "./PersonPeek";
import { PersonEditor } from "./PersonEditor";
import { loadWords } from "./shared";
import { stateTone, tileState } from "./TeamGrid";

/** The card's three faces: the numbers, the data (read or edited), the open work. */
export type CardTab = "stats" | "data" | "tasks";

/**
 * A person opened on «Команда» (D-172), from the grid, the list or the structure alike — the card
 * stands in the window in the middle of the page (D-252), the window is its sheet: who — the
 * circle, the name, the position, the phone — with the person's moves (`PersonMovesBar`, one set on
 * every desk card, D-194), then
 * the tabs in the order of the person's page: «Показатели» — the director's dashboard of this person
 * (`stats`), «Задачи» — what is open on them, «Данные» — the card's facts, a double click or
 * «Изменить» turns them into the editor right here. The secretary sees the data only (D-104).
 */
export function TeamCard({
  person,
  director,
  crew,
  me,
  companyId,
  roster,
  phone,
  phonesReady,
  load,
  stale = false,
  tasks,
  push,
  now,
  tab,
  onTab,
  editing,
  onEditing,
  moves,
  stats,
  head,
}: {
  person: Person;
  director: boolean;
  /** A head over his own team (D-229): the tasks he sees, his people's cards in his own way, no push check. */
  head?: HeadScope;
  /** a person who gets the work: the dashboard and the tasks are theirs */
  crew: boolean;
  me: Who;
  companyId: string | undefined;
  roster: Person[];
  phone: string | null;
  /** the phones came: the editor starts from the real number, not an empty field */
  phonesReady: boolean;
  /** The load as the viewer's alarm reads it (`alarmLoad`, R17). */
  load?: Load;
  /** a task of theirs not taken past the grace (the grid's `TileFacts.stale`) */
  stale?: boolean;
  /** The person's open work, whoever gave it (R17); null — the viewer reads nobody's tasks. */
  tasks: OpenList | null;
  push?: Health;
  now: Date;
  tab: CardTab;
  onTab: (tab: CardTab) => void;
  editing: boolean;
  onEditing: (on: boolean) => void;
  /** the person's moves — the screen's `PersonMovesBar`; the window's own × closes the card */
  moves: ReactNode;
  /** the dashboard, rendered by the screen (components/desk/team/PersonStats.tsx) */
  stats: ReactNode;
}) {
  const update = useUpdatePerson();
  const savePhoto = useSavePhoto();
  const savePhone = useSavePhone();
  // a head: the cards of his own working people, in the fields the SQL lets him (D-229)
  const mayEdit = head ? canHeadEdit(me, person, head.branch) : canEditPerson(me, person);
  const access = head ? false : canChangeAccess(me, person);
  const works = person.is_active && person.role !== "tv";
  const showStats = director && crew && Boolean(stats);
  const showTasks = (director || Boolean(head)) && works && tasks !== null;
  // the page's order: the numbers, the work, the facts (D-194)
  const tabs = [
    ...(showStats ? [{ value: "stats" as const, label: "Показатели" }] : []),
    ...(showTasks && tasks ? [{ value: "tasks" as const, label: "Задачи", count: tasks.tasks.length }] : []),
    { value: "data" as const, label: editing ? "Данные · правка" : "Данные" },
  ];
  const current: CardTab = tabs.some((item) => item.value === tab) ? tab : tabs[0].value;
  const state = tileState(person, load, crew, stale);
  const position = positionBeyondRole(person);
  // a manager who heads nothing and belongs nowhere: the role is said with it (D-221)
  const loose = looseManager(person, useDepartments().data ?? []);
  const away = person.is_active && person.role !== "tv" && person.availability !== "active";
  const deaf = push && (push.state === "off" || push.state === "broken");
  const edit = () => {
    onTab("data");
    onEditing(true);
  };

  return (
    <article className="team-card" data-testid="team-card" data-person={person.id} aria-label={`Карточка: ${person.full_name}`}>
      <header className="team-card-head">
        <Morph part="face" id={person.id}>
          <Face person={person} size={72} state={state} />
        </Morph>
        <div className="min-w-0 flex-1">
          <Morph part="name" id={person.id}>
            <h2 className="team-card-name" title={person.full_name}>
              {person.full_name}
            </h2>
          </Morph>
          <p className="team-card-line">
            {[position, ROLE_LABEL[person.role], loose ? "не ведёт отдел" : null, person.is_active ? null : "не в команде"].filter(Boolean).join(" · ")}
          </p>
          <p className="team-card-chips">
            {away ? (
              <span className="team-chip" data-tone="muted">
                <CalendarOff size={14} aria-hidden />
                {AVAILABILITY_LABEL[person.availability].toLowerCase()}
              </span>
            ) : null}
            {director && crew && person.is_active ? (
              <span className="team-chip" data-tone={stateTone(state)}>
                {loadWords(load)}
              </span>
            ) : null}
            {phone ? (
              <span className="team-chip" data-tone="muted">
                <Phone size={14} aria-hidden />
                <a href={phoneHref(phone)} className="nums hover:underline" data-testid="team-card-phone">
                  {phone}
                </a>
                <CopyButton text={() => phone} label="Скопировать телефон" done="Скопировал телефон" />
              </span>
            ) : null}
            {deaf ? (
              <span className="team-chip" data-tone="danger" title="Пока пуши не доходят, человек узнаёт о задачах, только открыв Pulse">
                <BellOff size={14} aria-hidden />
                {push?.state === "broken" ? "пуш не прошёл" : "уведомления не включены"}
              </span>
            ) : null}
          </p>
        </div>
        <div className="team-card-moves">{moves}</div>
      </header>

      {tabs.length > 1 ? (
        <div className="team-card-tabs">
          <SegmentTabs value={current} onChange={(next) => onTab(next)} items={tabs} aria-label="Карточка" />
        </div>
      ) : null}

      <div key={current} className="team-card-body @container" data-testid={`team-card-${current}`}>
        {current === "stats" ? stats : null}
        {current === "tasks" && tasks ? <OpenTasks list={tasks} now={now} /> : null}
        {current === "data" ? (
          <div className="grid items-start gap-x-10 gap-y-6 @min-[900px]:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
            <div className="min-w-0">
              {!mayEdit ? (
                <>
                  <CardFacts person={person} phone={phone} people={roster} />
                  {head ? (
                    // a head's own card is the director's and the secretary's to change (A-13, R12); who left is history (D-229)
                    person.id === me.id ? <p className="pt-2 text-[12px] leading-4 text-muted">Свою карточку меняют директор и секретарь</p> : null
                  ) : (
                    <p className="pt-2 text-[12px] leading-4 text-muted">Карточку директора меняет только директор</p>
                  )}
                </>
              ) : editing && !phonesReady ? null : editing ? (
                <PersonEditor
                  key={person.id}
                  mode="edit"
                  draftKey={person.id}
                  personId={person.id}
                  photoUrl={person.avatar_url}
                  initial={deskDraftOf(person, phone)}
                  roles={assignableRoles(me.role, person.role)}
                  lockedRole={
                    access
                      ? undefined
                      : me.id === person.id
                        ? "Свою роль и доступ здесь не меняют — иначе можно закрыть себе вход в настройки"
                        : "Роль директора меняет только директор"
                  }
                  roster={roster.filter((m) => m.id !== person.id && m.is_active && m.role !== "tv")}
                  pending={update.isPending || savePhoto.isPending || savePhone.isPending}
                  head={head ? { tree: head.tree } : undefined}
                  onSubmit={async (draft, photo, { leaving }) => {
                    if (!companyId) throw new Error("Нет компании — обновите страницу");
                    // the photo first: it is what fails, and then nothing else has been written
                    await savePhoto.mutateAsync({ id: person.id, companyId, photo });
                    await update.mutateAsync({ id: person.id, patch: head ? headPatchOf(draft) : deskPatchOf(draft, access) });
                    const typed = cleanPhone(draft.phone);
                    if (typed !== phone) await savePhone.mutateAsync({ id: person.id, companyId, phone: typed });
                    if (!leaving) onEditing(false);
                  }}
                  onCancel={() => onEditing(false)}
                />
              ) : (
                <CardFacts person={person} phone={phone} people={roster} onEdit={edit} />
              )}
            </div>
            {/* «Прислать проверку» is the director's and the secretary's: a head has no push button here (D-229) */}
            {mayEdit && works && !editing && !head ? (
              <div className="min-w-0">
                <PushBlock userId={person.id} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
