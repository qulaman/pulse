"use client";

import { useState, type CSSProperties } from "react";

import { MiniMark } from "@/components/brand/MiniMark";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import type { Tone } from "@/lib/tasks/tone";

import styles from "./kit.module.css";

/** A line of news said in the verdict's place for a while: what has just changed, in its tone; `quote` — what it is about, quietly under it. */
export type VerdictNews = { id: string; text: string; tone: Tone; quote?: string };

/** A piece of the verdict in the colour of what it counts: «2 просрочки» red, «1 ждёт вас» amber. */
export type VerdictPart = { text: string; tone: Tone };

/** How long a line of news stands in the verdict's place before the state comes back — one time for both homes. */
export const NEWS_MS = 8_000;

const NBSP = String.fromCharCode(160);

/** A number never parts from its word at the line's end: «2 на проверке» wraps whole. */
const tie = (words: string) => words.replace(/(\d) (?=\S)/g, `$1${NBSP}`);

/** The names the checks find the verdict's parts by: each home keeps its own. */
type VerdictIds = { root: string; headline: string; news: string; rest: string; mark?: string };
const HOME_IDS: VerdictIds = { root: "home-verdict", headline: "home-headline", news: "home-news", rest: "home-rest", mark: "home-mark" };

/**
 * The words on top of a home dashboard (D-264) — one look for the employee's day and the head's
 * department: the mascot's mark (`MiniMark`, D-209 — the dot in a ring, so the screen is still
 * «Пульс» without the face), 40 px, as tall as the quiet line and the first large one, and beside
 * it the words: a quiet line (the greeting, whose department it is) and under it the state in large
 * type. The mark says the words and wears the colour of the state; it answers by itself, with no
 * words round it: calm, it stands; while something asks for the person a wave leaves its ring and
 * its light breathes — drawn round the mark, on the compositor, so a home at rest still paints
 * nothing (the mark itself always stands: its own loops move parts of an SVG, which is paid for
 * frame by frame); while the state is being read it stands grey.
 * The state is said in `parts`, each in the colour of what it counts; with none the quiet line
 * itself is the large one. `news` takes the state's place while it is news (D-231): a change from
 * the other side is said where the state is said, then the state comes back — and the mark answers
 * with a gesture one cannot miss, about 0,8 s: it hops, blinks, two waves leave its ring, its light
 * flashes, it takes the colour of the news and its pupil looks at the words while they stand (the
 * gestures of the big mark: a hop of the whole sign, a blink, a glance). The mark stays where it is
 * while the words beside it change. A soft light of the same colour breathes behind the words.
 * `cheer` — the key of something worth a celebration that the block says itself (the day closed
 * while its ring was off the screen): each change of it plays one — the mark hops twice, sparks fly
 * off its ring and its light flashes, over data already written.
 *
 * `steady` — the block keeps the room of its tallest say — the quiet line, two large lines and the
 * line under them — whatever it says now, and its words stand in the middle of that room: a state
 * that grows from one line to two, or news that comes and goes, moves nothing under a thumb that is
 * on the card below.
 */
