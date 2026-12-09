/**
 * Plaques: the toasts of an action that did not happen (D-266, `sticky`). They stay until acted on, so
 * several can be up at once — a server down fails every tap. On screen stand at most `max` of them,
 * the newest; the rest fold into «ещё N» on the plaque above and come forward one by one as the ones
 * shown are dealt with. A folded one dismissed meanwhile (a retry that went) has no way out to play:
 * it is `gone` at once. Pure.
 */
export function plaquesOnScreen<T extends { sticky?: boolean; leaving?: boolean }>(
  toasts: readonly T[],
  max: number,
): { shown: T[]; folded: number; gone: T[] } {
  const plaques = toasts.filter((toast) => toast.sticky);
  const cut = Math.max(0, plaques.length - max);
  const hidden = plaques.slice(0, cut);
  return { shown: plaques.slice(cut), folded: hidden.filter((toast) => !toast.leaving).length, gone: hidden.filter((toast) => toast.leaving) };
}

/** Plaques on screen at once — by the thumb, over the tab bar. */
export const PLAQUES_SHOWN = 2;

/** …and while a sheet is up: one, small, above the sheet — never over its field. */
export const PLAQUES_OVER_SHEET = 1;
