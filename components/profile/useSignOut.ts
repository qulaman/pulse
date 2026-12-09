"use client";

import { useRef, useState, type FormEvent } from "react";

import { dropMedia, listMedia } from "@/lib/media/pending";
import { countKeptNotes, forgetKeptNotes } from "@/lib/notes/pending";
import { dropOutboxOf, outboxCountOf } from "@/lib/outbox";
import { forgetThisDevice } from "@/lib/push/client";
import { waitingWords } from "@/lib/signout";
import { dropDraftsOf } from "@/lib/tasks/drafts";
import { forgetKeptMoves } from "@/lib/tasks/kept-moves";
import { dropPhrase, listPhrases } from "@/lib/voice/kept";

/** Said under the question when this device could not be let go of its pushes (D-266). */
export const DEVICE_KEPT_WORDS =
  "Не получилось отключить уведомления на этом устройстве — сервер не ответил. Если выйти сейчас, сюда могут приходить ваши уведомления. Нажмите «Выйти» ещё раз — попробую снова и выйду в любом случае";

/**
 * «Выйти» on the phone (a sheet) and on the desk (a dialog): the question opens with what this
 * device still holds unsent for the person (`held`, D-130). The form's action is the server's
 * sign-out; `submit` holds it until this device stops getting the person's pushes (D-114) — at
 * most 5 s (`forgetThisDevice`). When that did not work, the person is told so (`deviceKept`) and
 * stays signed in; the next «Выйти» tries once more and signs out whatever the answer — no network
 * must not keep anybody signed in (D-266). With «Стереть и выйти» (`eraseAndLeave`) it wipes first
 * the recordings, the files, the taps waiting in the outbox, the notes and the words of reports and refusals kept here: a shared device
 * keeps nothing of this person (D-130 §9). Left, they wait for him — the next person signed in here
 * neither sends nor sees them.
 */
export function useSignOut(userId: string) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState({ phrases: 0, files: 0, taps: 0, notes: 0 });
  const [deviceKept, setDeviceKept] = useState<string | null>(null);
  const forgotten = useRef(false);
  /** The device could not be let go once already: the next «Выйти» signs out whatever the answer. */
  const toldOnce = useRef(false);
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
          // and the words typed into a report or a refusal, kept for him (D-266): a plain sign-out leaves them for his return
          dropDraftsOf(userId);
          forgetKeptMoves();
          return Promise.all([...phrases.map((p) => dropPhrase(p.id)), ...files.map((f) => dropMedia(f.id)), forgetKeptNotes(userId)]);
        })
      : Promise.resolve();
    void wipe
      // a wipe that failed must not keep anybody signed in
      .catch(() => undefined)
      .then(() => forgetThisDevice())
      .then((outcome) => {
        if (outcome === "failed" && !toldOnce.current) {
          // not a silent sign-out with the pushes still coming here: the person hears it and decides
          toldOnce.current = true;
          setDeviceKept(DEVICE_KEPT_WORDS);
          setPending(false);
          return;
        }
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

  return { open, show, close, pending, held: waitingWords(waiting.phrases, waiting.files, waiting.taps, waiting.notes), deviceKept, form, submit, eraseAndLeave };
}
