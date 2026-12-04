"use client";

import { useState, type FormEvent } from "react";

import { toast } from "@/components/ui/Toast";
import { generatePassword } from "@/lib/people/password";
import { useChangeLoginEmail, useResetPassword } from "@/lib/people/queries";
import { isEmail, PASSWORD_MIN } from "@/lib/people/validate";

/**
 * The two forms of «Вход» on a person's card — the phone's sheets (`LoginCard`) and the desk's
 * dialogs (`LoginBlock`) alike: a new password, a ready one offered, and the email the person signs
 * in with. The state, the checks and the calls live here; the sheet or the dialog around them is the
 * screen's. `first` — the person's first name for the toast, `shownEmail` — the email they have now,
 * `close` — puts the open form away. `error` is the screen's one error line, its other moves set it too.
 */
export function useLoginEdit(personId: string, first: string, shownEmail: string | null, close: () => void) {
  const reset = useResetPassword();
  const changeEmail = useChangeLoginEmail();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  /** Before the password form opens: a ready password offered, nothing said yet. */
  const preparePassword = () => {
    setPassword(generatePassword());
    setDone(false);
    setError(null);
  };
  /** Before the email form opens: the email the person has now, to correct. */
  const prepareEmail = () => {
    setEmail(shownEmail ?? "");
    setError(null);
  };
  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    if (password.length < PASSWORD_MIN) return setError("Не короче 6 символов");
    setError(null);
    reset.mutate({ id: personId, password }, { onSuccess: () => setDone(true), onError: (e) => setError(e.message) });
  };
  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    const next = email.trim().toLowerCase();
    if (!isEmail(next)) return setError("Похоже, в почте опечатка");
    if (next === shownEmail) return close();
    setError(null);
    changeEmail.mutate(
      { id: personId, email: next },
      {
        onSuccess: () => {
          toast(`Теперь ${first} может входить и с ${next}`);
          close();
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  return { reset, changeEmail, password, setPassword, done, email, setEmail, error, setError, preparePassword, prepareEmail, submitPassword, submitEmail };
}
