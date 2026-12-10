import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import type { TaskStatus } from "@/lib/tasks/status-text";

import type { Tone } from "./tone";

/**
 * The stage's ring when the stage has a colour of its own that no status gives it — «Делегирована»
 * (D-269: lime, red once late, amber or red to the holder whose move it is; `relayStage`). The shape
 * stays the status's (`status` — the doer's, `doerStatus`: a ring not yet taken, half a disc in work);
 * the colour is `tone`. Without a tone — the plain `StatusGlyph`.
 */
export function StageGlyph({ status, overdue = false, mine = false, tone = null, size }: { status: TaskStatus; overdue?: boolean; mine?: boolean; tone?: Tone | null; size: number }) {
  if (!tone) return <StatusGlyph status={status} overdue={overdue} mine={mine} size={size} />;
  return (
    <span className="inline-flex shrink-0" data-tone={tone}>
      <StatusGlyph status={status} overdue={overdue} mine={mine} tone={tone} size={size} />
    </span>
  );
}
