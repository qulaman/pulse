"use client";

import { AnimatePresence, motion } from "motion/react";

import { Icon } from "@/components/tasks/icons";
import type { ReviewFact } from "@/lib/daily-report/format";
import { dayLoadWords, heavyLoad } from "@/lib/daily-report/read";
import type { DayLoad } from "@/lib/daily-report/types";
import { capitalize } from "@/lib/text/normalize";

/**
 * What happened to a handed-in report, in one quiet line (D-198): «Сдан 17:52 · просмотрен 18:40 ·
 * ✓ проверен 19:05». Only what did happen is there (`reviewFacts`); «проверен» is the one word in
 * green with its tick, the rest grey. A mark that lands while the screen is open fades in where it
 * stands — the line was already there, nothing jumps. `load` (D-270) — the person's own word for
 * the day closes the line, «· день: трудный»; not said — nothing.
 */
export function ReviewFacts({
  facts,
  capital = false,
  className = "",
  load = null,
}: {
  facts: readonly ReviewFact[];
  capital?: boolean;
  className?: string;
  load?: DayLoad | null;
}) {
  if (facts.length === 0) return null;
  const loadWords = dayLoadWords(load);
  return (
    <span className={`nums ${className}`} data-testid="report-facts">
      <AnimatePresence initial={false}>
        {facts.map((fact, index) => {
          const text = capital && index === 0 ? capitalize(fact.text) : fact.text;
          return (
            <motion.span
              key={fact.kind}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.35 } }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              data-fact={fact.kind}
            >
              {index > 0 ? " · " : ""}
              {fact.kind === "checked" ? <CheckedWord text={text} /> : text}
            </motion.span>
          );
        })}
      </AnimatePresence>
      {loadWords ? (
        // the person's own word, not a mark of the director's: last, a shade darker when the day was heavy
        <span data-fact="load">
          {" · "}
          <span className={`whitespace-nowrap ${heavyLoad(load) ? "font-medium text-text/75" : ""}`}>{loadWords}</span>
        </span>
      ) : null}
    </span>
  );
}

/** «✓ проверен 19:05» — green and medium, not a badge: the director's quiet mark. */
export function CheckedWord({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-[3px] whitespace-nowrap align-bottom font-medium text-ok">
      <Icon name="check" size={13} />
      {text}
    </span>
  );
}
