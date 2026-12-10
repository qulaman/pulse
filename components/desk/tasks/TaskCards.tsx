"use client";

import { AnimatePresence, motion, useIsPresent, type HTMLMotionProps } from "motion/react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import type { Group } from "@/components/desk/ui/DataGrid";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { Morph } from "@/components/desk/ui/Morph";
import { StageGlyph } from "@/components/desk/ui/StageGlyph";
import { TONE_VAR } from "@/components/desk/ui/tone";
import { Icon } from "@/components/tasks/desk/icons";
import { humanAqtobe } from "@/lib/ai/time";
import { cardColumns, cardWords, dueFigure, placeCards, relayCardWords } from "@/lib/desk/cards";
import { OWN_MARK } from "@/lib/desk/departments";
import { stepSpatial, type Box, type Way } from "@/lib/desk/spatial";
import { deliveryLine, latestLine, stageOf, underTitle, type Move, type RelayStage } from "@/lib/desk/tasks";
import { hasUnread, type BoardTask } from "@/lib/pulse/board";
import type { DeskReason } from "@/lib/tasks/desk";
import { closedAtOf, spanRu } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { DeliveryRow } from "@/lib/tasks/receipts";
import { deadlineLabel, isOverdue, TEXT, type TaskStatus } from "@/lib/tasks/status-text";

import { FaceName } from "./Face";
import { DraftMark, MoreButton, MoveRow } from "./RowMoves";

export type TaskCardsInput = {
  /** the director's own rows of the board */
  rows: ReadonlyMap<string, BoardTask>;
  reasons: ReadonlyMap<string, DeskReason>;
  receipts: Readonly<Record<string, DeliveryRow | undefined>> | undefined;
  now: Date;
  meId: string;
  /** «В архиве» under the working tabs: what the search found in history — quiet cards */
  archivedIds: ReadonlySet<string>;
  /** the panel holds the chosen card's moves while it is open */
  panelOpen: boolean;
  picked: ReadonlySet<string>;
  avatars: ReadonlyMap<string, string | null>;
  goneIds: ReadonlySet<string>;
  drafts: ReadonlySet<string>;
  /** «Выдал» (D-224): who issued the task, in the lanes where a department's stands beside the director's */
  issuer?: ((task: TaskWithPeople) => string) | null;
  /** the cards stand under their reason's head («Просрочено», «Отказы»): a card does not say that word again */
  byReason?: boolean;
  /** no marks: a head's «Отдел» has no bulk moves (D-229) */
  pickable?: boolean;
  /** tasks seen and not run — the director's orders to a head's people (D-229): quiet ink */
  quietIds?: ReadonlySet<string>;
  /**
   * Whose face stands on the card; the holder's unless said. A head's own orders («Мои дела») are all
   * held by him — there the card shows who issued each.
   */
  faceOf?: (task: TaskWithPeople) => { id: string; name: string | null | undefined };
  /** the stage in a word, when it is not the director's reading of it (a holder's own: «новая», «в работе») */
  stageWordOf?: (task: TaskWithPeople) => string;
  /** a word more for the quiet line — «делает Стас» */
  noteOf?: (task: TaskWithPeople) => string | null;
  /** a mark at the head of that line — the director's reaction to its holder (D-237, D-245) */
  markOf?: (task: TaskWithPeople) => ReactNode;
  /** a mark right after the note — the doer's reaction as a glyph: «делает Бекзат · ❤️» (D-245) */
  tailOf?: (task: TaskWithPeople) => ReactNode;
  /** the status the card's ring and stage read — an order passed down, its doer's (`doerStatus`, D-194); the task's own unless said */
  statusOf?: (task: TaskWithPeople) => TaskStatus;
  /**
   * An order passed down (D-269, `relayStage`): «Делегирована · Ерлан · в работе» is the card's fact,
   * in its colour, and so is its ring (the shape stays `statusOf`'s). The doer is named there once —
   * the note's «делает Ерлан» is not said again, the doer's reaction stands after the stage. Null — the
   * card's own stage.
   */
  relayOf?: (task: TaskWithPeople) => RelayStage | null;
  /** the reader holds the task: its ring in the holder's colours — a new order blue, handed-in work grey (`toneOf` with `mine`) */
  mineOf?: (task: TaskWithPeople) => boolean;
  /** the card's own buttons in place of `movesOf` — a holder's «Принял», «Выполнено»; always in sight */
  ownMoves?: (task: TaskWithPeople) => ReactNode;
  /** the mark's checkbox: the card is marked (or not) and becomes the chosen one */
  onPick: (id: string) => void;
  movesOf: (task: TaskWithPeople) => Move[];
  onMove: (move: Move, task: TaskWithPeople, target?: HTMLElement) => void;
  /** the card's «⋯»: its menu, the card becoming the chosen one */
  menuOf: (task: TaskWithPeople) => MenuItem[];
};

