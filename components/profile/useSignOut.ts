"use client";

import { useRef, useState, type FormEvent } from "react";

import { dropMedia, listMedia } from "@/lib/media/pending";
import { countKeptNotes, forgetKeptNotes } from "@/lib/notes/pending";
import { dropOutboxOf, outboxCountOf } from "@/lib/outbox";
import { forgetThisDevice } from "@/lib/push/client";
import { waitingWords } from "@/lib/signout";
import { dropPhrase, listPhrases } from "@/lib/voice/kept";

/**
 * «Выйти» on the phone (a sheet) and on the desk (a dialog): the question opens with what this
 * device still holds unsent for the person (`held`, D-130). The form's action is the server's
 * sign-out; `submit` holds it until this device stops getting the person's pushes (D-114) — at
 * most 1.5 s, no network must not keep anybody signed in — and with «Стереть и выйти»
 * (`eraseAndLeave`) wipes first the recordings, the files, the taps waiting in the outbox and the
 * notes kept here: a shared device keeps nothing of this person (D-130 §9). Left, they wait for him —
 * the next person signed in here neither sends nor sees them.
 */
export function useSignOut(userId: string) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState({ phrases: 0, files: 0, taps: 0, notes: 0 });
  const forgotten = useRef(false);
  const erase = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  const show = () => {
    setOpen(true);
    void Promise.all([listPhrases(userId), listMedia(userId), countKeptNotes(userId)]).then(([phrases, files, notes]) =>
      setWaiting({ phrases: phrases.length, files: files.length, taps: outboxCountOf(userId), notes }),
    );
  };
  const close = () => setOpen(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    setPending(true);
    if (forgotten.current) return;
    event.preventDefault();
    const target = event.currentTarget;
    const wipe = erase.current
      ? Promise.all([listPhrases(userId), listMedia(userId)]).then(([phrases, files]) => {
          dropOutboxOf(userId);
          return Promise.all([...phrases.map((p) => dropPhrase(p.id)), ...files.map((f) => dropMedia(f.id)), forgetKeptNotes(userId)]);
        })
      : Promise.resolve();
    void wipe
      // a wipe that failed must not keep anybody signed in
      .catch(() => undefined)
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

  return { open, show, close, pending, held: waitingWords(waiting.phrases, waiting.files, waiting.taps, waiting.notes), form, submit, eraseAndLeave };
}
