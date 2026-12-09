"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/tasks/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DateTimeField } from "@/components/ui/datetime/DateTimeField";
import { Sheet } from "@/components/ui/Sheet";
import { PHOTO_MIME, shrinkPhoto, uploadPhotoBlob } from "@/lib/files/photo";
import { claimMedia, dropMedia, handOverMedia, keepMedia, releaseMedia } from "@/lib/media/pending";
import { quickQuestionsFor } from "@/lib/tasks/answers";
import { bossText } from "@/lib/tasks/issued";
import { readDraft, writeDraft, type DraftOf } from "@/lib/tasks/drafts";
import { splitReason } from "@/lib/tasks/kept-moves";
import { CANT_REASONS, NOT_MINE, requestButtonLabel, timeChoices } from "@/lib/tasks/lifecycle";
import { BUTTON, TEXT, type TaskStatus } from "@/lib/tasks/status-text";

const FIELD_CLASS =
  "w-full field px-3 py-3 text-[16px] leading-[22px] text-text placeholder:text-muted outline-none focus:border-accent";

type BaseProps = { open: boolean; onClose: () => void };

/* -------------------------------------------------------------------------- */
/* «Уточнить» — a message with meta.is_question, never a status (D-03)         */
/* -------------------------------------------------------------------------- */

/**
 * The questions people actually ask — one tap each, the textarea is for the rest; only those the
 * task has not answered on its face (`quickQuestionsFor`: no «Когда срок?» under a deadline).
 */
