"use client";

import { useMemo, type CSSProperties } from "react";

import type { TvSummary } from "@/lib/tv/queries";
import { largeNamesFit, teamFigures, teamGrid, teamPages, teamPosition, type TeamFigure, type TeamSize } from "@/lib/tv/team";

import { TvSceneHead } from "./TvSceneHead";
import { TvSwap } from "./TvSwap";

/**
 * The «Команда» scene (D-76 §8, look D-185): everyone in the company alphabetically. Rows come from
 * `tv_summary().load` with the guest mask already applied in the DB (D-33): a guest gets no surnames. `load` carries
 * no photos, so the scene has no faces: a face on the wall is a real photo or nothing (D-185).
 *
 * The grid follows the size of the team (`teamGrid`, D-194). A small company gets cards — a plane per person: the
 * first name large, the surname and the position under it, and at the card's foot the figures with their words
 * («2 задачи в работе», «3 готово за неделю»). A card always shows all of that whole: its type goes down with the
 * room it has, and a team too big for one page of such cards (seven to twelve) goes onto pages of four or six
 * rather than onto smaller cards. Three people fill the wall as a finished picture, not three names in the dark.
 * A big company keeps the list: sixteen names a page, the number of tasks right after the first name.
 * Pages turn every 20 s by the wall's clock (no timer of its own); a page leaves in one fade, the next comes in
 * card by card (`TvSwap`).
 *
 * What a card cannot hold is left out whole, by rule, never cut: the figures and the first name always stand; the
 * surname and then the position are the ones to go — the block they stand in wraps what does not fit into a column
 * that is not drawn (`Identity`).
 *
 * Someone with nothing in work is the name and the surname: no zero, no grey dot, no «задач нет» (D-45). Overdue by
 * name never goes on the wall, neither as a number nor as a colour. The numbers are white: the accent on the wall
 * means «now» and nothing else. The order is alphabetical, not by load: the wall does not show off who has nothing
 * to do.
 */

const PAGE_MS = 20_000;

type Person = { key: string; first: string; last: string | null; position: string | null; active: number; figures: TeamFigure[] };

type CardSize = Exclude<TeamSize, "compact">;

export function TvTeam({ summary, now }: { summary: TvSummary; guest: boolean; now: Date }) {
  // the scene re-renders every second with the clock: the sort runs when the data changes
  const people = useMemo(
    () =>
      [...summary.load]
        .sort((a, b) => a.name.localeCompare(b.name, "ru"))
        .map((row, index): Person => {
          const [first = "", ...rest] = row.name.trim().split(/\s+/);
          return {
            key: `${row.name}\u0001${index}`,
            first,
            last: rest.join(" ") || null,
            position: teamPosition(row),
            active: row.active,
            figures: teamFigures(row),
          };
        }),
    [summary.load],
  );
  const grid = teamGrid(people.length);
  const sizes = teamPages(people.length, grid);
  const pages = Math.max(1, sizes.length);
  const page = Math.floor(now.getTime() / PAGE_MS) % pages;
  const from = sizes.slice(0, page).reduce((sum, size) => sum + size, 0);
  const shown = people.slice(from, from + (sizes[page] ?? 0));
  const cards = grid.size !== "compact";
  // the cards carry their words: the head only counts the pages; the list says what its numbers are
  const turn = pages > 1 ? `${page + 1} из ${pages}` : null;
  const sub = people.length === 0 ? null : cards ? turn : turn ? `у кого сколько задач в работе · ${turn}` : "у кого сколько задач в работе";

  return (
    <div className="tv-box" data-testid="tv-team" data-size={grid.size}>
      <TvSceneHead title="Команда" sub={sub} />
      {people.length === 0 ? (
        <p className="tv-body tv-in text-muted">Команда ещё не заведена</p>
      ) : (
        <TvSwap id={page} className="flex min-h-0 flex-1 flex-col" data-page={page}>
          {grid.size === "compact" ? <List people={shown} cols={grid.cols} rows={pages > 1 ? grid.rows : Math.max(1, Math.ceil(people.length / grid.cols))} /> : <Cards people={shown} cols={grid.cols} rows={grid.rows} size={grid.size} />}
        </TvSwap>
      )}
    </div>
  );
}

/** The part of a scene that comes in at step `i` (tv-type.css). */
const step = (i: number) => ({ "--tv-i": i }) as CSSProperties;

/**
 * The type and the padding of a card by the room it has. `large` — one row across the wall; `wide` — two by two;
 * `medium` — three by two. With these every card holds a first name on one line, a surname, a position of two
 * lines and two figure lines.
 */
const CARD: Record<CardSize, { pad: string; name: string; last: string; position: string; value: string; label: string; gap: string }> = {
  large: { pad: "px-[3.6vh] py-[3.2vh]", name: "tv-title", last: "tv-body mt-[0.8vh]", position: "tv-small mt-[1.6vh]", value: "tv-title", label: "tv-small", gap: "gap-[1.2vh]" },
  wide: { pad: "px-[3.2vh] py-[2.2vh]", name: "tv-lead", last: "tv-small mt-[0.3vh]", position: "tv-fine mt-[0.6vh]", value: "tv-small font-semibold", label: "tv-fine", gap: "gap-[0.3vh]" },
  medium: { pad: "px-[2.8vh] py-[2.2vh]", name: "tv-body font-semibold", last: "tv-fine mt-[0.3vh]", position: "tv-fine mt-[0.6vh]", value: "tv-small font-semibold", label: "tv-fine", gap: "gap-[0.3vh]" },
};

