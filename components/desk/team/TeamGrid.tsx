"use client";

import { ClipboardCheck, ClipboardX, Sparkles, ListChecks, BellOff } from "lucide-react";
import { useState, type CSSProperties, type MouseEvent } from "react";

import { Morph } from "@/components/desk/ui/Morph";
import type { Group } from "@/components/desk/ui/DataGrid";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import type { TeamDayRow } from "@/lib/daily-report/types";
import { formatNum } from "@/lib/desk/format";
import { hashOf, initialsOf } from "@/lib/idle/people";
import type { Load } from "@/lib/people/loads";
import { ROLE_LABEL, type Person } from "@/lib/people/queries";
import type { Health } from "@/lib/push/health";

import { loadWords } from "./shared";

/** What a tile says besides the name, the director's: the load, today's report, the points, the channel. */
export type TileFacts = {
  load?: Load;
  report?: TeamDayRow;
  /** null — no points game, or not this person's (the director, the wall) */
  balance: number | null;
  push?: Health;
  /** A task of theirs not taken past the grace or with pushes that do not reach (lib/tasks/attention.ts). */
  stale?: boolean;
};

/**
 * The state of a person as their circle's ring says it — the product's one map of state colours
 * (D-194, lib/tasks/tone.ts): green only for work somebody has taken; a task given and not
 * taken yet is grey (`waiting`), amber once nobody has taken it for half an hour or the pushes do not
 * reach (`stale`) — never green, whatever the brand.
 */
export type TileState = "gone" | "away" | "late" | "review" | "stale" | "work" | "waiting" | "free" | "quiet";

export function tileState(person: Person, load: Load | undefined, crew: boolean, stale = false): TileState {
  if (!person.is_active) return "gone";
  if (!crew) return "quiet";
  if (person.availability !== "active") return "away";
  if ((load?.overdue ?? 0) > 0) return "late";
  if ((load?.review ?? 0) > 0) return "review";
  if (stale) return "stale";
  const active = load?.active ?? 0;
  if (active - (load?.waiting ?? 0) > 0) return "work";
  if (active > 0) return "waiting";
  return "free";
}

/** The tone of a state's words and chips — the ring's colour (lib/tasks/tone.ts). */
export function stateTone(state: TileState): "danger" | "warn" | "ok" | "muted" {
  if (state === "late") return "danger";
  if (state === "review" || state === "stale") return "warn";
  if (state === "work") return "ok";
  return "muted";
}

const STATE_WORD: Record<TileState, string> = {
  gone: "больше не в команде",
  away: "не на месте",
  late: "есть просрочка",
  review: "работа ждёт проверки",
  stale: "задачу не приняли",
  work: "в работе",
  waiting: "задача ещё не принята",
  free: "дел нет",
  quiet: "",
};

/** A person's circle (D-172): the photo, or the initials on a soft gradient of their own hue. */
export function TileFace({ person, size, state }: { person: Pick<Person, "id" | "full_name" | "avatar_url">; size: number; state?: TileState }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = person.avatar_url && person.avatar_url !== broken ? person.avatar_url : null;
  const hue = hashOf(person.id, 7) % 360;
  return (
    <span className="team-face" data-state={state} style={{ width: size, height: size, "--h": hue } as CSSProperties}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a profile photo from the public bucket
        <img src={url} alt="" decoding="async" onError={() => setBroken(url)} className="team-face-photo" />
      ) : (
        <span className="team-face-initials" style={{ fontSize: Math.round(size * 0.36) }}>
          {initialsOf(person.full_name)}
        </span>
      )}
    </span>
  );
}

/**
 * One person as a tile of the grid (D-172): the circle with its ring in the colour of their state,
 * the name and the position, and — for the director — three small facts under them: the open work,
 * today's report, the points. A click opens the person's card in the window in the middle of the
 * page (D-252), a double click the full card. The circle gives its flight name to the card while
 * the person is open there (`Morph … off`).
 */