export function Verdict({
  hello,
  parts,
  tone = "ok",
  calls,
  news = null,
  onNews,
  pending = false,
  detail,
  rest,
  kind,
  ids = HOME_IDS,
  steady = false,
  cheer = 0,
}: {
  hello: string;
  /** the state, piece by piece; empty — the quiet line is the large one */
  parts?: readonly VerdictPart[];
  /** the colour of the day: the light and the air behind the words */
  tone?: Tone;
  /** the light breathes; by default — whenever the tone is amber or red */
  calls?: boolean;
  news?: VerdictNews | null;
  onNews?: () => void;
  /** the state is still being read: the quiet line keeps its place and the large one keeps its room */
  pending?: boolean;
  /** a quiet line under the state: what the calm consists of */
  detail?: string | null;
  /** what the line had no room for: «и ещё: …» */
  rest?: string | null;
  /** written to `data-kind` for checks */
  kind?: string;
  ids?: VerdictIds;
  /** the block is as tall as its tallest say; without it — as tall as what it says now */
  steady?: boolean;
  /** each change of it plays one celebration on the mark; the key it is first drawn with is not one */
  cheer?: number;
}) {
  const pieces = parts ?? [];
  const said = pieces.length > 0;
  const live = calls ?? (tone === "warn" || tone === "danger" || tone === "fresh" || tone === "redo");
  const lampTone = news ? news.tone : tone;
  const headline = said ? pieces.map((part) => part.text).join(", ") : hello;
  // one hop a piece of news: the gesture restarts by its name (`a` / `b`), the mark itself is never remounted
  const newsId = news?.id ?? null;
  const [seenNews, setSeenNews] = useState<string | null>(newsId);
  const [hops, setHops] = useState(0);
  if (seenNews !== newsId) {
    setSeenNews(newsId);
    if (newsId) setHops(hops + 1);
  }
  // the mark itself stands; while something calls — and no news is on the line, nothing is being
  // read — a wave leaves it; with news the gesture is the kit's own (the hop, the blink, the waves, the glance)
  const calling = live && !news && !pending;
  // the celebration seen last: the one the block was first drawn with is not played
  const [cheered, setCheered] = useState(cheer);
  const cheering = cheer !== cheered;
  const quiet = said || news || pending;
  return (
    <div className={`${styles.verdict} flex items-center gap-[10px] px-1 ${steady ? "min-h-[112px]" : ""}`} data-testid={ids.root} data-tone={tone} data-kind={kind}>
      <span aria-hidden className={`${styles.tone} ${styles.glow}`} data-tone={lampTone} />
      {/* the mark stands by the first two lines whatever stands under them: the quiet line and the first large one */}
      <span
        aria-hidden
        className={`${styles.tone} ${styles.sign} -ml-[3px] ${quiet ? "mt-[7px] self-start" : ""}`}
        data-tone={pending && !news ? "muted" : lampTone}
        data-live={calling && !cheering ? "" : undefined}
        data-news={news ? (hops % 2 === 1 ? "a" : "b") : undefined}
        data-cheer={cheering ? "" : undefined}
        data-testid={ids.mark}
      >
        <MiniMark state="still" size={SIGN_PX} />
        {cheering ? (
          <span key={cheer} className={styles.signCheer} data-testid={ids.mark ? `${ids.mark}-cheer` : undefined}>
            {SIGN_SPARKS.map((spark, index) => (
              <span
                key={index}
                className={styles.signSpark}
                style={{ "--a": `${spark.angle}deg`, "--d": `${spark.reach}px`, animationDelay: `${spark.delay}ms` } as CSSProperties}
                // the last spark out takes the celebration off the page
                onAnimationEnd={index === SIGN_SPARKS.length - 1 ? () => setCheered(cheer) : undefined}
              />
            ))}
          </span>
        ) : null}
      </span>
      <div className="min-w-0 flex-1">
      {quiet ? <p className="truncate text-[14px] leading-[18px] text-muted">{hello}</p> : null}
      <div className={quiet ? "mt-1.5 flex" : "flex"}>
        {news ? (
          <p key={news.id} className={`${styles.tone} ${styles.wordsIn} min-w-0 flex-1`} data-tone={news.tone} data-testid={ids.news} aria-live="polite">
            {onNews ? (
              <button type="button" onClick={onNews} className={`${styles.headline} relative line-clamp-2 min-w-0 text-left text-text`}>
                {news.text}
                <HapticSwitch />
              </button>
            ) : (
              <span className={`${styles.headline} line-clamp-2 min-w-0 text-text`}>{news.text}</span>
            )}
          </p>
        ) : pending ? (
          <p className={styles.headline} aria-hidden>
            {NBSP}
          </p>
        ) : (
          <p key={headline} className={`${styles.tone} ${styles.wordsIn} min-w-0 flex-1`} data-tone={tone}>
            <span className={`${styles.headline} block min-w-0 text-text`} data-testid={ids.headline}>
              {said
                ? pieces.map((part, index) => (
                    <span key={part.text}>
                      {index > 0 ? <span className="text-muted">, </span> : null}
                      <span className={`${styles.tone} ${styles.part} nums`} data-tone={part.tone} data-solo={pieces.length === 1 ? "" : undefined}>
                        {/* a number never parts from its word at the line's end */}
                        {part.text.replace(/^(\d+) /, `$1${NBSP}`)}
                      </span>
                    </span>
                  ))
                : hello}
            </span>
          </p>
        )}
      </div>
      {news?.quote ? <p className="mt-1.5 truncate text-[14px] leading-5 text-muted">{news.quote}</p> : null}
      {detail && !news ? <p className="mt-1.5 text-[14px] leading-5 text-muted">{tie(detail)}</p> : null}
      {rest && !news ? (
        <p className="nums mt-1.5 text-[14px] leading-5 text-muted" data-testid={ids.rest}>
          и ещё: <span className="font-semibold text-text">{tie(rest)}</span>
        </p>
      ) : null}
      </div>
    </div>
  );
}

/** The side of the mark beside the words: as tall as the quiet line and the first large one together. */
const SIGN_PX = 40;
/** Ten sparks off the mark's ring when the block celebrates, their reach and start uneven; the last one out is the latest. */
const SIGN_SPARKS = Array.from({ length: 10 }, (_, index) => ({ angle: index * 36 + 10, reach: index % 2 === 0 ? 26 : 17, delay: 260 + (index === 9 ? 150 : (index % 3) * 45) }));

/**
 * The mark of a day with nothing in hand (D-264): large and at rest, where the main deed would
 * stand, with the words of the calm beside it — the mark is the one who says «я позову». It stands
 * (its own loops are paid for frame by frame); what lives round it is drawn on boxes — its light
 * breathes and a slow wave leaves its ring, on the compositor, resting with the block (`--loops`).
 * While it is on a screen, the small mark of the line on top steps aside (kit.module.css): one mark a screen.
 */
export function RestMark({ tone = "ok", size = 112, testId }: { tone?: Tone; size?: number; testId?: string }) {
  return (
    <span aria-hidden className={`${styles.tone} ${styles.restMark}`} data-tone={tone} style={{ width: size, height: size }} data-testid={testId}>
      <MiniMark state="still" size={size} />
    </span>
  );
}
