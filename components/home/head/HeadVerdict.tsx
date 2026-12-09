"use client";

import { Verdict, type VerdictNews } from "@/components/home/kit";
import type { TeamVerdict } from "@/lib/home/team/figures";

/** The names the checks find the head's verdict by. */
const IDS = { root: "head-verdict", headline: "head-headline", news: "head-news", rest: "head-rest", mark: "head-mark" };

/**
 * The department in one line, in colour (D-264) — the main word of a head's home: «Отдел в порядке»
 * in green, «1 ждёт вас лично, 2 просрочки» with the late red and his move amber. The look is the
 * kit's `Verdict`, the same the employee's day is said with; this file only hands `teamVerdict` to
 * it: the pieces and their numbers (the tiles' own), the quiet line under them (what the calm
 * consists of, how the department is while his own order calls, who decides while he is away), and
 * what the line had no room for.
 */
export function HeadVerdict({
  hello,
  verdict,
  news = null,
  onNews,
}: {
  /** the quiet line over it: whose department this is, how many people */
  hello: string;
  verdict: TeamVerdict;
  /** `quote` — what the news is about, said quietly under it */
  news?: VerdictNews | null;
  onNews?: () => void;
}) {
  return (
    <Verdict
      hello={hello}
      parts={verdict.parts}
      tone={verdict.tone}
      calls={verdict.kind === "move" || verdict.kind === "attention"}
      news={news}
      onNews={onNews}
      detail={verdict.under || null}
      rest={verdict.rest.map((part) => part.text).join(", ") || null}
      kind={verdict.kind}
      ids={IDS}
    />
  );
}