function PersonTile({
  person,
  director,
  crew,
  facts,
  chosen,
  open,
  onClick,
  onDouble,
}: {
  person: Person;
  director: boolean;
  crew: boolean;
  facts: TileFacts;
  chosen: boolean;
  open: boolean;
  onClick: () => void;
  onDouble: () => void;
}) {
  const state = tileState(person, facts.load, crew, facts.stale);
  const position = person.position && person.position.toLowerCase() !== ROLE_LABEL[person.role].toLowerCase() ? person.position : ROLE_LABEL[person.role];
  const active = facts.load?.active ?? 0;
  const overdue = facts.load?.overdue ?? 0;
  const deaf = facts.push && (facts.push.state === "off" || facts.push.state === "broken");
  const report = facts.report;
  const word = STATE_WORD[state];
  return (
    <button
      type="button"
      data-row-key={person.id}
      data-testid="desk-team-tile"
      data-state={state}
      data-chosen={chosen ? "" : undefined}
      data-open={open ? "" : undefined}
      aria-pressed={open}
      aria-label={[person.full_name, position, word].filter(Boolean).join(" · ")}
      title={director && crew ? loadWords(facts.load) : undefined}
      // the second click of a double click belongs to the double click: the page opens, the window does not close first
      onClick={(event) => (event.detail < 2 ? onClick() : undefined)}
      onDoubleClick={onDouble}
      className="team-tile"
    >
      <span className="team-tile-face">
        <Morph part="face" id={person.id} off={open}>
          <TileFace person={person} size={60} state={state} />
        </Morph>
        {director && crew && overdue > 0 ? (
          <span className="team-tile-badge" data-tone="danger" aria-hidden>
            {overdue}
          </span>
        ) : null}
      </span>
      <span className="team-tile-name" title={person.full_name}>
        {person.full_name}
      </span>
      <span className="team-tile-role">{person.is_active ? (person.availability !== "active" && person.role !== "tv" ? (person.availability === "vacation" ? "в отпуске" : "на больничном") : position) : "не в команде"}</span>
      {director && crew && person.is_active ? (
        <span className="team-tile-facts">
          {active > 0 ? (
            <span className="team-fact" data-tone={stateTone(state)} title={loadWords(facts.load)}>
              <ListChecks size={14} aria-hidden />
              <span className="nums">{active}</span>
            </span>
          ) : null}
          {report && report.state !== "off" && report.state !== "away" ? (
            <span
              className="team-fact"
              data-tone={report.state === "submitted" ? "ok" : report.state === "missed" ? "danger" : "muted"}
              title={report.state === "submitted" ? "Отчёт за сегодня сдан" : report.state === "missed" ? "Отчёт за сегодня не сдан" : "Отчёт за сегодня ещё не сдан"}
            >
              {report.state === "missed" ? <ClipboardX size={14} aria-hidden /> : <ClipboardCheck size={14} aria-hidden />}
              <span>{report.state === "submitted" ? "сдан" : report.state === "missed" ? "нет" : "ждём"}</span>
            </span>
          ) : null}
          {facts.balance !== null ? (
            <span className="team-fact" data-tone="gold" title="Очки">
              <Sparkles size={14} aria-hidden />
              <span className="nums">{formatNum(facts.balance)}</span>
            </span>
          ) : null}
          {deaf ? (
            <span className="team-fact" data-tone="muted" title={`Уведомления: ${facts.push?.text ?? "не включены"}`}>
              <BellOff size={14} aria-hidden />
            </span>
          ) : null}
        </span>
      ) : !director && deaf ? (
        <span className="team-tile-facts">
          <span className="team-fact" data-tone="muted">
            <BellOff size={14} aria-hidden />
            <span>без уведомлений</span>
          </span>
        </span>
      ) : null}
    </button>
  );
}

/** The grid while the team loads: tiles of the real size, nothing moves when they come. */
export function TilesBone({ count = 10 }: { count?: number }) {
  return (
    <SkeletonGroup grow className="team-grid">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="team-tile team-tile-bone">
          <Bone round w={60} h={60} />
          <Bone h={14} w="70%" className="mt-3" />
          <Bone h={12} w="45%" className="mt-1.5" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** A group of the grid: its title and its tiles. */
function Section({
  group,
  director,
  crew,
  factsOf,
  chosenId,
  openId,
  onOpen,
  onCard,
}: {
  group: Group<Person>;
  director: boolean;
  crew: (person: Person) => boolean;
  factsOf: (person: Person) => TileFacts;
  chosenId: string | null;
  openId: string | null;
  onOpen: (id: string) => void;
  onCard: (id: string) => void;
}) {
  if (group.rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" data-testid={`desk-team-group-${group.key}`}>
      {group.title ? (
        <p className="team-group-title">
          {group.title}
          <span className="nums">{group.rows.length}</span>
        </p>
      ) : null}
      <div className="team-grid" role="list" aria-label={typeof group.title === "string" ? group.title : "Команда"}>
        {group.rows.map((person) => (
          <div key={person.id} role="listitem" className="contents">
            <PersonTile
              person={person}
              director={director}
              crew={crew(person)}
              facts={factsOf(person)}
              chosen={chosenId === person.id}
              open={openId === person.id}
              onClick={() => onOpen(person.id)}
              onDouble={() => onCard(person.id)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * «Команда» as a grid (D-172): the groups of the table — the team, the directors and the wall, who
 * left — each a grid of tiles. A click on a tile opens the person's card in the window in the middle
 * of the page (D-252, the screen's `InPanel`); it flies out of the tile (`data-row-key`) and back.
 * The right button on a tile is the row's menu, as in the table.
 */
export function TeamGrid({
  groups,
  director,
  crew,
  factsOf,
  chosenId,
  openId,
  onOpen,
  onCard,
  onMenu,
}: {
  groups: Group<Person>[];
  director: boolean;
  crew: (person: Person) => boolean;
  factsOf: (person: Person) => TileFacts;
  chosenId: string | null;
  openId: string | null;
  onOpen: (id: string) => void;
  onCard: (id: string) => void;
  onMenu: (id: string, event: MouseEvent) => void;
}) {
  return (
    <div
      className="flex flex-col gap-6"
      data-testid="desk-team-grid"
      onContextMenu={(event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row-key]")?.dataset.rowKey;
        if (id) onMenu(id, event);
      }}
    >
      {groups.map((group) => (
        <Section
          key={group.key}
          group={group}
          director={director}
          crew={crew}
          factsOf={factsOf}
          chosenId={chosenId}
          openId={openId}
          onOpen={onOpen}
          onCard={onCard}
        />
      ))}
    </div>
  );
}