/** `wide` — the group keeps a line of its own whatever its size: a department, whose head is a sentence (D-224). */
export type CardGroup = Group<TaskWithPeople> & { wide?: boolean };


type Props = TaskCardsInput & {
  groups: CardGroup[];
  selectedKey: string | null;
  onSelect: (task: TaskWithPeople) => void;
  /** a click, a double click or Enter: the task opens in the panel under the cards */
  onOpen: (task: TaskWithPeople) => void;
  /** a card that has just changed (Realtime, the director's own move): it glows once */
  highlightKey: string | null;
  empty: ReactNode;
  /** keys handled by the screen while the cards have the focus (A, R, O…); true when used */
  onKey?: (event: KeyboardEvent<HTMLDivElement>, task: TaskWithPeople | null) => boolean;
  "aria-label"?: string;
};

const HIGHLIGHT_MS = 1300;

/** As the table's rows (DataGrid, D-184): a small change moves the cards into their new places, a big one is drawn at once. */
const MOVE_AT_MOST = 12;
const MOVE_LINES_UP_TO = 150;
const MOVE = { type: "tween", duration: 0.23, ease: [0.2, 0.8, 0.2, 1] } as const;
const STAY = { opacity: 1, scale: 1, transition: { duration: 0.19, ease: [0.2, 0.8, 0.2, 1] } } as const;
const COME = { opacity: 0, scale: 0.97 };
const GO = { opacity: 0, scale: 0.97, transition: { duration: 0.14, ease: "easeIn" } } as const;
const GONE_AT_ONCE = { opacity: 0, transition: { duration: 0 } } as const;
const LINE = { gone: (moving: boolean) => (moving ? GO : GONE_AT_ONCE) };

const WAYS: Record<string, Way> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/** One cell of the grid. While it leaves it is no longer the screen's: its key and test id go (the marks, the keys and the scroll find only what stays). */
function Cell({ rowKey, testId, ...rest }: HTMLMotionProps<"div"> & { rowKey?: string; testId?: string }) {
  const present = useIsPresent();
  return <motion.div {...rest} data-row-key={present ? rowKey : undefined} data-testid={present ? testId : undefined} data-leaving={present ? undefined : ""} />;
}

type Line = { kind: "group"; key: string; group: Group<TaskWithPeople> } | { kind: "card"; key: string; task: TaskWithPeople; index: number };

/**
 * The open tasks of «Задачи» as square cards (D-233, D-240): each card is one task — who holds it,
 * its title, what is new about it beside the stage's ring, and its deadline as a large figure — in
 * a grid that takes the screen's width, the groups' heads running across it. A click opens the task
 * in the panel under the cards; the arrows walk the grid as the eye does (`stepSpatial`), Enter
 * opens. The moves stand beside the deadline: the reason's own always on a card that waits for the
 * director, the rest under the hand and on the chosen card — never over the person or the deadline
 * (D-194).
 * Everything the table's rows carry is here under the same names (`desk-row`, `data-row-key`,
 * `data-act-for`), so the screen's marks, keys, menus and checks work on a card as on a row.
 */
