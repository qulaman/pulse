"use client";

import { useState } from "react";

/**
 * True from the first time `open` is (D-255): a dialog that comes in a chunk of its own is fetched on
 * its first opening, not with the screen, and then stays mounted — its own way out plays as before.
 */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}
