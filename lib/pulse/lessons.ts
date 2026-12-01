/**
 * What the director has learned of the mark's pulls, and how often the mark has shown each of them
 * (D-246). The mark at rest rehearses a pull by itself — a way is shown until the director has done
 * it `LEARNED_USES` times, and never more than `SHOWS_CAP` times: a mark that keeps showing what
 * nobody takes up is nagging. The counts live on this phone (`localStorage`), nothing is in the base.
 */

/** The pulls that are taught: down — the voice, up — the typed input, right — the secretary. */
export type Lesson = "down" | "up" | "right";

export const LESSONS: readonly Lesson[] = ["down", "up", "right"];

/**
 * What the mark says while it shows a pull — in its own voice, where it says everything else: over
 * its head. The trace of a finger alone read as the mark moving by itself (the owner, 2026-12-01).
 */
export const LESSON_WORDS: Record<Lesson, string> = {
  down: "Потяните меня вниз — и говорите",
  up: "Потяните меня вверх — и пишите",
  right: "Потяните меня вправо — позову секретаря",
};

/** Done this many times, a way is known: the mark stops showing it. */
export const LEARNED_USES = 2;
/** Shown this many times and never taken up, a way is left alone. */
export const SHOWS_CAP = 20;

/** The counts of the pulls done keep the keys of the hint line they replace: what was learned stays learned. */
const USES_KEY: Record<Lesson, string> = {
  down: "pulse.lever.down",
  up: "pulse.lever.up",
  right: "pulse.lever.right",
};
const SHOWN_KEY: Record<Lesson, string> = {
  down: "pulse.lever.shown.down",
  up: "pulse.lever.shown.up",
  right: "pulse.lever.shown.right",
};

export type LessonCounts = Record<Lesson, { uses: number; shown: number }>;

function readCount(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function bump(key: string): void {
  try {
    window.localStorage.setItem(key, String(readCount(key) + 1));
  } catch {
    // a phone that keeps nothing is shown the ways once more — never a failure
  }
}

export function readLessons(): LessonCounts {
  return {
    down: { uses: readCount(USES_KEY.down), shown: readCount(SHOWN_KEY.down) },
    up: { uses: readCount(USES_KEY.up), shown: readCount(SHOWN_KEY.up) },
    right: { uses: readCount(USES_KEY.right), shown: readCount(SHOWN_KEY.right) },
  };
}

/** The director has done the pull for real. */
export function markLearned(way: Lesson): void {
  bump(USES_KEY[way]);
}

/** The mark has shown the pull to its end. */
export function markShown(way: Lesson): void {
  bump(SHOWN_KEY[way]);
}

/** Forget everything — the sandbox and the smoke start from a director who has seen nothing. */
export function resetLessons(): void {
  try {
    for (const way of LESSONS) {
      window.localStorage.removeItem(USES_KEY[way]);
      window.localStorage.removeItem(SHOWN_KEY[way]);
    }
  } catch {
    // nothing kept, nothing to forget
  }
}

/** A way still worth showing: not learned yet, and not shown to the cap. */
export function teachable(count: { uses: number; shown: number }): boolean {
  return count.uses < LEARNED_USES && count.shown < SHOWS_CAP;
}

/**
 * The next pull to rehearse: of the ways that lead somewhere (`ways`), are still to be taught and
 * have not been shown on this visit (`seen`) — the one shown least so far; equal counts go in the
 * order down, up, right. null — nothing to show until the next visit.
 */
export function nextLesson(ways: readonly Lesson[], counts: LessonCounts, seen: ReadonlySet<Lesson>): Lesson | null {
  let best: Lesson | null = null;
  for (const way of LESSONS) {
    if (!ways.includes(way) || seen.has(way) || !teachable(counts[way])) continue;
    if (best === null || counts[way].shown < counts[best].shown) best = way;
  }
  return best;
}
