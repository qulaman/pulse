"use client";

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
const tie = (words: string) => words.replace(/(d) (?=S)/g, `$1${NBSP}`);

/** The names the checks find the verdict's parts by: each home keeps its own. */
type VerdictIds = { root: string; headline: string; news: string; rest: string };
const HOME_IDS: VerdictIds = { root: "home-verdict", headline: "home-headline", news: "home-news", rest: "home-rest" };

/**
 * The words on top of a home dashboard (D-264) — one look for the employee's day and the head's
 * department: a quiet line (the greeting, whose department it is), and under it the state in large
 * type with a light beside it. The light wears the colour of the state and breathes while something
 * asks for the person; calm, it stands still and green. The state is said in `parts`, each in the
 * colour of what it counts; with none the quiet line itself is the large one. `news` takes the
 * state's place while it is news (D-231): a change from the other side is said where the state is
 * said, then the state comes back. A soft light of the same colour breathes behind the words.
 *
 * `steady` — the block keeps the room of its tallest say — the quiet line, two large lines and the
 * line under them — whatever it says now: a state that grows from one line to two, or news that
 * comes and goes, moves nothing under a thumb that is on the card below.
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
}) {
  const pieces = parts ?? [];
  const said = pieces.length > 0;
  const live = calls ?? (tone === "warn" || tone === "danger");
  const lampTone = news ? news.tone : tone;
  const headline = said ? pieces.map((part) => part.text).join(", ") : hello;
  return (
    <div className={`${styles.verdict} px-1 ${steady ? "min-h-[112px]" : ""}`} data-testid={ids.root} data-tone={tone} data-kind={kind}>
      <span aria-hidden className={`${styles.tone} ${styles.glow}`} data-tone={lampTone} />
      {said || news || pending ? <p className="truncate text-[14px] leading-[18px] text-muted">{hello}</p> : null}
      {news ? (
        <p key={news.id} className={`${styles.tone} ${styles.wordsIn} mt-1.5 flex items-start gap-3`} data-tone={news.tone} data-testid={ids.news} aria-live="polite">
          <span aria-hidden className={`${styles.lamp} mt-[11px]`} data-tone={news.tone} data-live="" />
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
        <p className={`${styles.headline} mt-1.5`} aria-hidden>
          {NBSP}
        </p>
      ) : (
        <p key={headline} className={`${styles.tone} ${styles.wordsIn} ${said ? "mt-1.5" : ""} flex items-start gap-3`} data-tone={tone}>
          <span aria-hidden className={`${styles.lamp} mt-[11px]`} data-tone={tone} data-live={live ? "" : undefined} />
          <span className={`${styles.headline} min-w-0 text-text`} data-testid={ids.headline}>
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
      {news?.quote ? <p className="mt-1.5 truncate pl-[22px] text-[14px] leading-5 text-muted">{news.quote}</p> : null}
      {detail && !news ? <p className="mt-1.5 pl-[22px] text-[14px] leading-5 text-muted">{tie(detail)}</p> : null}
      {rest && !news ? (
        <p className="nums mt-1.5 pl-[22px] text-[14px] leading-5 text-muted" data-testid={ids.rest}>
          и ещё: <span className="font-semibold text-text">{tie(rest)}</span>
        </p>
      ) : null}
    </div>
  );
}
