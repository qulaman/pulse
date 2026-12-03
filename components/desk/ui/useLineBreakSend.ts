"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { isLineBreakInput } from "@/lib/desk/enter";

/**
 * A one-line field that sends on Enter, for a keyboard that types its Enter as a line break
 * (`beforeinput` «insertLineBreak», a newline typed as text): the break is cancelled and `onSend`
 * runs, as the field's own Enter does. A native listener — React's `onBeforeInput` is assembled
 * from `keypress`, `textInput` and `compositionend` and carries no `inputType`. A keydown Enter the
 * field takes itself is cancelled there, and a cancelled keydown inserts nothing, so one press never
 * reaches both; `onSend` empties the field anyway, and the handler here is always the last render's —
 * a press right after a send finds the field empty.
 */
export function useLineBreakSend(ref: RefObject<HTMLInputElement | null>, onSend: () => void) {
  const latest = useRef(onSend);
  useLayoutEffect(() => {
    latest.current = onSend;
  });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const listen = (event: InputEvent) => {
      if (!isLineBreakInput(event)) return;
      event.preventDefault();
      latest.current();
    };
    node.addEventListener("beforeinput", listen);
    return () => node.removeEventListener("beforeinput", listen);
  }, [ref]);
}
