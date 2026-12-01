"use client";

import { Fragment, type ReactNode } from "react";

import { laneFacts, type CrewLane } from "@/lib/desk/crew-lanes";
import type { OrgPerson } from "@/lib/people/org";

/**
 * «Люди» of «Сегодня» by department (D-239): a lane per department in the order of «Структура» —
 * on the left its name, its head (or «Без руководителя») and a short line, on the right the very
 * circles of the flat block, the head first; a group inside a department is a lane of its own on the
 * department's guide line, its name the way from under the department («Опт › Филиал Алматы»);
 * «Без отдела» last. A department with nobody says so in a quiet line instead of an empty grid.
 * The chosen person's card opens under the lane that holds them, the block's whole width
 * (app/desk/today-people.css; a narrow block puts the head line over the circles).
 */
export function PeopleLanes<P extends OrgPerson, R extends { id: string }>({
  lanes,
  tiles,
  chosenId,
  card,
  meId = null,
}: {
  lanes: readonly CrewLane<P, R>[];
  /** the block's own grid of circles for a lane's people */
  tiles: (rows: readonly R[]) => ReactNode;
  chosenId: string | null;
  /** the chosen person's card, already in its frame; null — none open */
  card: ReactNode;
  /** who looks: a head's own department says «вы» in its head's place (D-245) */
  meId?: string | null;
}) {
  // a department at the top with its groups: one section, a rule between sections
  const sections: CrewLane<P, R>[][] = [];
  for (const lane of lanes) {
    const last = sections.at(-1);
    if (last && last[0].top === lane.top) last.push(lane);
    else sections.push([lane]);
  }
  const holder = chosenId ? (lanes.find((lane) => lane.rows.some((row) => row.id === chosenId))?.key ?? null) : null;

  return (
    <div className="day-crew" data-testid="today-departments">
      {sections.map((section) => {
        const top = section[0];
        return (
          <section key={top.top} className="day-crew-dept" aria-label={top.department ? `Отдел ${top.title}` : top.title} data-testid="today-dept" data-department={top.key}>
            {section.map((lane) => (
              <Fragment key={lane.key}>
                <Lane lane={lane} tiles={tiles} meId={meId} />
                {card && holder === lane.key ? card : null}
              </Fragment>
            ))}
          </section>
        );
      })}
      {/* the chosen one is in no lane (not of the team): the card under them all, as in the flat block */}
      {card && holder === null ? card : null}
    </div>
  );
}

function Lane<P extends OrgPerson, R extends { id: string }>({ lane, tiles, meId }: { lane: CrewLane<P, R>; tiles: (rows: readonly R[]) => ReactNode; meId: string | null }) {
  const facts = laneFacts(lane);
  // each piece whole: the line breaks between them, never inside «2 просрочки»
  const parts = [
    facts.people ? { key: "people", text: facts.people, late: false } : null,
    facts.total ? { key: "total", text: facts.total, late: false } : null,
    facts.late ? { key: "late", text: facts.late, late: true } : null,
  ].filter((part) => part !== null);
  return (
    <div className="day-crew-lane" data-inner={lane.depth > 0 ? "" : undefined} data-loose={lane.department ? undefined : ""} data-testid="today-lane" data-lane={lane.key}>
      <div className="day-crew-head">
        {/* a group deeper down: the way to it on a line of its own that gives way, its own name whole */}
        {lane.trail ? (
          <p className="day-crew-trail" title={lane.path}>
            {lane.trail} ›
          </p>
        ) : null}
        <h3 className="day-crew-name" title={lane.path}>
          {lane.name}
        </h3>
        {lane.department ? (
          lane.head ? (
            <p className="day-crew-who" title={`${lane.head.full_name} · руководитель`} data-testid="today-lane-head">
              {lane.head.id === meId ? "Руководитель — вы" : lane.head.full_name}
            </p>
          ) : (
            <p className="day-crew-who" data-vacant="" data-testid="today-lane-vacant">
              Без руководителя
            </p>
          )
        ) : (
          <p className="day-crew-who">подчиняются директору</p>
        )}
        {parts.length > 0 ? (
          <p className="day-crew-facts nums" data-testid="today-lane-facts">
            {parts.map((part, index) => (
              <Fragment key={part.key}>
                {index > 0 ? " · " : null}
                <span className={part.late ? "day-crew-fact text-danger" : "day-crew-fact"}>{part.text}</span>
              </Fragment>
            ))}
          </p>
        ) : null}
      </div>
      {lane.rows.length > 0 ? (
        tiles(lane.rows)
      ) : (
        <p className="day-crew-empty" data-testid="today-lane-empty">
          {facts.empty}
        </p>
      )}
    </div>
  );
}
