"use client";

import { ChevronDown, ChevronsDownUp, ChevronsUpDown, FolderInput, FolderPlus, Pencil, Plus, Trash2, UserPlus, UserRoundCog } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, ViewTransition, type MouseEvent, type ReactNode, type RefObject } from "react";

import { MoreMenu } from "@/components/desk/ui/IconButton";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { Morph } from "@/components/desk/ui/Morph";
import { Button } from "@/components/ui/Button";
import { pyramidLayout } from "@/lib/desk/pyramid";
import { shortName } from "@/lib/people/names";
import { branchSize, departmentPath, findNode, nodeSize, orgTree, type Department, type OrgNode } from "@/lib/people/org";
import { ROLE_LABEL, type Person } from "@/lib/people/queries";

import { DeleteDepartmentDialog, DepartmentDialog, JoinDialog, type DepartmentAsk, type StructureActions } from "./DepartmentDialogs";
import type { HeadScope } from "./head";
import { counted } from "./shared";
import { TileFace, type TileState } from "./TeamGrid";

const PEOPLE: [string, string, string] = ["человек", "человека", "человек"];
const DEPARTMENTS: [string, string, string] = ["отдел", "отдела", "отделов"];
const GROUPS: [string, string, string] = ["группа", "группы", "групп"];

/** Who stands at the top of the company's tree, in a word: the director, or the secretary beside him (D-236). */
const topRole = (person: { role: string }) => (person.role === "secretary" ? "секретарь" : "директор");
/** A column of the pyramid: never narrower — three circles and a name stand in it (D-221). */
const COLUMN = { minCol: 240, gap: 16 };

type Open =
  | { kind: "ask"; ask: DepartmentAsk }
  | { kind: "delete"; department: Department }
  | { kind: "join"; department: Department }
  | null;

export type TeamStructureProps = {
  /** The roster: the tree takes the working people from it (lib/people/org.ts `orgTree`). */
  people: Person[];
  departments: Department[];
  /** The departments did not come: said instead of a company without any. */
  failed?: boolean;
  /** The director and the secretary make and change departments (`save_department`'s `forbidden`). */
  canManage: boolean;
  /** The ring of a person's circle — the grid's state (`tileState`). */
  stateOf: (person: Person) => TileState | undefined;
  /** Left out by the search, the role or a filter of the toolbar: drawn pale, the tree stays whole. */
  faded: (person: Person) => boolean;
  chosenId: string | null;
  openId: string | null;
  /** The open person's card (`TeamCard`), drawn the whole width under the row their column stands in — as the grid's under the row. */
  card: ReactNode;
  onOpen: (id: string) => void;
  onCard: (id: string) => void;
  onMenu: (id: string, event: MouseEvent) => void;
  actions: StructureActions;
  /**
   * A head's «Команда» (D-229): his tree only — he on top, his groups in the row, his department's
   * own people as «Без группы»; his own department has no «⋯» (its name, head and place are the
   * director's), its groups have theirs, in the words of a group.
   */
  head?: HeadScope;
};

/**
 * The open card's notch over the circle it belongs to, wherever the circles have wrapped — the
 * grid's caret (team.css `--caret-x`), measured against the slot the card stands in.
 */