export function TaskCards({
  groups,
  selectedKey,
  onSelect,
  onOpen,
  highlightKey,
  empty,
  onKey,
  rows,
  reasons,
  receipts,
  now,
  meId,
  archivedIds,
  panelOpen,
  picked,
  avatars,
  goneIds,
  drafts,
  issuer = null,
  byReason = false,
  pickable = true,
  quietIds,
  faceOf,
  stageWordOf,
  noteOf,
  markOf,
  tailOf,
  statusOf,
  relayOf,
  mineOf,
  ownMoves,
  onPick,
  movesOf,
  onMove,
  menuOf,
  ...aria
}: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const flat = useMemo(() => groups.flatMap((group) => (group.collapsed ? [] : group.rows)), [groups]);

  // how many cards stand in a line: measured before the first paint, and again when the screen's width changes
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    box.current = element;
    setNode(element);
  }, []);
  const [cols, setCols] = useState(0);
  useLayoutEffect(() => {
    if (!node) return;
    const read = () => setCols(cardColumns(node.clientWidth));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, [node]);
  // small groups share a line, each head over its own cards (`placeCards`)
  const places = useMemo(
    () => placeCards(groups.map((group) => ({ key: group.key, ids: group.rows.map((task) => task.id), collapsed: group.collapsed, headless: !group.title, wide: group.wide })), cols),
    [groups, cols],
  );
  const placeOf = (key: string): CSSProperties => {
    const place = places.get(key);
    return place ? { gridRow: place.row, gridColumn: place.column } : {};
  };

  // the grid as one list of cells, so a card that changes its group is the same card moving
  const lines = useMemo<Line[]>(
    () =>
      groups.flatMap((group): Line[] =>
        group.rows.length === 0
          ? []
          : [
              ...(group.title ? [{ kind: "group" as const, key: `group:${group.key}`, group }] : []),
              ...(group.collapsed ? [] : group.rows.map((task, index) => ({ kind: "card" as const, key: task.id, task, index }))),
            ],
      ),
    [groups],
  );
  const order = lines.map((line) => line.key).join("|");
  const [seen, setSeen] = useState<{ order: string; keys: ReadonlySet<string>; moving: boolean }>(() => ({ order, keys: new Set(lines.map((line) => line.key)), moving: false }));
  let moving = seen.moving;
  if (seen.order !== order) {
    const keys = new Set(lines.map((line) => line.key));
    let changed = 0;
    for (const key of keys) if (!seen.keys.has(key)) changed += 1;
    for (const key of seen.keys) if (!keys.has(key)) changed += 1;
    moving = changed <= MOVE_AT_MOST && lines.length <= MOVE_LINES_UP_TO;
    setSeen({ order, keys, moving });
  }
  // a window made wider or narrower moves the cards too: their places are part of what the move reads
  const layoutKey = `${order}#${cols}`;

  // the glow plays once per change, then the card is plain again
  const [glow, setGlow] = useState<string | null>(null);
  useEffect(() => {
    if (!highlightKey) return;
    const start = setTimeout(() => setGlow(highlightKey), 0);
    const stop = setTimeout(() => setGlow(null), HIGHLIGHT_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, [highlightKey]);

  // the chosen card stays in sight: when the keys move it, and whenever the screen over the panel
  // gets shorter — the panel comes under the cards, or grows with a taller task (D-240)
  useEffect(() => {
    if (!selectedKey) return;
    const show = () => box.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(selectedKey)}"]`)?.scrollIntoView({ block: "nearest" });
    show();
    const screen = box.current?.closest("main");
    if (!screen) return;
    let height = screen.clientHeight;
    const watch = new ResizeObserver(() => {
      if (screen.clientHeight === height) return;
      height = screen.clientHeight;
      show();
    });
    watch.observe(screen);
    return () => watch.disconnect();
  }, [selectedKey]);

  const boxes = (): Box[] => {
    const cells = box.current?.querySelectorAll<HTMLElement>("[data-row-key]") ?? [];
    return [...cells].map((cell) => {
      const rect = cell.getBoundingClientRect();
      return { key: cell.dataset.rowKey ?? "", left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = flat.find((task) => task.id === selectedKey) ?? null;
    if (onKey?.(event, current)) return;
    // a button of a card, a group's head or an open menu has the key: Enter presses it, the arrows are its own
    const target = event.target as Element;
    if (target !== event.currentTarget && target.closest('button, a, input, select, textarea, [role="menu"]')) return;
    const way = WAYS[event.code];
    if (way && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (flat.length === 0) return;
      event.preventDefault();
      const next = stepSpatial(boxes(), current?.id ?? null, way);
      const task = next ? flat.find((one) => one.id === next) : undefined;
      if (task) onSelect(task);
    } else if (event.code === "Enter" || event.code === "NumpadEnter") {
      if (!current) return;
      event.preventDefault();
      onOpen(current);
    }
  };

  if (groups.every((group) => group.rows.length === 0)) return <div>{empty}</div>;

  const anyPicked = picked.size > 0;

  return (
    <div
      ref={attach}
      role="listbox"
      aria-label={aria["aria-label"]}
      aria-multiselectable
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="tasks-cards"
      // the columns are counted: every cell has its line and its column (`placeCards`)
      style={cols > 0 ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}
      data-testid="desk-cards"
    >
      <AnimatePresence initial={false} mode="popLayout" custom={moving}>
        {lines.map((line) => {
          if (line.kind === "group") {
            const group = line.group;
            const words = (
              <>
                {group.tone ? <span aria-hidden className="desk-dot h-1.5 w-1.5 rounded-full" style={{ background: TONE_VAR[group.tone] }} /> : null}
                <span className="tasks-cards-group-title">{group.title}</span>
              </>
            );
            return (
              <Cell
                key={line.key}
                role="presentation"
                testId="desk-card-group"
                layout={moving ? "position" : false}
                layoutDependency={layoutKey}
                transition={MOVE}
                initial={moving ? COME : false}
                animate={STAY}
                variants={LINE}
                custom={moving}
                exit="gone"
                className="tasks-cards-group"
                data-first={places.get(line.key)?.first ? "" : undefined}
                style={{ ...placeOf(line.key), ...(group.tone ? { "--group-tone": TONE_VAR[group.tone] } : {}) } as CSSProperties}
              >
                {group.onToggle ? (
                  <button type="button" aria-expanded={!group.collapsed} title={group.collapsed ? "Развернуть" : "Свернуть"} onClick={group.onToggle} data-testid="desk-group-toggle" className="desk-focus">
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={group.collapsed ? "-rotate-90" : ""}>
                      <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {words}
                  </button>
                ) : (
                  words
                )}
                <span className="tasks-cards-group-count nums">{group.rows.length}</span>
              </Cell>
            );
          }

          const { task, index, key } = line;
          const row = rows.get(task.id);
          const reason = reasons.get(task.id) ?? null;
          const selected = key === selectedKey;
          const on = picked.has(task.id);
          const closed = task.status === "done" || task.status === "revoked" || archivedIds.has(task.id);
          // the stage as the one who does it stands (an order passed down: its doer's, D-194)
          const shown = statusOf ? statusOf(task) : task.status;
          // an order passed down stands at «Делегирована» (D-269): its words and colour are the card's stage
          const relay = relayOf?.(task) ?? null;
          const stage = relay ? { text: relay.text } : stageWordOf ? { text: stageWordOf(task) } : stageOf(shown === task.status ? task : { ...task, status: shown }, reason, now);
          const overdue = isOverdue(task, now);
          const unread = row ? hasUnread(row, meId) : false;
          const own = ownMoves ? ownMoves(task) : null;
          const moves = ownMoves ? [] : movesOf(task);
          const face = faceOf ? faceOf(task) : { id: task.assignee_id, name: task.assignee?.full_name };
          const quiet = closed || Boolean(quietIds?.has(task.id));
          // under the title — what is new about the task, not its stage once more (`cardWords`); a
          // passed-down order says its stage first and what is new after it (`relayCardWords`)
          const fresh = cardWords({
            stage: stage.text,
            reason,
            waits: latestLine(task, row, now)?.text ?? null,
            late: overdue && task.deadline ? spanRu(now.getTime() - new Date(task.deadline).getTime()) : null,
            // the holder's push receipt says nothing of the person doing the work
            delivery: !relay && (task.status === "sent" || task.status === "scheduled") ? (deliveryLine(task, receipts?.[task.id] ?? null, now)?.text ?? null) : null,
            thread: underTitle(task, row, meId, now),
            byReason,
          });
          const words = relay ? relayCardWords(fresh, relay.text) : fresh;
          const issued = issuer ? issuer(task) : null;
          // «за Ерлана: в отпуске» (D-236) and «от вас» — his own among the departments' work (D-241) —
          // are words of their own; a name is «Выдал: Марат»
          const issuedWords = issued && issued !== "Вы" ? (issued.startsWith("за ") || issued === OWN_MARK ? issued : `Выдал: ${issued}`) : null;
          // the stage «Делегирована» names the doer: «делает Ерлан» is not said a second time
          const note = relay ? null : (noteOf?.(task) ?? null);
          // the doer's reaction as a glyph right after the doer: «делает Бекзат · ❤️», «… · Бекзат · в работе · ❤️»
          const tail = relay || note ? (tailOf?.(task) ?? null) : null;
          const said = [issuedWords, note, words.said].filter(Boolean).join(" · ") || null;
          // the line in pieces: a mark at its head, the reaction right after the note
          const pieces = [markOf?.(task) ?? null, issuedWords, note, note ? tail : null, words.said].filter((piece) => piece !== null && piece !== "");
          const due = deadlineLabel(task, now);
          const urgent = !task.deadline && task.priority === "high";
          // the deadline as a figure (D-240); a closed card of «В архиве» says when it closed
          const when = closed ? dueFigure(humanAqtobe(new Date(closedAtOf(task)), now)) : dueFigure(due.none ? null : due.text);
          return (
            <Cell
              key={key}
              role="option"
              aria-selected={selected}
              rowKey={key}
              testId="desk-row"
              data-glow={glow === key ? "" : undefined}
              data-picked={on ? "" : undefined}
              data-quiet={quiet ? "" : undefined}
              layout={moving ? "position" : false}
              layoutDependency={layoutKey}
              transition={MOVE}
              initial={moving ? COME : false}
              animate={STAY}
              variants={LINE}
              custom={moving}
              exit="gone"
              // `tasks-tile`, not `tasks-card`: that one is the card in hand of «Разобрать»
              className="tasks-tile"
              // `--i`: the card's place in its group, for a grid that rises into place in order
              style={{ ...placeOf(key), "--i": Math.min(index, 14) } as CSSProperties}
              onClick={(event) => {
                onSelect(task);
                // the card's own buttons keep their click
                if (!(event.target as Element).closest("button, a, input, select, textarea, label")) onOpen(task);
              }}
            >
              {/* who holds it — first, as on the tiles of «Сегодня» (D-232); the mark and «⋯» come under the hand */}
              <div className="tasks-card-top">
                <span className="min-w-0 flex-1" data-act-for={task.id} data-act="reassign handoff reissue">
                  <FaceName id={face.id} name={face.name} avatar={avatars.get(face.id)} size={20} muted={quiet} gone={!closed && !faceOf && goneIds.has(task.assignee_id)} />
                </span>
                {task.recurrence_rule_id ? (
                  <span className="shrink-0 text-muted" title="Повторяется">
                    <Icon name="repeat" size={13} />
                  </span>
                ) : null}
                {drafts.has(task.id) && task.status !== "revoked" ? <DraftMark /> : null}
                {unread ? (
                  <span aria-label="новое сообщение" title="Новое сообщение" className="tasks-unread shrink-0 text-[12px] leading-4 text-accent">
                    новое
                  </span>
                ) : null}
                <span className="tasks-card-tools">
                  {pickable ? (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={on ? "Снять отметку" : "Отметить"}
                      title={`${on ? "Снять отметку" : "Отметить"} · X`}
                      data-testid="desk-row-pick"
                      data-on={on ? "" : undefined}
                      data-shown={on || anyPicked ? "" : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        onPick(task.id);
                      }}
                      className={`tasks-pick relative flex h-4 w-4 items-center justify-center rounded-[2px] border after:absolute after:-inset-2 ${on ? "border-accent bg-accent text-bg" : "border-muted/60"}`}
                    >
                      {on ? (
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      ) : null}
                    </button>
                  ) : null}
                  <MoreButton taskId={task.id} items={() => menuOf(task)} />
                </span>
              </div>

              {/* the title flies into the panel's head while the task is open there, and back (D-184) */}
              <Morph part="task" id={task.id} off={panelOpen && selected}>
                <p className="tasks-card-title" title={task.title}>
                  {task.title}
                </p>
              </Morph>

              {/* the stage by its ring, and beside it what is new — never the group's own word again */}
              <p className="tasks-card-fact" data-relay={relay ? "" : undefined} title={`${stage.text}${words.fact !== stage.text ? ` · ${words.fact}` : ""}`}>
                <span className="shrink-0" data-testid="desk-glyph" data-status={shown} data-tone={relay?.tone}>
                  <StageGlyph status={shown} overdue={overdue} mine={mineOf?.(task) ?? false} tone={relay?.tone ?? null} size={14} />
                </span>
                <span
                  // «Делегирована · Ерлан · сдано · проверяет Марат» may take two lines, never a cut name
                  className={relay ? "tasks-card-relay" : "truncate"}
                  data-testid="desk-stage"
                  data-late={overdue ? "" : undefined}
                  data-relay={relay ? relay.reader : undefined}
                  style={relay ? { color: TONE_VAR[relay.tone] } : undefined}
                >
                  {words.fact}
                  {relay && tail ? <> · {tail}</> : null}
                </span>
              </p>
              {pieces.length > 0 ? (
                <p className="tasks-card-said" title={said ?? undefined} data-testid={issuedWords ? "desk-row-issuer" : undefined}>
                  {pieces.map((piece, at) => (
                    <Fragment key={at}>
                      {at > 0 ? " · " : null}
                      {piece}
                    </Fragment>
                  ))}
                </p>
              ) : null}

              <div className="tasks-card-foot">
                {/* the deadline as a figure: the hour large, the day over it (D-240) */}
                <span
                  className="tasks-card-when"
                  data-overdue={overdue ? "" : undefined}
                  data-quiet={closed ? "" : undefined}
                  data-testid={closed ? "desk-row-closed" : undefined}
                  {...(closed ? {} : { "data-act-for": task.id, "data-act": "extend retime" })}
                  title={closed ? `закрыта ${humanAqtobe(new Date(closedAtOf(task)), now)}` : urgent ? TEXT.urgent : due.text}
                >
                  {when ? (
                    <>
                      <span className="tasks-card-day">{closed ? `закрыта ${when.word}` : when.word}</span>
                      <span className="tasks-card-figure nums">{when.figure}</span>
                    </>
                  ) : (
                    <span className="tasks-card-nodue" data-urgent={urgent && !closed ? "" : undefined}>
                      {closed ? `закрыта ${humanAqtobe(new Date(closedAtOf(task)), now)}` : urgent ? TEXT.urgent : due.text}
                    </span>
                  )}
                </span>
                {own ? (
                  <div className="tasks-card-moves" data-waits="">
                    <span className="flex" data-testid="desk-moves">
                      {own}
                    </span>
                  </div>
                ) : moves.length > 0 ? (
                  // the card's moves stand one over another beside the deadline: the reason's own —
                  // always there on a card that waits for the director, one press without opening
                  // anything; the second one, and both on a card that does not wait, under the hand
                  // and on the chosen card (with the panel open the panel holds them)
                  <div className="tasks-card-moves" data-waits={reason ? "" : undefined} data-chosen={selected && !panelOpen ? "" : undefined}>
                    <MoveRow moves={moves} onPress={(move, target) => onMove(move, task, target)} />
                  </div>
                ) : null}
              </div>
            </Cell>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
