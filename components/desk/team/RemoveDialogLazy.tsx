"use client";

import { MiniMark } from "@/components/brand/MiniMark";
import { Dialog } from "@/components/desk/ui/Dialog";
import { chunkOf, lazyPart } from "@/lib/lazy-part";

import type { RemoveDialog as WholeDialog } from "./RemoveDialog";
import { removeTitle } from "./remove-title";

type Props = Parameters<typeof WholeDialog>[0];

/** While its chunk comes, the dialog already stands — its title, «Загружаю…», Esc and a click outside close it. */
function RemoveWaiting({ person, mode = "remove", onClose }: Props) {
  return (
    <Dialog open onClose={onClose} title={removeTitle(mode, person.role === "tv")} width="sm">
      <p className="flex items-center gap-2 text-[13px] leading-5 text-muted" data-testid="remove-dialog-waiting">
        <MiniMark state="busy" tone="var(--accent)" />
        Загружаю…
      </p>
    </Dialog>
  );
}

/**
 * «Удалить…» and its steps come in a chunk of their own, on the dialog's first opening (D-255); a chunk
 * that does not come leaves the dialog waiting and is asked for again — never the section's error page
 * (lib/lazy-part.ts). «Команда» and the person's page open the same one.
 */
export const RemoveDialog = lazyPart(
  chunkOf(() => import("./RemoveDialog")),
  (m) => m.RemoveDialog,
  RemoveWaiting,
);
