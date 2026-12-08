import { ACT_TOUCH } from "@/components/brand/Mascot";
import { EVENT_ACT } from "@/components/pulse/useEmployeeEvents";
import { haptic } from "@/lib/haptics";
import { spaced } from "@/lib/home/news";
import type { EmployeeEvent } from "@/lib/pulse/employee";
import { sound } from "@/lib/sound";

/**
 * What the home dashboard gives the hand and the ear (D-264) — one rule for both homes, in the
 * app's own family (D-147, D-204). Everything goes through `lib/haptics` and `lib/sound`, which
 * read the person's switches; nothing here talks to the phone itself.
 *
 *   a tap of the person   answered at the press: the tick of every tap, or the pattern of the move
 *                         (`useEmployeeControls`, `useDirectorControls`) in its place — never both;
 *                         and the sound of a move with a meaning, from the one place that writes
 *                         it (`useTaskActions`). Over a shared key the home adds nothing. Its own
 *                         keys get the cue of their kind here: «Ознакомился» is a mark,
 *                         «Напомнить» is something sent.
 *   from the other side   never a sound: a phone does not sound by itself, what comes arrives with
 *                         the push's own (D-204). One short touch for what lands in the person's
 *                         hands or closes their work — the touch the face's act of that event lands
 *                         with (`ACT_TOUCH`): a new order, «настоял», a return for rework, the work
 *                         accepted; on a head's home — work that has come for his decision, as a
 *                         new order (D-224). A recall, a moved deadline, a word, «Эфир», an
 *                         invitation, a number that rolled, the bar of a deadline, a card turning
 *                         amber or red by the clock — seen, not felt.
 *   a heap                several changes in one read are one touch — the weightiest
 *                         (`useEmployeeEvents`) — and so is whatever follows within `NEWS_GAP_MS`:
 *                         the phone answers once, it does not count them out. The first read of a
 *                         screen is its baseline, not news.
 *   the screen itself     the entrance, the stamp, the receipt, a burst, a flash, the rolling
 *                         digits — no touch and no sound of their own: they are drawn over a tap
 *                         that has been answered already, or over nothing the person did.
 */

/** The last touch of news on this phone: one gate for both homes and every block of them. */
let lastNewsAt = -Infinity;

function newsTouch(pattern: number | number[]): void {
  const now = Date.now();
  if (!spaced(now, lastNewsAt)) return;
  lastNewsAt = now;
  haptic(pattern);
}

/** What of the person's work comes from the other side and is felt; their own taps («Принял», «Сдал») were answered at the press. */
const FELT: ReadonlySet<EmployeeEvent> = new Set<EmployeeEvent>(["arrived", "insisted", "rework", "approved"]);

/** Something has just happened to the person's own work: the phone answers what came from the other side. */
export function workNewsTouch(event: EmployeeEvent): void {
  const touch = FELT.has(event) ? ACT_TOUCH[EVENT_ACT[event]] : undefined;
  if (touch) newsTouch(touch[1]);
}

/** Work has come for the head's decision: caught as a new order is (D-224). */
export function decisionNewsTouch(): void {
  const touch = ACT_TOUCH.catch;
  if (touch) newsTouch(touch[1]);
}

/** «Ознакомился»: a mark put by the person's own hand — the cue of «Проверено». */
export function markSound(): void {
  sound("check");
}

/** «Напомнить»: a push goes to a person — the cue of everything sent. */
export function remindSound(): void {
  sound("send");
}