/** The line of a card's name and figures: the scale's own leading is set for lines standing alone on the wall. */
const TIGHT = 1.1;

/** A page of cards: rows share the height evenly, the cards fill them. */
function Cards({ people, cols, rows, size }: { people: Person[]; cols: number; rows: number; size: CardSize }) {
  // three large cards in a row step down together when one of the names is long: one size for the row
  const name = size === "large" && !largeNamesFit(people.map((person) => person.first), cols) ? "tv-lead" : CARD[size].name;
  return (
    <div
      className="grid min-h-0 flex-1 gap-x-[var(--tv-gap)] gap-y-[2.4vh]"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
    >
      {people.map((person, index) => (
        // three large cards in a row are too narrow for «12 задач в работе» on one line: the words go under the number
        <Card key={person.key} person={person} size={size} name={name} index={index} stacked={size === "large" && cols === 3} />
      ))}
    </div>
  );
}

/** One person of a small team: a plane, the person on top, the figures with their words at the foot. */
function Card({ person, size, name, index, stacked }: { person: Person; size: CardSize; name: string; index: number; stacked: boolean }) {
  const type = CARD[size];
  return (
    <div
      className={`tv-plane tv-in grid min-h-0 min-w-0 gap-y-[1.2vh] ${type.pad}`}
      style={{ ...step(index), gridTemplateRows: "minmax(0, 1fr) auto" }}
      data-testid="tv-team-card"
    >
      <Identity person={person} type={type} name={name} />
      {person.figures.length > 0 ? (
        <div className={`flex min-w-0 flex-col ${type.gap}`}>
          {person.figures.map((figure) => (
            <p key={figure.key} className={`flex min-w-0 whitespace-nowrap ${stacked ? "flex-col" : "items-baseline gap-[1.2vh]"}`} data-figure={figure.key}>
              <span className={`${type.value} tv-num shrink-0`} style={{ color: "var(--tv-text)", lineHeight: TIGHT }}>
                {figure.value}
              </span>
              <span className={`${type.label} min-w-0 text-muted`} style={{ lineHeight: TIGHT }}>
                {figure.label}
              </span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Who the card is: the first name, the surname, the position — a column that wraps. Whatever does not fit under
 * the name goes whole into a second column, and the block draws only the first: a line is there or it is not,
 * it is never cut. The surname is white beside a grey position, so the two small lines never read as one.
 */
function Identity({ person, type, name }: { person: Person; type: (typeof CARD)[CardSize]; name: string }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col flex-wrap content-start gap-x-[20vh] overflow-hidden">
      <p className={`${name} w-full [overflow-wrap:anywhere]`} style={{ color: "var(--tv-text)", lineHeight: TIGHT }} data-part="name">
        {person.first}
      </p>
      {person.last ? (
        <p className={`${type.last} w-full [overflow-wrap:anywhere]`} style={{ color: "color-mix(in srgb, var(--tv-text) 82%, transparent)", lineHeight: 1.2 }} data-part="last">
          {person.last}
        </p>
      ) : null}
      {person.position ? (
        <p className={`${type.position} tv-two-lines w-full text-muted`} style={{ lineHeight: 1.2 }} data-part="position">
          {person.position}
        </p>
      ) : null}
    </div>
  );
}

/** A page of the big company's list: rows of names, each row coming in a step after the one above. */
function List({ people, cols, rows }: { people: Person[]; cols: number; rows: number }) {
  const lines = Array.from({ length: rows }, (_, row) => people.slice(row * cols, (row + 1) * cols));
  return (
    <div className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
      {lines.map((line, row) => (
        // the names stand in the middle of their rows
        <div key={row} className="tv-in grid min-h-0 items-center gap-x-[6vh]" style={{ ...step(row), gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {line.map((person) => (
            <ListName key={person.key} person={person} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** One name of the big company's list: the number right after the first name, the surname under it. */
function ListName({ person }: { person: Person }) {
  return (
    <div className="min-w-0">
      {/* the count stands right after the name, so it never reads as the next column's; a name too long
          for its column wraps inside it (the count drops under it), never into the neighbour */}
      <p className="flex flex-wrap items-baseline gap-x-[2vh]">
        <span className="tv-body min-w-0 break-words font-semibold" style={{ color: "var(--tv-text)" }}>
          {person.first}
        </span>
        {/* nobody's zero is drawn; an unseen digit keeps every name on one baseline */}
        <span
          className={`tv-lead tv-num ${person.active > 0 ? "" : "invisible"}`}
          style={{ color: "var(--tv-text)", fontWeight: 400 }}
          aria-hidden={person.active > 0 ? undefined : true}
        >
          {person.active > 0 ? person.active : 0}
        </span>
      </p>
      {person.last ? <p className="tv-small tv-two-lines text-muted">{person.last}</p> : null}
    </div>
  );
}
