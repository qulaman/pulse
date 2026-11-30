"use client";

import { AnimatePresence, motion, useIsPresent, type HTMLMotionProps } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import type { Group } from "@/components/desk/ui/DataGrid";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { Morph } from "@/components/desk/ui/Morph";
import { TONE_VAR } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { Icon } from "@/components/tasks/desk/icons";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { humanAqtobe } from "@/lib/ai/time";
import { cardColumns, placeCards } from "@/lib/desk/cards";
import { stepSpatial, type Box, type Way } from "@/lib/desk/spatial";
import { deliveryLine, latestLine, stageOf, underTitle, type Move } from "@/lib/desk/tasks";
import { hasUnread, type BoardTask } from "@/lib/pulse/board";
import type { DeskReason } from "@/lib/tasks/desk";
import { closedAtOf } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { DeliveryRow } from "@/lib/tasks/receipts";
import { deadlineLabel, isOverdue, TEXT } from "@/lib/tasks/status-text";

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
 * The open tasks of «Задачи» as square cards (D-233): each card is one task — its stage, its title,
 * what waits in its words, who holds it and by when — in a grid that takes the screen's width,
 * the groups' heads running across it. A click opens the task in the panel under the cards; the
 * arrows walk the grid as the eye does (`stepSpatial`), Enter opens. The card's two moves stand at
 * its foot under the hand and on the chosen card, never over the person or the deadline (D-194).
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

  // the chosen card stays in sight: when the keys move it, and when the panel comes under the
  // cards and the screen above it gets shorter
  useEffect(() => {
    if (!selectedKey) return;
    const show = () => box.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(selectedKey)}"]`)?.scrollIntoView({ block: "nearest" });
    show();
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [selectedKey, panelOpen]);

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
          const stage = stageOf(task, reason, now);
          const overdue = isOverdue(task, now);
          const unread = row ? hasUnread(row, meId) : false;
          const moves = movesOf(task);
          // what waits in the task's words; else the thread's newest word; else, until it is taken, the receipt
          const said =
            latestLine(task, row, now)?.text ??
            underTitle(task, row, meId, now) ??
            (task.status === "sent" || task.status === "scheduled" ? (deliveryLine(task, receipts?.[task.id] ?? null, now)?.text ?? null) : null);
          const issued = issuer ? issuer(task) : null;
          const due = deadlineLabel(task, now);
          const urgent = !task.deadline && task.priority === "high";
          return (
            <Cell
              key={key}
              role="option"
              aria-selected={selected}
              rowKey={key}
              testId="desk-row"
              data-glow={glow === key ? "" : undefined}
              data-picked={on ? "" : undefined}
              data-quiet={closed ? "" : undefined}
              layout={moving ? "position" : false}
              layoutDependency={layoutKey}
              transition={MOVE}
              initial={moving ? COME : false}
              animate={STAY}
              variants={LINE}
              custom={moving}
              exit="gone"
              className="tasks-card"
              // `--i`: the card's place in its group, for a grid that rises into place in order
              style={{ ...placeOf(key), "--i": Math.min(index, 14) } as CSSProperties}
              onClick={(event) => {
                onSelect(task);
                // the card's own buttons keep their click
                if (!(event.target as Element).closest("button, a, input, select, textarea, label")) onOpen(task);
              }}
            >
              <div className="tasks-card-top">
                <span className="shrink-0" data-testid="desk-glyph" data-status={task.status}>
                  <StatusGlyph status={task.status} overdue={overdue} size={16} />
                </span>
                <span className="tasks-card-stage" data-testid="desk-stage">
                  {stage.text}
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
                  <MoreButton taskId={task.id} items={() => menuOf(task)} />
                </span>
              </div>

              {/* the title flies into the panel's head while the task is open there, and back (D-184) */}
              <Morph part="task" id={task.id} off={panelOpen && selected}>
                <p className="tasks-card-title" title={task.title}>
                  {task.title}
                </p>
              </Morph>
              <div className="tasks-card-said">
                {said ? <p title={said}>{said}</p> : null}
                {issued && issued !== "Вы" ? (
                  <p className="tasks-card-issuer" title={task.author?.full_name ?? issued} data-testid="desk-row-issuer">
                    Выдал: {issued}
                  </p>
                ) : null}
              </div>

              {moves.length > 0 ? (
                // the card's two moves: under the hand, and on the chosen card while the panel is shut
                // (open, the panel holds them) — a line of their own over the foot: the person and the
                // deadline stay where they are (D-194)
                <div className="tasks-card-moves" data-chosen={selected && !panelOpen ? "" : undefined}>
                  <MoveRow moves={moves} onPress={(move, target) => onMove(move, task, target)} />
                </div>
              ) : null}

              <div className="tasks-card-foot">
                <span className="min-w-0" data-act-for={task.id} data-act="reassign handoff reissue">
                  <FaceName id={task.assignee_id} name={task.assignee?.full_name} avatar={avatars.get(task.assignee_id)} muted={closed} gone={!closed && goneIds.has(task.assignee_id)} />
                </span>
                {closed ? (
                  <span className="tasks-card-due text-muted" data-testid="desk-row-closed">
                    <When>{humanAqtobe(new Date(closedAtOf(task)), now)}</When>
                  </span>
                ) : (
                  <span className={`tasks-card-due ${due.none && !urgent ? "text-muted" : ""}`} data-act-for={task.id} data-act="extend retime">
                    {urgent ? TEXT.urgent : <When overdue={due.overdue}>{due.text}</When>}
                  </span>
                )}
              </div>
            </Cell>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
