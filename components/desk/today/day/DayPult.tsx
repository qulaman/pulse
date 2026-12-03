"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, CircleHelp, Clock, CloudOff, ConciergeBell, LoaderCircle, Siren, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";

import { useCancelErrand } from "@/components/desk/errands/cancel";
import { SCENE_ICON, SCENE_INK } from "@/components/desk/errands/look";
import { isAlarmErrand } from "@/components/desk/errands/pult";
import { ALARM_HOLD_MS, isAlarmAction, isDndAction, useDeskAsk, useHold } from "@/components/desk/errands/useAsk";
import { cancelWord } from "@/components/desk/errands/words";
import { useHeldCodes } from "@/components/desk/today/home/ask";
import { Mark as SheetMark } from "@/components/desk/today/home/look";
import { BlockNote, Quiet, RowsBone } from "@/components/desk/today/home/parts";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { hmAt } from "@/lib/datetime/calendar";
import { asksDirector, GRACE_MS, myErrandsOf } from "@/lib/desk/home";
import { loadStateOf, worstLoad } from "@/lib/desk/tasks";
import { orderFor } from "@/lib/errands/habits";
import { useErrandLink } from "@/lib/errands/mutations";
import { cancelAsked, usePendingErrands, type PendingErrand } from "@/lib/errands/pending";
import { errandKeys, useErrandReceipt, useErrands, useSecretaries, useSecretaryActions, waitedFor, type Errand, type SecretaryPerson } from "@/lib/errands/queries";
import { absenceLine, atLine, etaLeftMin, isAway, isYesNo, sceneOf, sceneOfAction, untilLine, type DeskScene } from "@/lib/errands/scene";
import { shortName } from "@/lib/people/names";
import type { SecretaryAction } from "@/lib/settings";
import type { Me } from "@/lib/tasks/queries";
import { receiptLine } from "@/lib/tasks/receipts";
import { flyInto } from "@/lib/ui/flyAway";
import { useNow } from "@/lib/useNow";

import { Bar, Card, Head, INK, LiveDot, Person } from "./kit";
import { MOVE, ROW_FROM, ROW_IN, ROW_OUT, SWAP_FROM, SWAP_IN, SWAP_OUT } from "./motion";

/*
 * «Заявки» on «Сегодня» as a keypad (D-196, tiles D-250, requests on their keys D-251): every
 * request of the company's catalogue a rounded square as tall as the card, in the order of the
 * director's habits — its sign in the middle, its name at the bottom. A press is held five seconds
 * with «Отменить» in the toast (the window runs out along the tile's border); when it goes, the
 * tile says «Отправлено», and from then on the request lives on its own key, in the place of the
 * key's note: «ждёт» with the push's receipt (principle 8), «несёт Сауле · ~3 мин» with the way to
 * the promised time filling the tile's border, «готово» with a check for a few seconds; a «×» in
 * the tile's corner takes it back. So the card never grows while keys are at work: under the
 * field stand only the lines no key can carry — a request in the director's own words, the
 * secretary's question with «Да / Нет», the alarm with «Ложная тревога», a request that waits for
 * the network; a request in words flies from the field into its line. «Охрана» closes the row — a
 * red tile set apart, sent by a hold of two seconds that runs a fuse along its border; while an
 * alarm is up it says so and cannot go again. The ask itself is the one of «Заявки» (useDeskAsk).
 */

/** The sign of a request: the scene's icon in its ink (one map with «Заявки», D-174); a request of the company's own keeps its emoji. */
export function ActionSign({ action }: { action: SecretaryAction }) {
  const scene = sceneOfAction(action);
  if (scene === "other" && action.icon) {
    return (
      <span aria-hidden className="self-center text-[13px] leading-none">
        {action.icon}
      </span>
    );
  }
  return <SheetMark icon={SCENE_ICON[scene]} ink={SCENE_INK[scene] ?? "ok"} size={15} />;
}

/** How many lines stand under the field before «…ещё N»: the card keeps its height in the band. */
const LINES = 2;
/** The tiles the bones draw while the catalogue lands. */
const BONES = [0, 1, 2, 3, 4, 5];
/** Where the catalogue is set: «Секретарь → Кнопки» (D-197). */
const CATALOGUE_HREF = "/desk/errands?view=buttons";
/** How long a key says «Отправлено» once its request has gone. */
const SENT_FLASH_MS = 1_300;
/** How long a key says «готово» once the secretary has done its request. */
const DONE_MS = 5_000;
/** A line older than this when it shows was not asked here just now (kept from a reload): nothing flies. */
const FRESH_MS = 2_000;
/** The longest a landed request keeps its «отправляю…» line while the list brings its row. */
const LANDING_MS = 4_000;
/** The code of a request in the director's own words (freeAction). */
const FREE = "free";
/** The keys have come up once in this tab (their wave plays on the first showing only, D-196). */
let padShown = false;

const NO_ACTIONS: SecretaryAction[] = [];
const NO_ERRANDS: Errand[] = [];
const NO_PEOPLE: SecretaryPerson[] = [];
const NO_PENDING: readonly PendingErrand[] = [];
const NO_LOADS: readonly KeyLoad[] = [];
const NO_FINISHED: readonly Finished[] = [];
/** Scenes the secretary carries to the director: «несёт Сауле»; anything else is «взято · Сауле» (no gender in it). */
const BRINGS: ReadonlySet<DeskScene> = new Set<DeskScene>(["coffee", "tea", "water", "lunch", "print", "courier"]);

const sceneInk = (scene: DeskScene): string =>
  scene === "security" ? INK.pencil : scene === "dnd" ? INK.violet : scene === "coffee" || scene === "tea" ? INK.gold : INK.ok;

