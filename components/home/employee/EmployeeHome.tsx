"use client";

import { useEffect, useMemo, useState } from "react";

import { Follow, GlideGroup, NEWS_MS, Rise, Verdict, type VerdictNews } from "@/components/home/kit";
import { SetupEntry } from "@/components/setup/SetupEntry";
import { useReportDue } from "@/lib/daily-report/queries";
import { focusOf } from "@/lib/home/focus";
import { stageOf } from "@/lib/home/stage";
import { employeeVerdict, leadPiece, splitNews } from "@/lib/home/verdict";
import { useNamesKey } from "@/lib/people/names";
import { lanesOf, type BoardTask, type Phrase } from "@/lib/pulse/board";
import { greeting, quoteTitle } from "@/lib/pulse/briefing";
import { describeForEmployee, employeeOpening, reportPhrase } from "@/lib/pulse/employee";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import type { Me } from "@/lib/tasks/queries";
import { firstNameOf } from "@/lib/text/normalize";
import { useHydrated } from "@/lib/useHydrated";

import { EtherNews } from "./EtherNews";
import { DayCalls, MyDay } from "./MyDay";
import { MyWork } from "./MyWork";
import { useHomeNow } from "./useHomeNow";
import { useMyOrders } from "./useMyOrders";
import { useNotifications } from "./useNotifications";

/** How many things the large line says; what is left goes quietly under it. */
const LINE_HOLDS = 2;

/**
 * The employee's home (D-264): an animated dashboard of their own work and day, in place of the face
 * with the balls. From the top — what is new to everyone («Эфир», only while unread), where things
 * stand in one large line, «Главное сейчас» with its one button, the numbers, the nearest deadline,
 * whatever else waits for the person — the other orders that call, the unread word, an invitation
 * (`DayCalls`) — then the week, the work going in time, and the rest of the day. What waits for the
 * person's tap is on top and large, so «Принял» is one tap from opening the app (D-173, principle 1);
 * while an order waits for that tap, the card of «Эфир» over it is the compact one.
 *
 * The words are the product's own: `employeeOpening` says the state — drawn piece by piece in the
 * colour of what each counts, with the light of the day beside it, as on the head's home — and a
 * change from the other side is said in the same place for a while (`describeForEmployee`, D-231) and
 * then the state comes back. The line and the cards under it say one thing (`employeeVerdict`): its
 * first piece is the one of the deed that stands as «Главное сейчас», and a deadline inside a day is
 * said in amber when nothing is louder.
 *
 * While no push reaches this phone the line about it («Настроить телефон», D-190) stands right
 * under the words on top instead of at the foot of the screen: a home that cannot call says so first.
 */
export function EmployeeHome({ me }: { me: Me }) {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const meId = me.userId;
  // the greeting follows the phone's clock: said after hydration, the server's hour is not the person's
  const hydrated = useHydrated();
  const orders = useMyOrders(me);
  // the minute clock, woken at every deadline too: the line turns with the card under it
  const now = useHomeNow(orders.open);
  const report = useReportDue(now);
  const notifications = useNotifications();
  const name = firstNameOf(me.fullName);
  const hello = greeting(now, name);

  const lanes = useMemo(() => lanesOf(orders.open, now, meId), [orders.open, now, meId]);
  // the deed the work block puts on top: the line starts with the piece that counts it
  const focus = useMemo(() => focusOf(orders.open, now, { asking: report.asking }), [orders.open, now, report.asking]);
  const verdict = useMemo(() => {
    // the cards under the words say «дел нет» and «на проверке» themselves: the words only count what calls
    const opening = employeeOpening(lanes, now, name, { reportPending: report.asking, tasksOpen: true });
    const said = opening.text.startsWith(hello) ? opening.text.slice(hello.length).trim() : opening.text;
    // nothing calls but the evening's report: that is the day's state
    const asks = !said && report.asking ? reportPhrase({ asking: true, oneTap: false }) : null;
    const soonLeftMs = orders.open
      .filter((task) => stageOf(task, now) === "soon")
      .map((task) => new Date(task.deadline!).getTime() - now.getTime())
      .sort((a, b) => a - b);
    return employeeVerdict({
      line: (asks?.text ?? said).replace(/[.!]$/, ""),
      tone: asks?.tone ?? opening.tone,
      lead: leadPiece(focus?.kind ?? null, focus?.task ? stageOf(focus.task, now) : null),
      soonLeftMs,
      holds: LINE_HOLDS,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bossKey re-reads the words of the department tree inside
  }, [lanes, now, name, hello, report.asking, focus, orders.open, orders.bossKey]);

  // a change from the other side — a new order, a return, «принял», a recall, a moved deadline — is
  // said where the state is said; the first read is the baseline, not news
  const [seenRows, setSeenRows] = useState<BoardTask[] | undefined>(orders.rows);
  const [said, setSaid] = useState(0);
  const [news, setNews] = useState<VerdictNews | null>(null);
  if (seenRows !== orders.rows) {
    if (seenRows && orders.rows) {
      const before = new Map(seenRows.map((task) => [task.id, task]));
      let last: { phrase: Phrase; task: BoardTask } | null = null;
      for (const task of orders.rows) {
        const phrase = describeForEmployee(before.get(task.id), task, meId);
        if (phrase) last = { phrase, task };
      }
      if (last) {
        // what happened in large type, the order it is about under it: the place holds two large
        // lines, and a whole phrase with a title in it would lose its last word — the news itself
        const cut = splitNews(last.phrase.text, quoteTitle(last.task.title));
        setSaid(said + 1);
        setNews({ id: `news-${said + 1}`, text: cut.text, tone: last.phrase.tone, quote: cut.quote ?? undefined });
      }
    }
    setSeenRows(orders.rows);
  }
  // (with the orders not read the words say no state: the lamp is not green over «не получилось загрузить»)
  // an order waits for the person's own tap: «Эфир» over it takes less of the first screen
  const pressed = useMemo(() => orders.open.some((task) => awaitsMyMove(task, now)), [orders.open, now]);
  // the accent is the main deed's key alone: with a deed on the screen «Ознакомился» is drawn in the card's own colour
  const led = focus !== null;
  // one element for the block's life: the work block is memoised
  const calls = useMemo(() => <DayCalls me={me} i={3} />, [me]);
  const newsId = news?.id ?? null;
  useEffect(() => {
    if (!newsId) return;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [newsId]);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-3 px-4 pb-6 pt-2" data-testid="home-employee">
      {/* one group: a card that comes, goes or changes its height moves everything under it in one glide */}
      <GlideGroup>
      <EtherNews me={me} compact={pressed} quiet={led} />
      {/* the words keep the room of their tallest say (`Verdict steady`), before hydration too */}
      <Rise i={0} className="min-h-[112px]">
        {/* the greeting is a caption here, not a sentence of a longer say: it ends without a period */}
        {hydrated ? <Verdict steady hello={hello.replace(/.$/, "")} parts={orders.failed ? [] : verdict.parts} tone={orders.failed ? "muted" : verdict.tone} news={news} pending={orders.loading} rest={orders.failed ? null : verdict.rest} /> : null}
      </Rise>
      {/* no push reaches this phone: the line about it stands here, not under everything (it draws nothing once hidden for the day) */}
      {notifications === "off" ? (
        <Follow className="-my-1 empty:hidden" testId="home-setup-top">
          <SetupEntry from="feed" />
        </Follow>
      ) : null}
      <MyWork me={me} i={1} calls={calls} />
      <MyDay me={me} i={5} part="rest" setup={notifications !== "off"} />
      </GlideGroup>
    </main>
  );
}
