import type { MascotState } from "@/components/brand/Mascot";

/**
 * Which face the director's Пульс shows, by weight (D-60, D-65, D-82, D-178):
 * the phrase in hand and the celebration after its throw over everything; a request the
 * secretary has just finished (awake, the eye on the secretary — D-210); a failure (its act plays over the job or the mood); «не разобрал»; then the open card's
 * job — news or its act that comes while a card is open does not take the job out of the
 * face's hands (the words over the face still say it); then the news itself; the page back after a long time
 * away, reading what came meanwhile (`comeback`, 2026-11-26); then rest or awake.
 */
export function directorMascot(scene: {
  /** sending, celebrating, offering or thinking while a phrase is in hand; null otherwise */
  confirm: MascotState | null;
  /** the small secretary has just finished a request: the face is awake and looks at it (D-210) */
  handoff: boolean;
  /** a failed phrase is up, or its act still plays */
  oops: boolean;
  /** the parse came back empty: the face waits, puzzled */
  unparsed: boolean;
  /** the job of the open card (D-82); null with no card open */
  job: MascotState | null;
  /** a line of news is up (D-231) */
  news: boolean;
  /** the news has an act of its own (a stamp, a crumpled card…) */
  newsAct: boolean;
  /** the watchful face of something waiting (D-70) */
  mood: MascotState | null;
  /** the waiting screen is up: `rest` is its face */
  idle: boolean;
  rest: MascotState;
  /** the face with the balls out */
  awake: MascotState;
  /** back from a long time away, the board fetching again: the face reads the news for a moment */
  comeback?: boolean;
}): MascotState {
  if (scene.confirm) return scene.confirm;
  if (scene.handoff) return "calm";
  if (scene.oops) return scene.job ?? scene.mood ?? "calm";
  if (scene.unparsed) return "thinking";
  if (scene.job) return scene.job;
  if (scene.news) return scene.newsAct ? (scene.mood ?? "calm") : "processing";
  if (scene.comeback) return "processing";
  return scene.idle ? scene.rest : scene.awake;
}

/**
 * Which face the employee's Лента shows (D-110, D-178): the jump with confetti over everything;
 * then the open card's job — news from the director does not take it out of the face's
 * hands; then the news (an awake face); the page back after a long time away, reading what came
 * meanwhile (`comeback`, 2026-11-26); then rest or awake.
 */
export function employeeMascot(scene: {
  cheering: boolean;
  /** the job of the open card; null with no card open */
  job: MascotState | null;
  /** a line of news is up (D-231) */
  news: boolean;
  idle: boolean;
  /** the face at rest — what it carries, or neutral and awake until the board is read (D-178) */
  rest: MascotState;
  /** the face awake with nothing open: glad, worried, carrying */
  awake: MascotState;
  loading: boolean;
  speaking: boolean;
  /** back from a long time away, the board fetching again: the face reads the news for a moment */
  comeback?: boolean;
}): MascotState {
  if (scene.cheering) return "celebrating";
  if (scene.job) return scene.job;
  if (scene.news) return scene.awake;
  if (scene.comeback) return "processing";
  if (scene.idle) return scene.rest;
  return scene.loading ? "thinking" : scene.speaking ? "speaking" : scene.awake;
}