/** Who has a request in hand, in words with no gender in them: «держит Сауле», «несёт Сауле», «взято · Сауле». */
const doingOf = (scene: DeskScene, who: string): string => (scene === "dnd" ? `держит ${who}` : BRINGS.has(scene) ? `несёт ${who}` : `взято · ${who}`);

/** A request a key carries: one on its way from this computer, or one of the director's live requests. */
type KeyLoad = { kind: "going"; at: number; row: PendingErrand } | { kind: "errand"; at: number; errand: Errand };
/** A request of a key the secretary has just done: its key says «готово» for a few seconds. */
type Finished = { id: string; code: string; result: string | null; who: string };

/** The scene's glyph, or the emoji of a request of the company's own. */
function Sign({ scene, icon, size, stroke = 2.25 }: { scene: DeskScene; icon: string | null | undefined; size: number; stroke?: number }) {
  if (scene === "other" && icon) {
    return (
      <span aria-hidden className="leading-none" style={{ fontSize: size }}>
        {icon}
      </span>
    );
  }
  const Glyph = SCENE_ICON[scene];
  return <Glyph size={size} strokeWidth={stroke} aria-hidden />;
}

/** «Сегодня» → «Заявки»: the secretary's keypad and the director's requests on their way. */
export function DayPult({ me, index }: { me: Me; index: number }) {
  const secretaries = useSecretaries();
  const errands = useErrands();
  const now = useNow(30_000);
  const people = secretaries.data ?? NO_PEOPLE;
  const there = people.length > 0;
  const load = loadStateOf(secretaries);
  const mine = useMemo(() => myErrandsOf(errands.data ?? NO_ERRANDS, me.userId), [errands.data, me.userId]);
  // a request of the director's nobody has taken yet: a still dot on the plate's corner until somebody does
  const waiting = there && mine.some((errand) => errand.status === "sent");

  return (
    <Card ink="ok" index={index} testId="home-secretary" className="day-pult">
      {/* the head's name is the way into «Заявки» */}
      <div data-testid="home-secretary-errands">
        <Head icon={ConciergeBell} sign="errands" title="Заявки" href="/desk/errands" corner={waiting ? "state" : null}>
          {there ? <Presence people={people} now={now} /> : null}
        </Head>
      </div>
      <BlockNote state={load} failed="Секретари не загрузились" now={now} onRetry={() => void secretaries.refetch()} />
      {load.kind === "loading" ? (
        <RowsBone rows={3} />
      ) : load.kind === "failed" && !there ? null : !there ? (
        <Quiet testId="home-secretary-none">
          Секретаря в компании нет — просьбы передать некому.{" "}
          <Link href="/desk/team" prefetch className="text-text underline-offset-2 hover:underline">
            Добавить в «Команде»
          </Link>
        </Quiet>
      ) : (
        <Desk mine={mine} now={now} />
      )}
    </Card>
  );
}

/** The secretary's circle with a still dot: green at the desk, orange stepped away. */
function Seat({ person, away }: { person: SecretaryPerson; away: boolean }) {
  return (
    <span className="day-pult-face">
      <Person id={person.id} name={person.full_name} size={20} />
      <LiveDot ink={away ? "warn" : "ok"} mode="state" />
    </span>
  );
}

/** Who is at the desk (D-99), in the head: the circle and «Сауле на месте»; all away — when the first is back, and that the request waits. */
function Presence({ people, now }: { people: readonly SecretaryPerson[]; now: Date }) {
  const absence = absenceLine(people, now);
  if (absence) {
    const back = [...people].sort((a, b) => (a.away_until ?? "").localeCompare(b.away_until ?? ""))[0];
    const at = hmAt(new Date(back.away_until as string));
    return (
      <p className="day-pult-who" title={`${absence} — просьба дождётся`} data-testid="home-secretary-away">
        <Seat person={back} away />
        <span className="day-pult-who-text inline-flex items-center gap-1" style={{ color: INK.warn }}>
          <Clock size={12} aria-hidden className="shrink-0" />
          <span className="truncate">
            {people.length === 1 ? `вернётся в ${at}` : `никого нет до ${at}`} · просьба дождётся
          </span>
        </span>
      </p>
    );
  }
  const here = people.filter((person) => !isAway(person, now));
  const away = people.filter((person) => isAway(person, now));
  const names = here.map((person) => shortName(person.full_name)).join(", ");
  const gone = away.map((person) => `${shortName(person.full_name)} ${untilLine(person.away_until as string)}`).join(", ");
  return (
    <p className="day-pult-who" title={[`${names} на месте`, ...away.map((person) => `${shortName(person.full_name)} не на месте ${untilLine(person.away_until as string)}`)].join(" · ")} data-testid="home-secretary-presence">
      <Seat person={here[0]} away={false} />
      <span className="day-pult-who-text day-muted">
        {names} на месте
        {gone ? <span className="day-faint"> · {gone}</span> : null}
      </span>
    </p>
  );
}

/** One line of the list: a request on its way from this computer, or one of the director's live requests. */
type Line = { kind: "pending"; key: string; row: PendingErrand } | { kind: "errand"; key: string; errand: Errand };

const errandLine = (errand: Errand): Line => ({ kind: "errand", key: errand.client_request_id ?? errand.id, errand });