export function AskSheet({
  open,
  onClose,
  onSubmit,
  task,
}: BaseProps & { onSubmit: (text: string) => void; task?: { deadline: string | null; priority?: string | null } | null }) {
  const questions = quickQuestionsFor(task ?? { deadline: null, priority: null });
  const [text, setText] = useState("");

  const submit = (value = text) => {
    const clean = value.trim();
    if (!clean) return;
    onSubmit(clean);
    setText("");
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={BUTTON.ask}>
      {/* a question chip goes to the director at once — one tap (принцип 1) — so it wears the send
          arrow and a thumb's height; the chips of «Не могу» and «Что сделано?» only choose (D-173) */}
      <div className="mb-3 flex flex-wrap gap-2">
        {questions.map((question) => (
          <Chip key={question} data-testid="ask-quick" className="!min-h-[44px] !pr-2.5" onClick={() => submit(question)}>
            {question}
            <span className="text-accent">
              <Icon name="send" size={15} />
            </span>
          </Chip>
        ))}
      </div>
      <textarea
        className={FIELD_CLASS}
        rows={3}
        data-autofocus
        placeholder={TEXT.askPlaceholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="mt-3">
        <Button block onClick={() => submit()} disabled={!text.trim()}>
          {BUTTON.send}
        </Button>
      </div>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* «Не могу» — what stands in the way: time, the wrong person, or a real «нет»  */
/* -------------------------------------------------------------------------- */

type CantPick = { kind: "time"; iso: string } | { kind: "decline"; reason: string };

/**
 * One sheet behind «Не могу», on a new task and on work in hand (D-128): the employee says what
 * stands in the way and the director gets a decision to make, not a bare refusal.
 *  - «Нужно больше времени» — a deadline in one chip: the task stays in work (on a new one it
 *    is «возьму, но к …»), the director grants it or keeps the old one;
 *  - «Это не ко мне» — «Подсказать, кому…» opens the people picker, the task returns to the
 *    director with the name; «Не знаю кому» returns it without one;
 *  - «Не смогу сделать» — the refusal, with its reason chip, as before.
 * The words in the field go with whichever path is taken. Two taps from the card, as before.
 * `timeOnly` — opened from the deadline capsule of the task's screen (D-187): the time alone, under
 * its own question; a refusal is the card's «Не могу».
 */
export function CantSheet({
  open,
  onClose,
  status,
  deadline,
  timeOnly = false,
  onTime,
  onDecline,
  onPass,
  boss = null,
  initialWords = null,
  draft = null,
}: BaseProps & {
  /** the reason of a refusal the server failed (D-130): the words open with it when none were typed since */
  initialWords?: string | null;
  /**
   * Whose reason for which task: what is typed waits on the phone, for this person only, until the
   * refusal has gone — a sheet closed, a sign-in that died, a reload give it back (D-266, `lib/tasks/drafts.ts`).
   */
  draft?: DraftOf | null;
  status: TaskStatus;
  deadline: string | null;
  timeOnly?: boolean;
  /** The task, for who runs it: a department's refusal goes to its head, not the director (D-222). */
  boss?: { department_id: string | null } | null;
  onTime: (iso: string, words: string) => void;
  /** the reason with the employee's words already joined */
  onDecline: (reason: string) => void;
  /** «Подсказать, кому…»: the caller opens the people picker and sends the refusal with the name */
  onPass: (words: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={timeOnly ? TEXT.cantTime : TEXT.cantTitle}>
      {/* born with every opening: the chips count from the clock and the deadline of this moment */}
      <CantBody
        status={status}
        deadline={deadline}
        timeOnly={timeOnly}
        onTime={onTime}
        onDecline={onDecline}
        onPass={onPass}
        onClose={onClose}
        boss={boss}
        initialWords={initialWords}
        draft={draft}
      />
    </Sheet>
  );
}

function CantBody({
  status,
  deadline,
  timeOnly,
  onTime,
  onDecline,
  onPass,
  onClose,
  boss,
  initialWords,
  draft,
}: {
  status: TaskStatus;
  deadline: string | null;
  timeOnly: boolean;
  boss: { department_id: string | null } | null;
  initialWords: string | null;
  draft: DraftOf | null;
  onTime: (iso: string, words: string) => void;
  onDecline: (reason: string) => void;
  onPass: (words: string) => void;
  onClose: () => void;
}) {
  const [now] = useState(() => new Date());
  const choices = useMemo(() => timeChoices(now, deadline), [now, deadline]);
  // the refusal comes back as it was last chosen and typed (D-266) — what the person wrote after a
  // failure too, not the words of the try that failed (D-130: those, when nothing was typed since); the
  // body is born at each opening, after a tap — never on the server's page
  const [kept] = useState(() => {
    // «Нужно больше времени» from the capsule shows no refusal: a refusal kept is not brought into it
    const back = timeOnly ? null : (readDraft(draft, "reason") ?? initialWords);
    return back ? splitReason(back, [NOT_MINE, ...CANT_REASONS]) : null;
  });
  const [pick, setPick] = useState<CantPick | null>(kept?.chip ? { kind: "decline", reason: kept.chip } : null);
  const [custom, setCustom] = useState(false);
  const [customIso, setCustomIso] = useState<string | null>(null);
  const [words, setWords] = useState(kept?.words ?? "");

  const customAhead = customIso !== null && new Date(customIso).getTime() > now.getTime();
  const isTime = (iso: string) => !custom && pick?.kind === "time" && pick.iso === iso;
  const isReason = (reason: string) => pick?.kind === "decline" && pick.reason === reason;

  const label =
    pick?.kind === "time"
      ? requestButtonLabel(status, pick.iso, now)
      : pick?.kind === "decline"
        ? pick.reason === NOT_MINE
          ? bossText(TEXT.cantReturn, boss)
          : bossText(BUTTON.declineSend, boss)
        : timeOnly
          ? TEXT.cantPickTime
          : TEXT.cantPick;

  // the refusal as it would go, kept on the phone as it is chosen and typed
  const keepReason = (next: { pick?: CantPick | null; words?: string }) => {
    if (timeOnly) return;
    const chosen = next.pick !== undefined ? next.pick : pick;
    const tail = (next.words ?? words).trim();
    writeDraft(draft, "reason", chosen?.kind === "decline" ? (tail ? `${chosen.reason}. ${tail}` : chosen.reason) : tail);
  };
  const choose = (next: CantPick | null) => {
    setPick(next);
    keepReason({ pick: next });
  };

  const submit = () => {
    if (!pick) return;
    const tail = words.trim();
    if (pick.kind === "time") {
      onTime(pick.iso, tail);
      // the words went with the request for time: no refusal waits for them
      if (!timeOnly) writeDraft(draft, "reason", "");
    } else onDecline(tail ? `${pick.reason}. ${tail}` : pick.reason);
    onClose();
  };

  return (
    <div data-testid="cant-sheet">
      {timeOnly ? null : <GroupLabel>{TEXT.cantTime}</GroupLabel>}
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Chip
            key={choice.iso}
            data-testid="cant-time"
            tone={isTime(choice.iso) ? "accent" : "neutral"}
            onClick={() => {
              setCustom(false);
              choose({ kind: "time", iso: choice.iso });
            }}
          >
            {choice.label}
          </Chip>
        ))}
        <Chip
          tone={custom ? "accent" : "neutral"}
          onClick={() => {
            setCustom(true);
            choose(customAhead && customIso ? { kind: "time", iso: customIso } : null);
          }}
        >
          {TEXT.cantOtherTime}
        </Chip>
      </div>
      {custom ? (
        <div className="mt-2">
          <DateTimeField
            value={customIso}
            now={now}
            onChange={(iso) => {
              setCustomIso(iso);
              choose(iso && new Date(iso).getTime() > now.getTime() ? { kind: "time", iso } : null);
            }}
          />
          {customIso && !customAhead ? <p className="mt-1 text-[13px] leading-4 text-danger">{TEXT.cantPast}</p> : null}
        </div>
      ) : null}

      {timeOnly ? null : (
        <>
      <GroupLabel>{TEXT.cantNotMine}</GroupLabel>
      <div className="flex flex-wrap gap-2">
        <Chip data-testid="cant-pass" onClick={() => onPass(words.trim())}>
          {TEXT.cantSuggest}
        </Chip>
        <Chip tone={isReason(NOT_MINE) ? "accent" : "neutral"} onClick={() => choose({ kind: "decline", reason: NOT_MINE })}>
          {TEXT.cantNobody}
        </Chip>
      </div>

      <GroupLabel>{TEXT.cantRefuse}</GroupLabel>
      <div className="flex flex-wrap gap-2">
        {CANT_REASONS.map((reason) => (
          <Chip key={reason} data-testid="cant-reason" tone={isReason(reason) ? "accent" : "neutral"} onClick={() => choose({ kind: "decline", reason })}>
            {reason}
          </Chip>
        ))}
      </div>
        </>
      )}

      <textarea
        className={`${FIELD_CLASS} mt-4`}
        rows={2}
        placeholder={bossText(timeOnly ? TEXT.cantTimeWords : TEXT.cantWords, boss)}
        value={words}
        onChange={(event) => {
          setWords(event.target.value);
          keepReason({ words: event.target.value });
        }}
      />

      <div className="mt-3">
        {/* the card button chose; this one sends — the same word on both read as a stuck tap */}
        <Button
          block
          data-testid="cant-send"
          variant={pick?.kind === "decline" && pick.reason !== NOT_MINE ? "danger" : "primary"}
          onClick={submit}
          disabled={!pick}
        >
          {label}
        </Button>
      </div>
    </div>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-2 mt-4 font-display text-[12px] font-semibold uppercase leading-4 tracking-[0.09em] text-muted first:mt-0">{children}</p>
  );
}

/* -------------------------------------------------------------------------- */
/* «Выполнено» — the report; text is optional in this order, photo/voice next  */
/* -------------------------------------------------------------------------- */

/**
 * The handover: words, a photo and — when the work is not all done — «Сделано не всё» (D-128):
 * the director sees «сдано частично» and decides with the usual buttons.
 */
export function ReportSheet({
  open,
  onClose,
  onSubmit,
  keep,
  initialText = null,
  draft = null,
}: BaseProps & {
  /** the report of a hand-in the server failed (D-130): the field opens with it when nothing was typed since */
  initialText?: string | null;
  /**
   * Whose report for which task: what is typed waits on the phone, for this person only, until the
   * report has gone — a sheet closed, a sign-in that died, a reload give it back (D-266, `lib/tasks/drafts.ts`).
   */
  draft?: DraftOf | null;
  onSubmit: (text: string, filePath: string | null, partial: boolean) => void;
  /**
   * The handover with a photo is kept on the phone before the upload (D-130): no network at
   * the site and the report still goes — the replay uploads the photo and hands the task in
   * under the same key. `onKept` — it went to the phone, not to the server.
   */
  keep?: { taskId: string; companyId: string; userId: string; onKept: (partial: boolean) => void };
}) {
  const [text, setText] = useState(initialText ?? "");
  const [partial, setPartial] = useState(false);
  // the sheet stays mounted between openings, for one task and then another: each opening gives back
  // the words of its own task as they were last typed — written on after a failure too — else the
  // report the server failed (D-266, D-130). Read at an opening, after a tap: never on the server's page
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setText(readDraft(draft, "report") ?? initialText ?? (draft ? "" : text));
  }
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const pick = (file: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(file);
    setPreview(file ? URL.createObjectURL(file) : null);
    setError(null);
  };

  const done = () => {
    setText("");
    setPartial(false);
    pick(null);
    onClose();
  };

  const submit = async () => {
    let filePath: string | null = null;
    if (photo) {
      // the photo lands in Storage first; the status changes only when it is there (принцип 5)
      setUploading(true);
      setError(null);
      const { blob, ext } = await shrinkPhoto(photo);
      const id = crypto.randomUUID();
      const crid = crypto.randomUUID();
      // on the phone before the upload: a report made at a site without signal is not lost (D-130)
      const kept = keep
        ? await keepMedia({
            id,
            kind: "report",
            userId: keep.userId,
            companyId: keep.companyId,
            taskId: keep.taskId,
            crid,
            blob,
            mime: PHOTO_MIME[ext],
            ext,
            durationMs: null,
            text: text.trim(),
            partial,
            filePath: null,
            createdAt: new Date().toISOString(),
            attempts: 0,
          })
        : false;
      if (kept) claimMedia(id);
      try {
        filePath = await uploadPhotoBlob(blob, ext, crid);
        if (kept) {
          releaseMedia(id);
          void dropMedia(id);
        }
      } catch {
        setUploading(false);
        if (kept && keep) {
          handOverMedia(id);
          keep.onKept(partial);
          done();
          return;
        }
        setError(TEXT.photoFailed);
        return;
      }
      setUploading(false);
    }
    onSubmit(text.trim(), filePath, partial);
    done();
  };

  return (
    <Sheet open={open} onClose={onClose} title={TEXT.reportTitle}>
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip data-testid="report-partial" tone={partial ? "accent" : "neutral"} aria-pressed={partial} onClick={() => setPartial((was) => !was)}>
          {TEXT.reportPartial}
        </Chip>
      </div>
      {/* no autofocus: the words are optional, and a keyboard popping up would cover «Выполнено» — the
          one thing most people came for (D-173) */}
      <textarea
        className={FIELD_CLASS}
        rows={3}
        placeholder={partial ? TEXT.reportPartialPlaceholder : TEXT.reportPlaceholder}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          writeDraft(draft, "report", event.target.value);
        }}
      />

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={TEXT.photoPick}
        onChange={(event) => pick(event.target.files?.[0] ?? null)}
      />
      {preview ? (
        <div className="relative mt-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
          <img src={preview} alt="" className="card-in max-h-[220px] w-full rounded-[12px] border border-border object-cover" />
          <button
            type="button"
            onClick={() => pick(null)}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-bg/80 text-[16px]"
            aria-label={TEXT.photoRemove}
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-border text-[14px] text-muted transition-colors duration-[120ms] active:border-accent"
        >
          <CameraIcon /> {TEXT.photoPick}
        </button>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-[13px] leading-4 text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-3">
        <Button block onClick={submit} disabled={uploading}>
          {uploading ? TEXT.photoUploading : partial ? TEXT.reportPartialSend : BUTTON.complete}
        </Button>
      </div>
    </Sheet>
  );
}

function CameraIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* «Доработка» — the director's comment is mandatory                          */
/* -------------------------------------------------------------------------- */

export function ReworkSheet({
  open,
  onClose,
  onSubmit,
  initialText = null,
}: BaseProps & {
  onSubmit: (comment: string) => void;
  /** the comment of a return the server failed (D-130): the sheet opens with it */
  initialText?: string | null;
}) {
  const [text, setText] = useState(initialText ?? "");

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    onSubmit(value);
    setText("");
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={TEXT.reworkTitle}>
      <textarea
        className={FIELD_CLASS}
        rows={3}
        data-autofocus
        placeholder={TEXT.reworkPlaceholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="mt-3">
        <Button block variant="secondary" onClick={submit} disabled={!text.trim()}>
          {BUTTON.rework}
        </Button>
      </div>
    </Sheet>
  );
}
