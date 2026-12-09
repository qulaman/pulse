"use client";

import Link from "next/link";
import { memo, useState } from "react";

import { HomeIcon, LineRow, type HomeIconName } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import type { TeamSlices } from "@/lib/home/team/figures";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { sentAtOf } from "@/lib/tasks/attention";
import type { Tone } from "@/lib/tasks/tone";

/** A tile's own list: the tasks the tile counts. */
export type SliceKey = keyof TeamSlices<BoardTask>;

/** How many rows a list holds; past it the whole of it is one tap away, in «Отдел». */
const ROWS = 20;

const TITLE: Record<SliceKey, string> = {
  late: "Просрочено",
  untaken: "Не приняты",
  working: "В работе",
  review: "На проверке",
};

const SIGN: Record<SliceKey, { icon: HomeIconName; tone: Tone }> = {
  late: { icon: "alarm", tone: "danger" },
  untaken: { icon: "inbox", tone: "muted" },
  working: { icon: "work", tone: "ok" },
  review: { icon: "review", tone: "warn" },
};

/**
 * The list behind a tile of the head's home (D-264): a tap on «Просрочено 2» shows those two tasks,
 * not the whole of «Отдел» — the sheet «Ближайшие сроки» opens the same way. The tasks are the very ones
 * the tile counted (`teamDesk().slices`), so the number on the tile is the number of rows; a row
 * says the task's title whole — two lines, not cut — and opens its task, and «Отдел» with every card and key stays one tap away at the foot.
 */
export const SliceSheet = memo(function SliceSheet({
  open,
  onClose,
  slices,
  stale,
  noPush,
  delegates,
  now,
  moreHref,
}: {
  /** which tile was tapped; null — closed */
  open: SliceKey | null;
  onClose: () => void;
  slices: TeamSlices<BoardTask>;
  /** the untaken orders that have waited for long: their rows are amber */
  stale: ReadonlySet<string>;
  noPush?: ReadonlySet<string>;
  /** the live subtask of a task passed down: who really does it */
  delegates: ReadonlyMap<string, BoardTask>;
  now: Date;
  /** «Отдел» */
  moreHref: string;
}) {
  // the last list opened stays in the sheet while it slides away
  const [held, setHeld] = useState<SliceKey | null>(open);
  if (open && held !== open) setHeld(open);
  const key = open ?? held;
  const tasks = key ? slices[key] : [];
  const rest = tasks.length - ROWS;

  return (
    <Sheet open={open !== null} onClose={onClose} title={key ? `${TITLE[key]} · ${tasks.length}` : ""}>
      {key ? (
        <div className="flex flex-col gap-2 pb-2" data-testid="head-slice" data-slice={key} data-count={tasks.length}>
          {tasks.slice(0, ROWS).map((task) => {
            const blind = key === "untaken" && Boolean(noPush?.has(task.assignee_id));
            const waits = key === "untaken" && stale.has(task.id);
            const doer = delegates.get(task.id)?.assignee?.full_name;
            const holder = shortName(task.assignee?.full_name) || "без исполнителя";
            const who = doer ? `${holder} · делает ${shortName(doer)}` : holder;
            const due = task.deadline ? humanAqtobe(new Date(task.deadline), now) : "";
            const when =
              key === "late"
                ? `срок был ${due}`
                : key === "untaken"
                  ? blind
                    ? "без уведомлений"
                    : `выдана ${humanAqtobe(new Date(sentAtOf(task)), now)}`
                  : key === "review"
                    ? task.completed_at
                      ? `сдано ${humanAqtobe(new Date(task.completed_at), now)}`
                      : "сдано"
                    : due
                      ? `срок ${due}`
                      : "без срока";
            return (
              <LineRow
                key={task.id}
                plate
                wrap
                linkTestId="head-slice-row"
                icon={blind ? "bellOff" : SIGN[key].icon}
                tone={waits || blind ? "warn" : SIGN[key].tone}
                title={task.title}
                sub={`${who} · ${when}`}
                subTone={key === "late" ? "danger" : undefined}
                href={`/tasks/${task.id}`}
              />
            );
          })}
          <Link href={moreHref} prefetch={false} className={`${kit.press} nums relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="head-slice-more">
            {rest > 0 ? `Ещё ${rest} — в «Отделе»` : "Открыть «Отдел»"}
            <HomeIcon name="arrow" size={16} />
            <HapticSwitch />
          </Link>
        </div>
      ) : null}
    </Sheet>
  );
});