function Desk({ mine, now }: { mine: readonly Errand[]; now: Date }) {
  const client = useQueryClient();
  const catalogue = useSecretaryActions();
  const errands = useErrands();
  const pending = usePendingErrands((state) => state.pending);
  // the ask of the desk, one with the keypad of «Заявки» (D-175): the window, the spans, the hold
  const asks = useDeskAsk();
  const held = useHeldCodes();
  const cancel = useCancelErrand();
  const actions = catalogue.data ?? NO_ACTIONS;
  const all = errands.data ?? NO_ERRANDS;
  // the order of this part of the day, decided once per part (D-106): a key never jumps under the mouse
  const ordered = useMemo(() => orderFor(actions, isAlarmAction), [actions]);
  const plain = useMemo(() => ordered.filter((action) => !isAlarmAction(action)), [ordered]);
  // the codes of the plain keys: a request of one of them lives on its key, not in a line
  const keyed = useMemo(() => new Set(plain.map((action) => action.code)), [plain]);
  const alarm = ordered.find(isAlarmAction) ?? null;
  const load = worstLoad([loadStateOf(catalogue), loadStateOf(errands)]);

  const keys = useRef(new Map<string, HTMLElement>());
  const icons = useRef(new Map<string, HTMLElement>());
  const field = useRef<HTMLDivElement>(null);
  const flown = useRef(new Set<string>());
  // the keys come up one after another once a tab: coming back to «Сегодня» finds them in place
  const [arrive] = useState(() => !padShown);
  useEffect(() => {
    padShown = true;
  }, []);

  // what came into the outbox and what left it since the last render
  const [seen, setSeen] = useState(pending);
  const [came, setCame] = useState(NO_PENDING);
  const [landing, setLanding] = useState(NO_PENDING);
  const [flash, setFlash] = useState<{ code: string; n: number } | null>(null);
  if (seen !== pending) {
    setSeen(pending);
    const fresh = pending.filter((row) => !seen.some((one) => one.id === row.id));
    const gone = seen.filter((row) => !pending.some((one) => one.id === row.id));
    setCame(fresh);
    // the window is over and the request is on its way: its key says so (kept without network — it did not go yet)
    const sent = fresh.find((row) => !row.waiting && row.code !== FREE);
    if (sent) setFlash((last) => ({ code: sent.code, n: (last?.n ?? 0) + 1 }));
    // a request that landed refreshes the lists at once: while that read runs, its line stays put, so
    // «отправляю…» turns into its row in place instead of folding and unfolding again
    if (gone.length > 0 && client.isFetching({ queryKey: errandKeys.list() }) > 0) {
      setLanding((list) => [...list.filter((row) => !gone.some((one) => one.id === row.id)), ...gone.map((row) => ({ ...row, waiting: false }))]);
    }
  }

  // a request of a key that left the live list as done since the last render: its key says «готово»
  const [known, setKnown] = useState(mine);
  const [finished, setFinished] = useState(NO_FINISHED);
  if (known !== mine) {
    setKnown(mine);
    const done = known.flatMap((was): Finished[] => {
      if (!keyed.has(was.kind) || mine.some((one) => one.id === was.id)) return [];
      const row = all.find((one) => one.id === was.id);
      return row?.status === "done" ? [{ id: row.id, code: row.kind, result: row.result, who: shortName(row.claimed?.full_name ?? "") }] : [];
    });
    if (done.length > 0) setFinished((list) => [...list.filter((one) => !done.some((two) => two.id === one.id)), ...done]);
  }

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), SENT_FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  // each «готово» has its own five seconds: another key that finishes meanwhile does not restart them
  const doneTimers = useRef(new Map<string, number>());
  useEffect(() => {
    for (const one of finished) {
      if (doneTimers.current.has(one.id)) continue;
      const timer = window.setTimeout(() => {
        doneTimers.current.delete(one.id);
        setFinished((list) => list.filter((two) => two.id !== one.id));
      }, DONE_MS);
      doneTimers.current.set(one.id, timer);
    }
  }, [finished]);
  useEffect(() => {
    const timers = doneTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);
  useEffect(() => {
    if (landing.length === 0) return;
    const timer = window.setTimeout(() => setLanding(NO_PENDING), LANDING_MS);
    return () => clearTimeout(timer);
  }, [landing]);
  // the copy of the field (or of a key whose request waits for the network) flies into the new
  // line's sign; the line is already there. A request of a key with the network has no line: its
  // tile answers itself
  useLayoutEffect(() => {
    for (const row of came) {
      if (flown.current.has(row.id)) continue;
      flown.current.add(row.id);
      if (Date.now() - row.at > FRESH_MS) continue;
      const from = row.code === FREE ? field.current : (keys.current.get(row.code) ?? null);
      const icon = icons.current.get(row.id);
      if (!from || !icon) continue;
      flyInto(from, icon, {
        duration: 440,
        lifted: false,
        onLand: () => void icon.animate([{ transform: "scale(0.6)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" }),
      });
    }
  }, [came]);

  // the key minted at the press is the row's client_request_id: a line on its way and its row are one line
  const asked = useMemo(() => new Set(all.flatMap((errand) => (errand.client_request_id ? [errand.client_request_id] : []))), [all]);
  const going = [...landing.filter((row) => !pending.some((one) => one.id === row.id)), ...pending]
    .filter((row) => !asked.has(row.id))
    .sort((a, b) => a.at - b.at);
  // a request of a plain key lives on its key — unless the secretary asks the director about it or
  // it is an alarm: those wait for his word in a line; so does a request still waiting for the network
  const onKey = (errand: Errand) => keyed.has(errand.kind) && !asksDirector(errand) && !isAlarmErrand(errand, actions);
  const loads = new Map<string, KeyLoad[]>();
  const carry = (code: string, item: KeyLoad) => loads.set(code, [...(loads.get(code) ?? []), item]);
  for (const row of going) if (!row.waiting && keyed.has(row.code)) carry(row.code, { kind: "going", at: row.at, row });
  for (const errand of mine) if (onKey(errand)) carry(errand.kind, { kind: "errand", at: new Date(errand.created_at).getTime(), errand });
  // a key shows its newest request; the older ones it counts
  for (const list of loads.values()) list.sort((a, b) => b.at - a.at);
  const told = mine.filter((errand) => !onKey(errand));
  // the lines: the secretary's questions, what nobody has taken, what is on its way from here, what
  // is in hand — a request that lands becomes the newest of «nobody has taken», where its line stands
  const lines: Line[] = [
    ...told.filter((errand) => asksDirector(errand)).map(errandLine),
    ...told.filter((errand) => !asksDirector(errand) && errand.status === "sent").map(errandLine),
    ...going.filter((row) => row.waiting || !keyed.has(row.code)).map((row): Line => ({ kind: "pending", key: row.id, row })),
    ...told.filter((errand) => !asksDirector(errand) && errand.status !== "sent").map(errandLine),
  ];
  // two of them stand under the field, in that order. A request on its way always has its line —
  // a copy flies into it and «Отменить» is there; then what waits for the director's word (the
  // secretary's question, the alarm with its «Ложная тревога»), then the newest; the rest, with
  // the older requests of a key that carries more than one, are «…ещё N» in «Заявках»
  const onWay = lines.filter((line) => line.kind === "pending").length;
  const kept = new Set(
    [...lines]
      .sort((a, b) => rankOf(b) - rankOf(a) || askedAt(b) - askedAt(a))
      .slice(0, Math.max(LINES, onWay))
      .map((line) => line.key),
  );
  const shownLines = lines.filter((line) => kept.has(line.key));
  const older = [...loads.values()].reduce((sum, list) => sum + list.length - 1, 0);
  const more = lines.length - shownLines.length + older;
  const moreLink =
    more > 0 ? (
      <Link href="/desk/errands" prefetch className="day-pult-more desk-focus" data-testid="home-secretary-more">
        …ещё {more} — в «Заявках»
      </Link>
    ) : null;
  // how many tiles the keypad lays out (the bones while the catalogue lands): one row, or two
  const tiles = catalogue.isPending ? BONES.length : plain.length + (alarm ? 1 : 0);
  const bare = !catalogue.isPending && tiles === 0;

  // an alarm up anywhere in the company (as «Заявки» count it), or one on its way from here: «Охрана» waits
  const alarmErrand = all.find((errand) => isAlarmErrand(errand, actions)) ?? null;
  // …and one that has just landed, until the list brings its row: the bar never wakes in between
  const alarmGoing = alarm ? ([...pending, ...landing].find((row) => row.code === alarm.code && !asked.has(row.id)) ?? null) : null;
  const alarmHint = alarmErrand
    ? alarmErrand.status === "accepted"
      ? `взято · ${shortName(alarmErrand.claimed?.full_name ?? "") || "секретарь"}`
      : "ещё никто не взял"
    : alarmGoing?.waiting
      ? "ждёт связи"
      : "отправляю…";

  return (
    <>
      <BlockNote
        state={load}
        failed={catalogue.data === undefined ? "Кнопки секретаря не загрузились" : "Заявки не загрузились"}
        now={now}
        onRetry={() => {
          void catalogue.refetch();
          void errands.refetch();
        }}
      />
      {/* the keys and the field with its lines: one under another in the band, side by side in a strip */}
      <div className="day-pult-body" data-bare={bare ? "" : undefined} style={{ "--keys": Math.max(1, tiles), "--keys-half": Math.max(1, Math.ceil(tiles / 2)), "--key-apart": alarm && !catalogue.isPending ? "8px" : "0px" } as CSSProperties}>
        <div className="day-pult-keys">
          {catalogue.isPending ? (
            <SkeletonGroup className="day-pad">
              {BONES.map((slot) => (
                <span key={slot} className="day-key-bone">
                  <i />
                  <Bone w={48} h={10} />
                </span>
              ))}
            </SkeletonGroup>
          ) : catalogue.data === undefined ? null : actions.length === 0 ? (
            <Quiet testId="home-secretary-empty">
              Кнопок у секретаря пока нет —{" "}
              <Link href={CATALOGUE_HREF} prefetch className="text-text underline-offset-2 hover:underline">
                задать в «Секретаре»
              </Link>
            </Quiet>
          ) : (
            // the tiles in one row (two when a row would squeeze them), «Охрана» the last — red, apart, sent by a hold
            <div className="day-pad" data-arrive={arrive ? "" : undefined} role="group" aria-label="Просьбы секретарю" data-testid="home-secretary-catalogue">
              {plain.map((action, place) => (
                <PadKey
                  key={action.code}
                  action={action}
                  place={place}
                  loads={loads.get(action.code) ?? NO_LOADS}
                  // the door stays closed whatever else was asked of its key since: any accepted «Не беспокоить» whose time is not out
                  holding={isDndAction(action) ? (mine.find((errand) => errand.kind === action.code && errand.status === "accepted" && (!errand.until_at || new Date(errand.until_at).getTime() > now.getTime())) ?? null) : null}
                  held={held.includes(action.code)}
                  sent={flash?.code === action.code}
                  done={finished.filter((one) => one.code === action.code).pop() ?? null}
                  usual={isDndAction(action) ? null : asks.usual(action.code)}
                  now={now}
                  onPress={(anchor) => asks.press(action, anchor)}
                  onCancel={cancel}
                  tileRef={(node) => {
                    if (node) keys.current.set(action.code, node);
                    else keys.current.delete(action.code);
                  }}
                />
              ))}
              {alarm ? <AlarmKey action={alarm} place={plain.length} live={Boolean(alarmErrand || alarmGoing)} hint={alarmHint} onSend={() => asks.alarm(alarm)} /> : null}
            </div>
          )}
        </div>
        <div className="day-pult-side" data-lines={shownLines.length > 0 ? "" : undefined}>
          {/* with no lines «…ещё N» stands beside the field (under it in a strip): the card keeps its height */}
          <div className="day-pult-ask">
            <AskField boxRef={field} onSend={asks.own} />
            {shownLines.length === 0 ? moreLink : null}
          </div>
          {/* a strip with nothing under the field shows how to ask in words (the field's own tip) */}
          {shownLines.length === 0 && more === 0 ? <p className="day-pult-hint">Например: принеси воду в переговорную</p> : null}
          {/* a line that comes is placed at once and fades in; the lines under it slide, nothing grows */}
          <ul className="day-list day-pult-lines">
            <AnimatePresence initial={false} mode="popLayout">
              {shownLines.map((line) => (
                <motion.li key={line.key} layout="position" initial={ROW_FROM} animate={ROW_IN} exit={ROW_OUT} transition={MOVE}>
                  <PultLine
                    line={line}
                    actions={actions}
                    now={now}
                    iconRef={(node) => {
                      if (node) icons.current.set(line.key, node);
                      else icons.current.delete(line.key);
                    }}
                  />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {shownLines.length > 0 && moreLink ? (
            <motion.div layout="position" transition={MOVE} className="flex">
              {moreLink}
            </motion.div>
          ) : null}
        </div>
      </div>
      {asks.menu}
    </>
  );
}

/** When a line was asked: a press on its way by its moment, a request by its row. */
function askedAt(line: Line): number {
  return line.kind === "pending" ? line.row.at : new Date(line.errand.created_at).getTime();
}

/**
 * Which lines keep their place under the field: a request on its way first, then a line that waits
 * for the director's own word (the secretary's question, the alarm), then the rest by time.
 */
function rankOf(line: Line): number {
  if (line.kind === "pending") return 2;
  return asksDirector(line.errand) || line.errand.urgent ? 1 : 0;
}

/**
 * A tile's border as one stroke, from its top-left corner clockwise (pathLength 100): the window of
 * a press that runs out, the way to a promised time that fills in, the fuse of «Охрана» that burns
 * in. The rect takes the tile's size from CSS.
 */
function Edge({ className, style }: { className: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden className={className} style={style}>
      <rect rx="11" pathLength={100} />
    </svg>
  );
}

/** A short line where a key's note stands, in its ink; `short` is what a narrow tile says instead. */
type Say = { text: ReactNode; short?: string; ink?: string };

/** «не открывал с 9:14» → «не открывал»: a narrow tile keeps the receipt's word, its time goes to the hint. */
const clockless = (text: string): string => text.replace(/\s+(?:с\s+)?(?:\S+\s+)?\d.*$/, "");

/**
 * A key of the keypad and the request it carries (D-251). Calm — its sign, its name, the usual
 * note; a press — the five seconds running out along its border, then «Отправлено»; then the
 * newest of its requests in at most two short lines where the note stands: «ждёт» with the push's
 * receipt, «несёт Сауле» with the time left while the promised time fills its border (in the warn
 * ink once late), «готово» with a check for a few seconds. A second request of the same key is
 * counted in its corner («×2»). The «×» in the other corner takes the shown request back, as the
 * line's «Отменить» does: on hover or focus, an urgent one always in sight and red. A press asks
 * again, as on a calm key; «Не беспокоить» asks for how long.
 */
function PadKey({
  action,
  place,
  loads,
  holding,
  held,
  sent,
  done,
  usual,
  now,
  onPress,
  onCancel,
  tileRef,
}: {
  action: SecretaryAction;
  place: number;
  loads: readonly KeyLoad[];
  /** «Не беспокоить» the secretary holds now: the key says the door is closed, whatever its newest request is */
  holding: Errand | null;
  held: boolean;
  sent: boolean;
  done: Finished | null;
  usual: string | null;
  now: Date;
  onPress: (anchor: HTMLElement) => void;
  onCancel: (errand: Errand) => void;
  tileRef: (node: HTMLSpanElement | null) => void;
}) {
  const scene = sceneOfAction(action);
  const dnd = isDndAction(action);
  const top = loads[0] ?? null;
  const errand = top?.kind === "errand" ? top.errand : null;
  const receiptQuery = useErrandReceipt(errand?.id ?? null, errand?.status === "sent");
  const receipt = errand?.status === "sent" ? receiptLine(receiptQuery.data, now) : null;
  const who = shortName(errand?.claimed?.full_name ?? "") || "секретарь";
  const left = etaLeftMin(errand, now);
  const late = left !== null && left < -1;
  // the director's door is closed while the secretary holds his «Не беспокоить» and its time is not out
  const door = dnd && holding !== null;
  const until = door && holding?.until_at ? untilLine(holding.until_at) : null;
  // a flash outweighs the request, the request outweighs the calm key; «готово» shows only on a key
  // with nothing else alive — another request of the same key keeps its words and its «×»
  const state = held ? "held" : sent ? "sent" : done && !top ? "done" : door ? "on" : undefined;
  const live = state || !top ? undefined : top.kind === "going" ? "going" : top.errand.status === "sent" ? "wait" : "carry";

  const subject = errand ?? (top?.kind === "going" ? top.row : null);
  const { head, tail } = subject ? wordsOf(subject.label, subject.note) : { head: action.label, tail: null };
  const what = `${head}${tail ? ` · ${tail}` : ""}`;
  const due = errand?.due_at ? atLine(errand.due_at, now) : null;
  const ago = errand ? waitedFor(errand, now) : null;
  const doing = doingOf(scene, who);
  const eta = left === null ? null : left > 0 ? `~${left} мин` : late ? `опаздывает ${-left} мин` : "вот-вот";
  const cancelable = errand !== null && state !== "held" && state !== "sent" && state !== "done";
  const count = loads.length;
  const again = dnd ? "нажмите, чтобы выбрать новый срок" : "нажмите — попросить ещё раз";
  const tails = [
    ago ? (ago === "только что" ? "попросили только что" : `попросили ${ago} назад`) : null,
    count > 1 ? `в пути ${count}: здесь последняя, остальные — в «Заявках»` : null,
    cancelable ? `${cancelWord(errand)}: × в углу` : null,
    again,
  ];

  let say: (Say | null)[];
  let title: string;
  if (state === "held") {
    say = [{ text: "уйдёт через 5 с" }];
    title = "Уйдёт через 5 с — «Отменить» в подсказке внизу";
  } else if (state === "sent") {
    say = [];
    title = "Отправлено";
  } else if (state === "done") {
    say = [{ text: "готово", ink: "var(--ok-deep)" }, done?.result ? { text: done.result, ink: INK.muted } : null];
    title = `«${action.label}» — готово${done?.result ? `: ${done.result}` : ""}${done?.who ? ` · ${done.who}` : ""}`;
  } else if (state === "on") {
    say = [{ text: until ?? "дверь закрыта", ink: INK.violet }];
    title = [`Дверь закрыта${until ? ` ${until}` : ""} · ${doing}`, ...tails].filter(Boolean).join(" · ");
  } else if (live === "going") {
    say = [{ text: "отправляю…", ink: INK.muted }];
    title = `${what} — отправляю…`;
  } else if (live === "wait") {
    say = [
      {
        text: (
          <>
            {/* nobody has it yet: a still dot, never a ring */}
            <LiveDot ink="sky" mode="state" />
            ждёт
          </>
        ),
        ink: INK.muted,
      },
      due ? { text: due, ink: INK.muted } : receipt ? { text: receipt.text, short: clockless(receipt.text), ink: receipt.tone === "warn" ? INK.warn : INK.muted } : null,
    ];
    title = [`${what}${due ? ` · ${due}` : ""} — ждёт, никто не взял${receipt ? ` · ${receipt.text}` : ""}`, ...tails].filter(Boolean).join(" · ");
  } else if (live === "carry") {
    say = [
      { text: doing, ink: INK.ok },
      eta ? { text: eta, short: late && left !== null ? `+${-left} мин` : undefined, ink: late ? INK.warn : INK.ok } : due ? { text: due, ink: INK.muted } : null,
    ];
    title = [`${what} — ${doing}${left === null ? "" : left > 0 ? `, будет через ${left} мин` : late ? `, опаздывает на ${-left} мин` : ", вот-вот"}`, ...tails].filter(Boolean).join(" · ");
  } else {
    say = [dnd ? { text: "на сколько?" } : usual ? { text: usual } : null];
    title = dnd ? "Выбрать, на сколько" : `Уйдёт через 5 с — успеете отменить${usual ? ` · как обычно: ${usual}` : ""}`;
  }
  const notes = say.filter((line): line is Say => line !== null);

  // the way to the promised time, from the moment the request was taken: it fills the tile's border
  let share: number | null = null;
  if (live === "carry" && errand?.eta_at) {
    const start = new Date(errand.accepted_at ?? errand.created_at).getTime();
    const span = Math.max(60_000, new Date(errand.eta_at).getTime() - start);
    share = Math.min(1, Math.max(0, (now.getTime() - start) / span));
  }
  const ok = state === "sent" || state === "done";

  return (
    <div className="day-key" data-state={state} data-live={live} data-late={live === "carry" && late ? "" : undefined} style={{ "--i": place } as CSSProperties}>
      <button
        type="button"
        className="day-key-btn desk-focus"
        onClick={(event) => onPress(event.currentTarget)}
        title={title}
        aria-haspopup={dnd ? "menu" : undefined}
        data-testid="home-secretary-ask"
        data-code={action.code}
      >
        {/* the tile itself: what lifts under the hand and what flies into a line */}
        <span ref={tileRef} className="day-key-tile" style={{ "--tone": ok ? INK.ok : sceneInk(scene) } as CSSProperties}>
          <span className="day-key-icon">{ok ? <Check size={40} strokeWidth={2} aria-hidden /> : <Sign scene={scene} icon={action.icon} size={40} stroke={1.75} />}</span>
          {/* the name keeps its place over one, two or no lines of the request's state; the lines change in place */}
          <span className="day-key-words" data-notes={notes.length > 0 ? notes.length : undefined}>
            <span className="day-key-word">{state === "sent" ? "Отправлено" : action.label}</span>
            <AnimatePresence initial={false}>
              {notes.length > 0 ? (
                <motion.span key={`${state ?? live ?? "calm"}${late ? "-late" : ""}`} className="day-key-say" initial={SWAP_FROM} animate={SWAP_IN} exit={SWAP_OUT}>
                  {notes.map((note, index) => (
                    <span key={index} className="day-key-note" style={note.ink ? { color: note.ink } : undefined}>
                      {note.short ? (
                        <>
                          <span className="day-key-long">{note.text}</span>
                          <span className="day-key-short">{note.short}</span>
                        </>
                      ) : (
                        note.text
                      )}
                    </span>
                  ))}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </span>
          {count > 1 ? (
            <span className="day-key-count">
              <span aria-hidden>×{count}</span>
              <span className="sr-only">, в пути: {count}</span>
            </span>
          ) : null}
          {/* the five seconds running out along the tile's border */}
          {state === "held" ? <Edge className="day-key-window" style={{ "--window": `${GRACE_MS}ms` } as CSSProperties} /> : null}
          {share !== null ? <Edge className="day-key-eta" style={{ "--eta": share } as CSSProperties} /> : null}
        </span>
      </button>
      {cancelable ? (
        <button
          type="button"
          className="day-key-x desk-focus"
          data-urgent={errand.urgent ? "" : undefined}
          onClick={() => onCancel(errand)}
          title={cancelWord(errand)}
          aria-label={errand.urgent ? `Ложная тревога — «${action.label}»` : `Отменить просьбу «${action.label}»`}
          data-testid="home-secretary-cancel"
        >
          <X size={12} strokeWidth={2.5} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/**
 * «Охрана» (D-99): the last tile of the row, set apart, red through; sent by a hold of two seconds
 * that runs a fuse along its border; a click or a key alone only says how. While an alarm is up it
 * stays lit, says so and is off — never a second alarm.
 */
function AlarmKey({ action, place, live, hint, onSend }: { action: SecretaryAction; place: number; live: boolean; hint: string; onSend: () => void }) {
  const { holding, handlers } = useHold(onSend, action.label, ALARM_HOLD_MS, live);
  return (
    <button
      type="button"
      className="day-key day-sos desk-focus"
      {...(live ? {} : handlers)}
      disabled={live}
      title={live ? "Охрана уже вызвана — отменить: «Ложная тревога» в её строке" : "Удержите 2 секунды — уйдёт сразу"}
      aria-label={live ? `${action.label}: уже вызвана` : `${action.label}: удержите две секунды, чтобы отправить`}
      data-holding={holding ? "" : undefined}
      data-gone={live ? "" : undefined}
      style={{ "--hold": `${ALARM_HOLD_MS}ms`, "--i": place } as CSSProperties}
      data-testid="home-secretary-alarm"
    >
      <span className="day-key-tile day-sos-tile">
        <span className="day-key-icon day-sos-siren">
          <Siren size={40} strokeWidth={1.75} aria-hidden />
        </span>
        <span className="day-key-words" data-notes={1}>
          <span className="day-key-word">{live ? "Охрана вызвана" : holding ? "Держите…" : action.label}</span>
          <span className="day-key-say">
            <span className="day-key-note">{live ? hint : "удерживайте 2 с"}</span>
          </span>
        </span>
        <Edge className="day-sos-fuse" />
      </span>
    </button>
  );
}

/** «Своими словами» (D-99): the request typed in the director's words; the send sits in the field and wakes when there are words. */
function AskField({ onSend, boxRef }: { onSend: (words: string) => void; boxRef: Ref<HTMLDivElement> }) {
  const [text, setText] = useState("");
  const ready = text.trim().length > 0;
  const send = () => {
    const words = text.trim();
    if (!words) return;
    onSend(words);
    setText("");
  };
  return (
    <div ref={boxRef} className="day-ask" data-ready={ready ? "" : undefined}>
      <input
        className="day-ask-input"
        placeholder="Своими словами…"
        title="Например: принеси воду в переговорную — уйдёт через 5 с, успеете отменить"
        aria-label="Просьба секретарю своими словами"
        value={text}
        maxLength={300}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            send();
          }
        }}
        data-testid="home-secretary-words"
      />
      <button type="button" className="day-ask-send desk-focus" disabled={!ready} onClick={send} aria-label="Попросить" title="Попросить" data-testid="home-secretary-words-send">
        <ArrowUp size={16} aria-hidden />
      </button>
    </div>
  );
}

/** «Принеси воду в переговорную» asked in words: the label is its first words — the words alone then. */
function wordsOf(label: string, note: string | null | undefined): { head: string; tail: string | null } {
  const words = note && note !== label ? note : null;
  if (words && words.toLowerCase().startsWith(label.toLowerCase())) return { head: words, tail: null };
  return { head: label, tail: words };
}

/**
 * One line — a request no key carries: how long it waits in the margin; the scene's sign, what,
 * and where it stands — words that change in place. A line on its way from here says «отправляю…»
 * (or «ждёт связи» with «Отменить»); one of the director's live requests opens in «Заявки», shows
 * who took it and the way to the promised time, the secretary's question with «Да / Нет»,
 * «Отменить» on hover (an alarm's «Ложная тревога» always).
 */
function PultLine({ line, actions, now, iconRef }: { line: Line; actions: readonly SecretaryAction[]; now: Date; iconRef: (node: HTMLSpanElement | null) => void }) {
  const cancel = useCancelErrand();
  const link = useErrandLink();
  const errand = line.kind === "errand" ? line.errand : null;
  const row = line.kind === "pending" ? line.row : null;
  const receiptQuery = useErrandReceipt(errand?.id ?? null, errand?.status === "sent");

  const kind = errand ? errand.kind : (row?.code ?? FREE);
  const label = errand ? errand.label : (row?.label ?? "");
  const scene = sceneOf({ kind, label }, actions);
  const icon = row ? row.icon : actions.find((action) => action.code === kind)?.icon;
  const { head, tail } = wordsOf(label, errand ? errand.note : row?.note);
  const dueAt = errand ? errand.due_at : (row?.dueAt ?? null);
  const untilAt = errand?.until_at ?? null;
  const ago = errand ? waitedFor(errand, now) : "сейчас";
  const asks = errand ? asksDirector(errand) : false;
  const who = shortName(errand?.claimed?.full_name ?? "") || "секретарь";
  const busy = Boolean(errand) && link.isPending && link.variables?.id === errand?.id;
  const receipt = errand?.status === "sent" ? receiptLine(receiptQuery.data, now) : null;

  let stateKey: string;
  let state: ReactNode;
  let eta: ReactNode = null;
  if (row) {
    stateKey = row.waiting ? "waiting" : "going";
    state = row.waiting ? (
      <>
        <CloudOff size={12} aria-hidden className="shrink-0" style={{ color: INK.warn }} />
        <span className="truncate" style={{ color: INK.warn }}>
          ждёт связи — уйдёт сама
        </span>
      </>
    ) : (
      <>
        <LoaderCircle size={12} aria-hidden className="desk-spin day-muted shrink-0" />
        <span className="day-muted">отправляю…</span>
      </>
    );
  } else if (errand && asks) {
    stateKey = "ask";
    state = (
      <>
        <CircleHelp size={12} aria-hidden className="shrink-0" style={{ color: INK.violet }} />
        <span className="truncate" style={{ color: INK.violet }} title={`${who} спрашивает: ${errand.question}`}>
          вопрос: {errand.question}
        </span>
      </>
    );
  } else if (errand?.status === "accepted") {
    stateKey = "accepted";
    const left = etaLeftMin(errand, now);
    const late = left !== null && left < -1;
    const doing = doingOf(scene, who);
    state = (
      <>
        {/* in hand is a state, not news: a still dot */}
        <LiveDot ink="ok" mode="state" />
        <span className="truncate" style={{ color: INK.ok }}>
          {doing}
          {left === null ? null : left > 0 ? ` · ~${left} мин` : late ? null : " · вот-вот"}
        </span>
        {late ? <span style={{ color: INK.warn }}>· опаздывает на {-left} мин</span> : null}
      </>
    );
    if (errand.eta_at) {
      const start = new Date(errand.accepted_at ?? errand.created_at).getTime();
      const span = Math.max(60_000, new Date(errand.eta_at).getTime() - start);
      const past = Math.min(span, Math.max(0, now.getTime() - start));
      eta = <Bar value={past} of={span} ink={late ? "warn" : "ok"} className="day-eta" />;
    }
  } else {
    stateKey = "sent";
    state = (
      <>
        <LiveDot ink="sky" mode="news" />
        <span className="day-muted truncate">ждёт, никто не взял</span>
        {/* the receipt of the push while nobody has taken it (principle 8): «не открывал с 9:14», never «не получил» */}
        {receipt ? <span className="truncate" style={{ color: receipt.tone === "warn" ? INK.warn : INK.muted }}>· {receipt.text}</span> : null}
      </>
    );
  }

  const answer = (text: string) => {
    if (errand) link.mutate({ fn: "errand_answer", id: errand.id, text });
  };
  let end: ReactNode = <span />;
  if (row?.waiting) {
    end = (
      <button type="button" className="day-ghost desk-focus" onClick={() => cancelAsked(row.id)}>
        Отменить
      </button>
    );
  } else if (errand && asks && isYesNo(errand.question ?? "")) {
    end = (
      <span className="flex items-center gap-1">
        <button type="button" className="btn-primary day-btn" style={{ height: 26, padding: "0 10px" }} disabled={busy} onClick={() => answer("Да")} data-testid="home-secretary-yes">
          Да
        </button>
        <button type="button" className="btn-secondary day-btn" style={{ height: 26, padding: "0 10px" }} disabled={busy} onClick={() => answer("Нет")} data-testid="home-secretary-no">
          Нет
        </button>
      </span>
    );
  } else if (errand) {
    end = (
      <span className={errand.urgent ? "" : "opacity-0 transition-opacity duration-[140ms] focus-within:opacity-100 group-hover/err:opacity-100"}>
        <button type="button" className="day-ghost desk-focus" style={errand.urgent ? { color: INK.pencil } : undefined} onClick={() => cancel(errand)} data-testid="home-secretary-cancel">
          {cancelWord(errand)}
        </button>
      </span>
    );
  }

  return (
    <div
      className="day-row group/err"
      data-press=""
      data-testid={row ? "home-secretary-pending" : "home-secretary-errand"}
      data-waiting={row ? (row.waiting ? "1" : "0") : undefined}
      data-status={errand?.status}
      data-asks={asks ? "" : undefined}
    >
      {/* one element for the line's life: «отправляю…» becomes its row in place */}
      <Link
        href={errand ? `/desk/errands?e=${encodeURIComponent(errand.id)}` : "/desk/errands"}
        prefetch={false}
        className="col-span-2 grid grid-cols-subgrid items-center desk-focus"
        title={[label, errand ? errand.note : row?.note].filter(Boolean).join(" · ")}
      >
        <span className="day-when">{ago === "только что" ? "сейчас" : ago}</span>
        <span className="flex min-w-0 items-center gap-2.5">
          <span ref={iconRef} className="day-errand-icon" style={{ color: sceneInk(scene) }}>
            <Sign scene={scene} icon={icon} size={15} />
          </span>
          <span className="relative flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] leading-5">
              {errand?.urgent ? <span style={{ color: INK.pencil }}>{head}</span> : head}
              {tail ? <span className="day-muted"> · {tail}</span> : null}
              {dueAt ? <span className="font-medium"> · {atLine(dueAt, now)}</span> : null}
              {untilAt ? <span className="day-muted"> · {untilLine(untilAt)}</span> : null}
            </span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={stateKey}
                className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] leading-4"
                initial={SWAP_FROM}
                animate={SWAP_IN}
                exit={SWAP_OUT}
              >
                {state}
              </motion.span>
            </AnimatePresence>
            {eta}
          </span>
        </span>
      </Link>
      {end}
    </div>
  );
}