function CardSlot({ openId, scope, children }: { openId: string; scope: RefObject<HTMLElement | null>; children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = slot.current;
    const area = scope.current;
    if (!frame || !area) return;
    const place = () => {
      const circle = area.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(openId)}"]`);
      if (!circle) return;
      const a = circle.getBoundingClientRect();
      const b = frame.getBoundingClientRect();
      frame.style.setProperty("--caret-x", `${Math.round(a.left + a.width / 2 - b.left)}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(area);
    return () => observer.disconnect();
  }, [openId, scope]);
  return (
    // the card comes and goes as one (D-184), as under a row of the grid
    <ViewTransition key={openId} enter="desk-card-in" exit="desk-card-out" default="none">
      <div ref={slot} className="team-card-slot org-card-slot" data-testid="team-card-slot">
        {children}
      </div>
    </ViewTransition>
  );
}

/** A box's own width, live: the pyramid decides its columns from it. */
function useWidth(): [(node: HTMLDivElement | null) => void, number] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width];
}

/**
 * One child under a node: drawn as a column of a row, or as a branch on the line at the left — told
 * how wide it stands, so its own children are laid out without measuring again.
 */
type Child = { key: string; holds: boolean; draw: (width: number) => ReactNode };

/** What the stacked line takes off a branch's width: its margin and its indent (structure.css `.org-level`). */
const STACK_INDENT = 36;

/**
 * The children of a node, the pyramid's way (lib/desk/pyramid.ts): rows of equal columns under it —
 * a line down from the node, a bar over the row, a line down to each column, the trunk on to the
 * next row — or, in a box too narrow for two, one under another on a line at the left. The top
 * measures its own width; a nested one is handed its column's (`width`): one pass, no chain of
 * measures that lags a frame per level. `card` — the top only: the open person's card the whole
 * width under the row that holds them.
 */
function Pyramid(props: { items: Child[]; card?: ReactNode; openId?: string | null; stem: number; testId?: string; width?: number }) {
  return props.width === undefined ? <MeasuredPyramid {...props} /> : <PyramidAt {...props} width={props.width} />;
}

function MeasuredPyramid(props: { items: Child[]; card?: ReactNode; openId?: string | null; stem: number; testId?: string }) {
  const [box, width] = useWidth();
  return (
    <div ref={box} className="min-w-0" data-testid={props.testId}>
      <PyramidAt {...props} testId={undefined} width={width} />
    </div>
  );
}

function PyramidAt({ items, card, openId, stem, testId, width }: { items: Child[]; card?: ReactNode; openId?: string | null; stem: number; testId?: string; width: number }) {
  const layout = pyramidLayout(width, items.length, COLUMN);
  if (items.length === 0) return null;
  if (layout.mode === "stack") {
    return (
      <ol className="org-level" data-testid={testId} data-shape="stack">
        {items.map((item) => (
          <li key={item.key} className="org-branch">
            {item.draw(Math.max(0, width - STACK_INDENT))}
            {card && openId && item.holds ? <StackCard openId={openId}>{card}</StackCard> : null}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="org-pyramid" data-testid={testId} data-shape="rows">
      <span className="org-stem" style={{ height: stem }} aria-hidden />
      {layout.rows.map((row) => (
        <PyramidRow
          key={items[row.items[0]].key}
          items={row.items.map((at) => items[at])}
          colWidth={layout.colWidth}
          bar={row.bar}
          trunkX={row.trunk ? layout.trunkX : null}
          card={card && openId && row.items.some((at) => items[at].holds) ? card : null}
          openId={openId ?? null}
        />
      ))}
    </div>
  );
}

function PyramidRow({ items, colWidth, bar, trunkX, card, openId }: { items: Child[]; colWidth: number; bar: { left: number; width: number }; trunkX: number | null; card: ReactNode; openId: string | null }) {
  const row = useRef<HTMLDivElement>(null);
  return (
    <div ref={row} className="org-row">
      <span className="org-hline" style={{ left: bar.left, width: bar.width }} aria-hidden />
      {trunkX !== null ? <span className="org-vline" style={{ left: trunkX }} aria-hidden /> : null}
      <div className="org-row-cols" style={{ gridTemplateColumns: `repeat(${items.length}, ${colWidth}px)` }}>
        {items.map((item) => (
          <div key={item.key} className="org-col">
            {item.draw(colWidth)}
          </div>
        ))}
      </div>
      {card && openId ? (
        <CardSlot openId={openId} scope={row}>
          {card}
        </CardSlot>
      ) : null}
    </div>
  );
}

/** The card under a branch of the stacked line (a narrow window): under it, as before. */
function StackCard({ openId, children }: { openId: string; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  return (
    <div ref={area}>
      <CardSlot openId={openId} scope={area}>
        {children}
      </CardSlot>
    </div>
  );
}

/** A person of the tree: the circle with the ring of their state and the short name under it. */
function PersonDot({ person, state, faded, chosen, open, onOpen, onCard }: { person: Person; state: TileState | undefined; faded: boolean; chosen: boolean; open: boolean; onOpen: () => void; onCard: () => void }) {
  const position = person.position && person.position.toLowerCase() !== ROLE_LABEL[person.role].toLowerCase() ? person.position : ROLE_LABEL[person.role];
  return (
    <span role="listitem" className="contents">
      <button
        type="button"
        className="org-person"
        data-row-key={person.id}
        data-chosen={chosen ? "" : undefined}
        data-open={open ? "" : undefined}
        data-faded={faded ? "" : undefined}
        aria-pressed={open}
        aria-label={`${person.full_name} · ${position}`}
        title={`${person.full_name} · ${position}`}
        onClick={onOpen}
        onDoubleClick={onCard}
        data-testid="org-person"
      >
        <span className="org-person-face">
          <Morph part="face" id={person.id} off={open}>
            <TileFace person={person} size={36} state={state} />
          </Morph>
        </span>
        <span className="org-person-name">{shortName(person.full_name)}</span>
      </button>
    </span>
  );
}

/**
 * The head on the department's head line: their circle and name — a person of the tree like any
 * other, but the circle carries no transition name (live finding 18): when the head changes, the
 * former head's chip and his new circle among the people are drawn in one update, and two circles
 * under one name break the screen's view transitions. The card under the node opens as it does.
 */
function HeadChip({ person, state, faded, chosen, open, onOpen, onCard }: { person: Person; state: TileState | undefined; faded: boolean; chosen: boolean; open: boolean; onOpen: () => void; onCard: () => void }) {
  return (
    <button
      type="button"
      className="org-head"
      data-row-key={person.id}
      data-chosen={chosen ? "" : undefined}
      data-open={open ? "" : undefined}
      data-faded={faded ? "" : undefined}
      aria-pressed={open}
      title={`${person.full_name} · руководитель отдела`}
      onClick={onOpen}
      onDoubleClick={onCard}
      data-testid="org-head"
    >
      <TileFace person={person} size={28} state={state} />
      <span className="org-head-name">{shortName(person.full_name)}</span>
      <span className="org-head-role">руководитель</span>
    </button>
  );
}

type Drawn = Pick<TeamStructureProps, "stateOf" | "faded" | "chosenId" | "openId" | "onOpen" | "onCard" | "canManage"> & {
  /** A head's tree (D-229): the departments under his own are «группы» in the words. */
  group: boolean;
};

/** Whether the open person stands in this node (the head or a member). */
function holds(node: OrgNode<Person>, id: string | null): boolean {
  return Boolean(id) && (node.head?.id === id || node.members.some((p) => p.id === id));
}

/** Whether the open person stands anywhere under this node: a folded node opens for them, the card goes under its row. */
function holdsBelow(node: OrgNode<Person>, id: string | null): boolean {
  return holds(node, id) || node.children.some((child) => holdsBelow(child, id));
}

/**
 * A department as a node of the tree (D-221): its name, how many people, the head as a circle with a
 * name — or «Без руководителя» in the colour of attention —, the people as circles that wrap, «+»;
 * «⋯» — every change of the department. Its own departments hang under it by the pyramid's rule.
 */
function DepartmentNode({
  node,
  width,
  departments,
  folded,
  onFold,
  onAsk,
  drawn,
}: {
  node: OrgNode<Person>;
  /** How wide the node stands: its departments are laid out under it in this width. */
  width: number;
  departments: Department[];
  folded: ReadonlySet<string>;
  onFold: (id: string) => void;
  onAsk: (open: Open) => void;
  drawn: Drawn;
}) {
  const { department, head, members, children } = node;
  const shut = folded.has(department.id) && !holdsBelow(node, drawn.openId);
  const own = nodeSize(node);
  const all = branchSize(node);
  const path = departmentPath(department, departments);
  const menu: MenuItem[] = [
    { key: "name", label: "Переименовать…", icon: <Pencil size={16} />, onSelect: () => onAsk({ kind: "ask", ask: { kind: "name", department } }) },
    { key: "head", label: head ? "Сменить руководителя…" : "Назначить руководителя…", icon: <UserRoundCog size={16} />, onSelect: () => onAsk({ kind: "ask", ask: { kind: "head", department } }) },
    { key: "join", label: "Добавить людей…", icon: <UserPlus size={16} />, onSelect: () => onAsk({ kind: "join", department }) },
    { key: "parent", label: drawn.group ? "Перенести в другую группу…" : "Перенести в другой отдел…", icon: <FolderInput size={16} />, onSelect: () => onAsk({ kind: "ask", ask: { kind: "parent", department } }) },
    { key: "child", label: drawn.group ? "Новая группа внутри…" : "Новый отдел внутри…", icon: <FolderPlus size={16} />, onSelect: () => onAsk({ kind: "ask", ask: { kind: "new", parentId: department.id } }) },
    "separator",
    { key: "delete", label: drawn.group ? "Удалить группу…" : "Удалить отдел…", icon: <Trash2 size={16} />, danger: true, onSelect: () => onAsk({ kind: "delete", department }) },
  ];
  const pending = department.id.startsWith("pending-");
  const manage = drawn.canManage && !pending;
  return (
    <>
      <article className="org-node" data-vacant={head ? undefined : ""} data-shut={shut ? "" : undefined} data-pending={pending ? "" : undefined} aria-label={`${drawn.group ? "Группа" : "Отдел"} ${path}`} data-testid="org-node" data-department={department.id}>
        <header className="org-node-head">
          <button
            type="button"
            className="org-fold"
            aria-expanded={!shut}
            aria-label={shut ? `Развернуть «${department.name}»` : `Свернуть «${department.name}»`}
            onClick={() => onFold(department.id)}
            data-testid="org-fold"
          >
            <ChevronDown size={16} aria-hidden />
          </button>
          <div className="org-node-title">
            <h3 className="org-node-name" title={path}>
              {department.name}
            </h3>
            <span className="org-node-count nums" title={children.length > 0 ? `В отделе ${counted(own, PEOPLE)}, вместе с вложенными — ${all}` : undefined}>
              {counted(own, PEOPLE)}
              {children.length > 0 ? <span className="text-muted"> · всего {all}</span> : null}
              {shut && children.length > 0 ? <span className="text-muted"> · {counted(children.length, ["отдел внутри", "отдела внутри", "отделов внутри"])}</span> : null}
            </span>
          </div>
          {manage ? (
            // the hint's wrapper is what stands in the row: the margin goes on a box of its own
            <span className="org-node-more">
              <MoreMenu items={menu} label={`Отдел «${department.name}»`} testId="org-node-more" />
            </span>
          ) : null}
        </header>
        <div className="org-node-headline">
          {head ? (
            <HeadChip
              person={head}
              state={drawn.stateOf(head)}
              faded={drawn.faded(head)}
              chosen={drawn.chosenId === head.id}
              open={drawn.openId === head.id}
              onOpen={() => drawn.onOpen(head.id)}
              onCard={() => drawn.onCard(head.id)}
            />
          ) : (
            <span className="org-vacant" data-testid="org-vacant">
              Без руководителя
              {manage ? (
                <button type="button" className="org-link" onClick={() => onAsk({ kind: "ask", ask: { kind: "head", department } })} data-testid="org-assign">
                  Назначить
                </button>
              ) : null}
            </span>
          )}
        </div>
        {shut ? null : members.length > 0 ? (
          <div className="org-people" role="list" aria-label={`Люди отдела ${department.name}`}>
            {members.map((person) => (
              <PersonDot
                key={person.id}
                person={person}
                state={drawn.stateOf(person)}
                faded={drawn.faded(person)}
                chosen={drawn.chosenId === person.id}
                open={drawn.openId === person.id}
                onOpen={() => drawn.onOpen(person.id)}
                onCard={() => drawn.onCard(person.id)}
              />
            ))}
            {manage ? (
              <span role="listitem" className="contents">
                <button type="button" className="org-add" onClick={() => onAsk({ kind: "join", department })} aria-label={`Добавить людей в «${department.name}»`} title="Добавить людей" data-testid="org-add">
                  <Plus size={16} aria-hidden />
                </button>
              </span>
            ) : null}
          </div>
        ) : (
          <p className="org-empty">
            {head ? "Кроме руководителя, никого" : "В отделе пока никого"}
            {manage ? (
              <>
                {" · "}
                <button type="button" className="org-link" onClick={() => onAsk({ kind: "join", department })} data-testid="org-add">
                  Добавить людей
                </button>
              </>
            ) : null}
          </p>
        )}
      </article>
      {!shut && children.length > 0 ? (
        <Pyramid
          stem={16}
          width={width}
          items={children.map((child) => ({
            key: child.department.id,
            holds: holdsBelow(child, drawn.openId),
            draw: (inner: number) => <DepartmentNode node={child} width={inner} departments={departments} folded={folded} onFold={onFold} onAsk={onAsk} drawn={drawn} />,
          }))}
        />
      ) : null}
    </>
  );
}

/**
 * «Структура» of «Команда» (D-221): who answers to whom, as a pyramid top down. The director on top
 * in the middle; a line down to a bar, from the bar the departments of the top level in a row of
 * equal columns — as many as the width holds, the rest in the next row on the trunk — and «Без
 * отдела» last, dashed. Each department's own departments hang under it by the same rule; a column
 * too narrow for two stacks them on a line at the left. A click on a person opens the very card of
 * the grid the whole width under the row their column stands in, a double click — the full card;
 * ←/→ go along a line of circles and across the columns, ↑/↓ — down and up the levels; Enter,
 * Space and Esc as in the grid (the screen's keys). A node folds. The director and the secretary
 * make and change departments from «⋯» and «Новый отдел» — no dragging.
 */
export function TeamStructure({ people, departments, failed = false, canManage, stateOf, faded, chosenId, openId, card, onOpen, onCard, onMenu, actions, head }: TeamStructureProps) {
  const tree = useMemo(() => orgTree(people, departments), [people, departments]);
  // the top of the company: the directors, and beside them the secretary — she belongs to no department (D-236)
  const directors = useMemo(
    () =>
      people
        .filter((p) => p.is_active && (p.role === "director" || p.role === "secretary"))
        .sort((a, b) => Number(a.role === "secretary") - Number(b.role === "secretary") || a.full_name.localeCompare(b.full_name, "ru")),
    [people],
  );
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<Open>(null);
  const top = useRef<HTMLDivElement>(null);

  // a head's tree (D-229): he on top, his groups in the row, his department's own people as «Без группы»
  const own = head ? findNode(tree, head.department.id) : null;
  const tops = head ? (own?.head ? [own.head] : people.filter((p) => p.id === head.department.head_id && p.is_active)) : directors;
  const nodes = head ? (own?.children ?? []) : tree.roots;
  const loose = head ? (own?.members ?? []) : tree.loose;
  const shaped = head ? departments.filter((d) => head.tree.has(d.id) && d.id !== head.department.id) : departments;
  // the same people «Команда» counts above (`isTeamMember`, live finding 22): everybody in the tree and
  // the secretary at its top beside the director — never the director, the wall or who left; a head's
  // «Команда» is he and his branch, so he is counted too
  const team = head ? (own ? branchSize(own) : 0) : tree.loose.length + tree.roots.reduce((sum, node) => sum + branchSize(node), 0) + directors.filter((p) => p.role === "secretary").length;
  const vacant = shaped.filter((d) => !d.head_id || !people.some((p) => p.id === d.head_id && p.is_active)).length;
  const folding = shaped.length > 0;
  const allShut = folding && shaped.every((d) => folded.has(d.id));
  const fold = (id: string) =>
    setFolded((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const drawn: Drawn = { stateOf, faded, chosenId, openId, onOpen, onCard, canManage, group: Boolean(head) };
  const topOpen = tops.some((p) => p.id === openId);
  const looseHolds = loose.some((p) => p.id === openId);
  const newOne = () => setOpen({ kind: "ask", ask: { kind: "new", parentId: head ? head.department.id : null } });

  const columns: Child[] = [
    ...nodes.map((node) => ({
      key: node.department.id,
      holds: holdsBelow(node, openId),
      draw: (width: number) => <DepartmentNode node={node} width={width} departments={departments} folded={folded} onFold={fold} onAsk={setOpen} drawn={drawn} />,
    })),
    ...(loose.length > 0
      ? [
          {
            key: "loose",
            holds: looseHolds,
            draw: () => (
              <section className="org-node org-loose" aria-label={head ? "Без группы" : "Без отдела"} data-testid="org-loose">
                <header className="org-node-head">
                  <div className="org-node-title">
                    <h3 className="org-node-name">{head ? "Без группы" : "Без отдела"}</h3>
                    <span className="org-node-count nums">
                      {counted(loose.length, PEOPLE)} <span className="text-muted">· {head ? "подчиняются вам" : "подчиняются директору"}</span>
                    </span>
                  </div>
                </header>
                <div className="org-people" role="list" aria-label={head ? "Люди без группы" : "Люди без отдела"}>
                  {loose.map((person) => (
                    <PersonDot
                      key={person.id}
                      person={person}
                      state={stateOf(person)}
                      faded={faded(person)}
                      chosen={chosenId === person.id}
                      open={openId === person.id}
                      onOpen={() => onOpen(person.id)}
                      onCard={() => onCard(person.id)}
                    />
                  ))}
                </div>
              </section>
            ),
          },
        ]
      : []),
  ];

  return (
    <div
      className="org"
      data-testid="desk-team-structure"
      onContextMenu={(event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row-key]")?.dataset.rowKey;
        if (id) onMenu(id, event);
      }}
    >
      <div className="org-tools">
        <p className="org-top-facts nums" data-testid="org-facts">
          {counted(team, PEOPLE)} ·{" "}
          {head ? (shaped.length === 0 ? "групп нет" : counted(shaped.length, GROUPS)) : departments.length === 0 ? "отделов нет" : counted(departments.length, DEPARTMENTS)}
          {vacant > 0 ? <span className="org-warn"> · {vacant} без руководителя</span> : null}
        </p>
        <div className="org-top-moves">
          {folding ? (
            <Button size="sm" variant="ghost" onClick={() => setFolded(allShut ? new Set() : new Set(shaped.map((d) => d.id)))} data-testid="org-fold-all">
              {allShut ? <ChevronsUpDown size={16} aria-hidden /> : <ChevronsDownUp size={16} aria-hidden />}
              {allShut ? "Развернуть все" : "Свернуть все"}
            </Button>
          ) : null}
          {canManage ? (
            <Button size="sm" variant="secondary" onClick={newOne} data-testid="org-new">
              <Plus size={16} aria-hidden />
              {head ? "Новая группа" : "Новый отдел"}
            </Button>
          ) : null}
        </div>
      </div>

      {failed ? (
        <p className="org-note" data-testid="org-failed">
          Отделы не загрузились — люди показаны без них. Обновите страницу, когда связь вернётся.
        </p>
      ) : head ? (
        shaped.length === 0 ? (
          <p className="org-note" data-testid="org-none">
            Групп пока нет. Группа — часть вашего отдела со своим руководителем: он выдаёт задачи её людям, а вы видите их работу.{" "}
            <button type="button" className="org-link" onClick={newOne}>
              Создать первую группу
            </button>
          </p>
        ) : null
      ) : departments.length === 0 ? (
        <p className="org-note" data-testid="org-none">
          Отделов пока нет. Отдел объединяет людей руководителя: он выдаёт им задачи и принимает их работу, а директора тревожат только его собственные задачи.
          {canManage ? (
            <>
              {" "}
              <button type="button" className="org-link" onClick={() => setOpen({ kind: "ask", ask: { kind: "new", parentId: null } })}>
                Создать первый отдел
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      <div ref={top} className="org-apex">
        <section className="org-top" aria-label={head ? "Руководитель" : "Директор и секретарь"} data-testid="org-top">
          {tops.length === 0 ? (
            <span className="org-top-name">{head ? head.department.name : "Директор"}</span>
          ) : (
            tops.map((person) => (
              <button
                key={person.id}
                type="button"
                className="org-head org-top-person"
                data-row-key={person.id}
                data-chosen={chosenId === person.id ? "" : undefined}
                data-open={openId === person.id ? "" : undefined}
                aria-pressed={openId === person.id}
                title={head ? `${person.full_name} · руководитель «${head.department.name}»` : `${person.full_name} · ${topRole(person)}`}
                onClick={() => onOpen(person.id)}
                onDoubleClick={() => onCard(person.id)}
                data-testid="org-director"
              >
                <Morph part="face" id={person.id} off={openId === person.id}>
                  <TileFace person={person} size={40} state={stateOf(person)} />
                </Morph>
                <span className="flex min-w-0 flex-col items-start">
                  <span className="org-top-name">{person.full_name}</span>
                  <span className="org-head-role">{head ? `руководитель «${head.department.name}»` : topRole(person)}</span>
                </span>
              </button>
            ))
          )}
        </section>
        {topOpen && card && openId ? (
          <CardSlot openId={openId} scope={top}>
            {card}
          </CardSlot>
        ) : null}
      </div>

      <Pyramid items={columns} card={card} openId={openId} stem={24} testId="org-root" />

      {open?.kind === "ask" ? <DepartmentDialog ask={open.ask} people={people} departments={departments} actions={actions} onClose={() => setOpen(null)} head={head} /> : null}
      {open?.kind === "delete" ? <DeleteDepartmentDialog department={open.department} people={people} departments={departments} actions={actions} onClose={() => setOpen(null)} head={head} /> : null}
      {open?.kind === "join" ? <JoinDialog department={open.department} people={people} departments={departments} actions={actions} onClose={() => setOpen(null)} head={head} /> : null}
    </div>
  );
}
