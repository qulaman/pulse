/**
 * Enter on every keyboard — a physical one, a desktop input method, a tablet's on-screen one: what
 * a press means for a field that sends (or saves) on Enter. Plain functions; the one-line field's
 * listener for a typed line break is `useLineBreakSend` (components/desk/ui).
 */

/** The parts of a keydown that tell a send from a word being confirmed. */
export type EnterKey = { key: string; keyCode: number; code: string; isComposing: boolean };

/**
 * The keydown is the Enter that sends. keyCode 229 — the input method took the key: a desktop IME
 * confirming its word (Safari reports that Enter after `compositionend`, so `isComposing` alone
 * misses it). A word still open in the field (`isComposing`): a physical key, which always has a
 * `code`, confirms the word; an on-screen keyboard's Enter has no physical key (`code` is empty —
 * Chrome on Android builds it without a scancode) and comes while the keyboard's predicted word is
 * still open: that Enter is the press itself.
 */
export function isSendEnter(event: EnterKey): boolean {
  if (event.key !== "Enter") return false;
  if (event.keyCode === 229) return false;
  if (event.isComposing) return event.code === "";
  return true;
}

/** A `beforeinput` that would put a line break into a one-line field: a keyboard's Enter typed as text. */
export function isLineBreakInput(event: { inputType: string; data: string | null }): boolean {
  if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") return true;
  return event.inputType === "insertText" && event.data !== null && /^[\r\n]+$/.test(event.data);
}
