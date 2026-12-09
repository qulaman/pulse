"use client";

import Link from "next/link";
import { memo, useState } from "react";

import { Glide, GlideList, HomeIcon } from "@/components/home/kit";
import { LOOK_CLASS, useLook } from "@/components/home/kit/look";
import kit from "@/components/home/kit/kit.module.css";
import { useStableCallback } from "@/components/pulse/stable";
import type { EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { Sheet } from "@/components/ui/Sheet";
import { dayLeftTitle } from "@/lib/home/day";
import type { HomeGroups } from "@/lib/home/stage";
import type { BoardTask } from "@/lib/pulse/board";
import type { Delegate } from "@/lib/tasks/issued";

import { OrderCard } from "./OrderCard";

/**
 * What a sheet of orders shows: one of the three parts the person's orders stand in, as the tiles
 * count them (`summaryOf`, `groupsOf`), or `day` — what the ring of the day still asks for (`dayLeft`).
 */
export type OrderSlice = keyof HomeGroups<BoardTask> | "day";

/**
 * The orders behind a tile of the employee's home (D-268): a tap on «В работе 3» shows those three,
 * in a sheet — the way a tile of the head's home shows its tasks (`SliceSheet`). The orders are the
 * very ones the tile counted, so the number on the tile is the number of cards, the sheet's head is
 * the tile's own name («Ждут вас · 3») and the cards stand in the order the tile names them (late
 * work first); each is the home's own card with the keys of its stage (`OrderCard`, three at most —
 * principle 2) — all three drawn as keys, as on the page — a tap on its head opens the order, and
 * «Все дела» stays one tap away at the foot. The ring of the day opens the same sheet with what
 * today still asks for: «На сегодня · осталось 2».
 *
 * A key pressed here does what it does on the page (the block's one `useEmployeeControls`, handed in
 * as `onAction`); the sheets it opens come up over this one. «Принял» is answered on the card — the
 * receipt in the keys' place — and while it stands (`settledId`) the list keeps its order under the
 * thumb; then the card leaves for the part it now belongs to.
 */
export const OrdersSheet = memo(function OrdersSheet({
  open,
  onClose,
  lists,
  titles,
  now,
  onAction,
  settledId,
  delegableOf,
  delegates,
}: {
  /** which tile was tapped; null — closed */
  open: OrderSlice | null;
  onClose: () => void;
  /** every open order of the person in its part — what the tiles count — and what the day still asks for */
  lists: Record<OrderSlice, BoardTask[]>;
  /** the name of each part, as the page says it */
  titles: Record<Exclude<OrderSlice, "day">, string>;
  now: Date;
  onAction: (action: EmployeeAction, task: BoardTask) => void;
  /** the order whose key has just been tapped: its card says what the tap did */
  settledId: string | null;
  delegableOf: (task: BoardTask) => boolean;
  delegates: ReadonlyMap<string, Delegate>;
}) {
  // a sheet is drawn outside the screen's root: it wears the screen's look by itself
  const look = useLook();
  // the last list opened stays in the sheet while it slides away
  const [held, setHeld] = useState<OrderSlice | null>(open);
  if (open && held !== open) setHeld(open);
  const key = open ?? held;
  const live = key ? lists[key] : [];
  // «Принял» moves the order to another part at once; its card stays where it was tapped, with the
  // list around it as it stood, for as long as the receipt does
  const [stay, setStay] = useState<readonly string[] | null>(null);
  const frozen = stay && settledId && stay.includes(settledId) ? stay : null;
  const everyone = frozen ? [...lists.mine, ...lists.work, ...lists.review] : live;
  const shown = frozen ? frozen.flatMap((id) => everyone.find((task) => task.id === id) ?? []) : live;
  const press = useStableCallback((action: EmployeeAction, task: BoardTask) => {
    if (action === "accept") setStay(shown.map((one) => one.id));
    onAction(action, task);
  });

  return (
    <Sheet open={open !== null} onClose={onClose} title={key ? (key === "day" ? dayLeftTitle(live.length) : `${titles[key]} · ${live.length}`) : ""}>
      {key ? (
        <div className={`flex flex-col gap-3 pb-2 ${LOOK_CLASS}`} data-testid="home-slice" data-slice={key} data-count={live.length} data-look={look}>
          <GlideList>
            {shown.map((task) => (
              <Glide key={task.id} testId="home-slice-card">
                <OrderCard
                  task={task}
                  now={now}
                  onAction={press}
                  settled={settledId === task.id && task.status !== "sent"}
                  delegable={delegableOf(task)}
                  delegate={delegates.get(task.id) ?? null}
                  // the accent is the main deed's on the page under the sheet: here every main key is the plain strong one
                  keyLook="plain"
                  // «Уточнить» and «Не могу» are keys here, as on the page's cards that call — not bare words
                  roomy
                />
              </Glide>
            ))}
          </GlideList>
          <Link href="/tasks" prefetch={false} className={`${kit.press} relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="home-slice-more">
            Все дела
            <HomeIcon name="arrow" size={16} />
            <HapticSwitch />
          </Link>
        </div>
      ) : null}
    </Sheet>
  );
});
