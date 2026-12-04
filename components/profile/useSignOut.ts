"use client";

import { useRef, useState, type FormEvent } from "react";

import { dropMedia, listMedia } from "@/lib/media/pending";
import { forgetThisDevice } from "@/lib/push/client";
import { waitingWords } from "@/lib/signout";
import { dropPhrase, listPhrases } from "@/lib/voice/kept";

/**
 * «Выйти» on the phone (a sheet) and on the desk (a dialog): the question opens with what this
 * device still holds unsent for the person (`held`, D-130). The form's action is the server's
 * sign-out; `submit` holds it until this device stops getting the person's pushes (D-114) — at
 * most 1.5 s, no network must not keep anybody signed in — and with «Стереть и выйти»
 * (`eraseAndLeave`) wipes the recordings and files first: a shared device keeps nothing of this
 * person (D-130 §9).
 */
export function useSignOut(userId: string) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState({ phrases: 0, files: 0 });
  const forgotten = useRef(false);
  const erase = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  const show = () => {
    setOpen(true);
    void Promise.all([listPhrases(userId), listMedia(userId)]).then(([phrases, files]) => setWaiting({ phrases: phrases.length, files: files.length }));
  };
  const close = () => setOpen(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    setPending(true);
    if (forgotten.current) return;
    event.preventDefault();
    const target = event.currentTarget;
    const wipe = erase.current
      ? Promise.all([listPhrases(userId), listMedia(userId)]).then(([phrases, files]) => Promise.all([...phrases.map((p) => dropPhrase(p.id)), ...files.map((f) => dropMedia(f.id))]))
      : Promise.resolve();
    void wipe
      .then(() => Promise.race([forgetThisDevice(), new Promise((resolve) => setTimeout(resolve, 1500))]))
      .then(() => {
        forgotten.current = true;
        // a task later, never from this chain: without pushes it settles while the browser is
        // still firing this very submit, and a requestSubmit() then is silently dropped (HTML
        // spec, «firing submission events») — the button would spin forever
        setTimeout(() => target.requestSubmit(), 0);
      });
  };

  const eraseAndLeave = () => {
    erase.current = true;
    form.current?.requestSubmit();
  };

  return { open, show, close, pending, held: waitingWords(waiting.phrases, waiting.files), form, submit, eraseAndLeave };
}
