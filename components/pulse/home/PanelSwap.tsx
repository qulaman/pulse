"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

import { LocalPresence } from "@/components/pulse/LocalPresence";
import type { OrbitId } from "@/components/pulse/OrbitBalls";

import { BAND_SPRING, SWAP_IN, SWAP_OUT } from "./stage";

/**
 * What an open ball shows inside its card, on Пульс and on Лента alike: another ball changes what is
 * in the card, not the card — the old content is gone in a blink (popLayout: the new one does not
 * wait for it, and nothing of it is left over the service lines), the new one rises into its place
 * and shows once the old is gone, so two «нет» lines never stand one over the other. Position only:
 * a layout animation of its size squashed the cards inside (D-178).
 */
export function PanelSwap({ panel, children }: { panel: OrbitId | null; children: ReactNode }) {
  return (
    <LocalPresence mode="popLayout" initial={false}>
      <motion.div
        key={panel}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: SWAP_OUT }}
        transition={{ ...BAND_SPRING, opacity: SWAP_IN }}
        data-testid="panel"
        data-panel={panel}
      >
        {children}
      </motion.div>
    </LocalPresence>
  );
}

/** An open ball with nothing in it: one line in the middle of the card, saying what would bring something. */
export function EmptyPanel({ children }: { children: ReactNode }) {
  return <p className="py-4 text-center text-[16px] leading-[22px] text-muted">{children}</p>;
}
