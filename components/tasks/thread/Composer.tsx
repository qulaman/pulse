"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { toast } from "@/components/ui/Toast";
import { PHOTO_MIME, shrinkPhoto, uploadPhotoBlob } from "@/lib/files/photo";
import { haptic } from "@/lib/haptics";
import { sound } from "@/lib/sound";
import { claimMedia, dropMedia, handOverMedia, keepMedia, releaseMedia, type PendingMedia } from "@/lib/media/pending";
import { showKeptMedia } from "@/lib/media/show";
import type { TaskActions } from "@/lib/tasks/mutations";
import { useMe } from "@/lib/tasks/queries";
import { TEXT } from "@/lib/tasks/status-text";
import { fitHeight } from "@/lib/ui/fitHeight";
import { holdUpdate, useUpdateHold } from "@/lib/update/client";
import { voiceApi } from "@/lib/voice/api";
import { createRecorder, extForMime, MicUnavailableError, type Recorder } from "@/lib/voice/recorder";

/** Slide the finger this far off the microphone and the recording is forgotten. */
const CANCEL_DISTANCE_PX = 60;
/** Shorter than this is a slip of the thumb, not a message. */
const MIN_RECORDING_MS = 700;
/**
 * A reply in a thread is ten seconds, and the counter says so from the first one
 * (D-66). The cap is what makes a voice message answerable at a glance: the
 * director hears the whole thing in the time it takes to read a line.
 */
const MAX_RECORDING_SEC = 10;
const MAX_RECORDING_MS = MAX_RECORDING_SEC * 1000;
/** Five lines of the field (22px each) plus its padding — past that the words scroll. */
const MAX_FIELD_PX = 5 * 22 + 24;
/** How long «hold it» stays over the microphone after a tap too short to record (D-173). */
const HOLD_HINT_MS = 2500;

type Props = {
  taskId: string;
  companyId: string;
  actions: TaskActions;
  /** The reply line on a card: one row, no fixed position, no keyboard handling. */
  inline?: boolean;
  /** The employee answers from a building site: the microphone comes first (D-64 §5). */
  micFirst?: boolean;
  /** Something was sent from here — the thread scrolls to the end. */
  onSent?: () => void;
};

/**
 * Writing in a thread: words, a photo, or a held microphone — the same gesture as the
 * mascot (hold to speak, release to send, slide away to forget). The recording is
 * uploaded and posted as a message BEFORE the transcript is asked for (принцип 5): if
 * STT fails the thread still holds the voice, and the words arrive later over Realtime.
 * The field is never blocked while something is sending — the row carries its own clock.
 */
export function Composer({ taskId, companyId, actions, inline = false, micFirst = false, onSent }: Props) {
  const [draft, setDraft] = useState("");
  const [recording, setRecording] = useState(false);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [left, setLeft] = useState(MAX_RECORDING_SEC);
  // a tap on the microphone records nothing: it says how it works instead of staying silent (D-173)
  const [holdHint, setHoldHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<Recorder | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const armed = useRef(false);
  // each press of the microphone gets a number: a microphone still starting for an earlier press
  // lets itself go when a newer press has come (as the face's pipeline does, lib/store/ingest.ts)
  const press = useRef(0);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  // the timer fires outside React's render, so the slide-to-cancel state it reads
  // has to be a ref — a stale closure would send a recording meant to be forgotten
  const cancelling = useRef(false);
  // a voice reply or a photo is carried by this page until it is uploaded: an app update waits (D-115)
  useUpdateHold(recording || uploading);
  const me = useMe().data;
  const queryClient = useQueryClient();

  /**
   * A file of the thread goes on the phone before it goes anywhere else (principle 5, D-130):
   * sent now if the network is there; otherwise it stands in the thread «ждёт связи» and the
   * replay (components/MediaReplay.tsx) sends it later under the same id. «failed» — nothing
   * could keep it (no IndexedDB here): the old «не отправилось» is the way out.
   */
  const sendFile = async (item: PendingMedia, upload: () => Promise<string>, send: (filePath: string) => void): Promise<"sent" | "kept" | "failed"> => {
    const kept = me ? await keepMedia(item) : false;
    if (kept) claimMedia(item.id);
    try {
      const filePath = await upload();
      send(filePath);
      if (kept) {
        releaseMedia(item.id);
        void dropMedia(item.id);
      }
      return "sent";
    } catch {
      if (!kept || !me) return "failed";
      showKeptMedia(queryClient, item, me);
      handOverMedia(item.id);
      return "kept";
    }
  };

  const mediaOf = (fields: Pick<PendingMedia, "kind" | "blob" | "mime" | "ext" | "durationMs" | "text">): PendingMedia => ({
    ...fields,
    id: crypto.randomUUID(),
    userId: me?.userId ?? "",
    companyId,
    taskId,
    crid: crypto.randomUUID(),
    partial: false,
    filePath: null,
    createdAt: new Date().toISOString(),
    attempts: 0,
  });

  const stopTicking = () => {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
  };

  // leaving mid-recording (the row went away, the person stepped back): the timer stops and the
  // microphone is let go — nobody is left to send what it would record
  useEffect(
    () => () => {
      stopTicking();
      // a microphone still starting finds the finger «lifted» and lets itself go
      armed.current = false;
      recorder.current?.cancel();
      recorder.current = null;
    },
    [],
  );

  const showHoldHint = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHoldHint(true);
    hintTimer.current = setTimeout(() => setHoldHint(false), HOLD_HINT_MS);
  };
  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  // the row grows with the words instead of handing them a native scrollbar and a resize
  // grip — neither belongs in this design; past five lines the text scrolls with no bar.
  // `fitHeight`: in a sheet the thread scrolls right above the field, and a field shrunk to
  // measure it let WebKit clamp that scroll on every letter
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const frame = el.offsetHeight - el.clientHeight; // borders: height is border-box
    fitHeight(el, MAX_FIELD_PX, frame);
  }, [draft]);

  const sendText = () => {
    const text = draft.trim();
    if (!text) return;
    actions.sendMessage({ taskId, companyId, text });
    setDraft("");
    onSent?.();
  };

  const pickPhoto = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const { blob, ext } = await shrinkPhoto(file);
      const text = draft.trim();
      const item = mediaOf({ kind: "photo", blob, mime: PHOTO_MIME[ext], ext, durationMs: null, text });
      // the photo is in Storage before the message exists — a caption without a picture
      // would be the one thing the thread could not repair
      const result = await sendFile(
        item,
        () => uploadPhotoBlob(blob, ext, item.crid),
        (filePath) => actions.sendMessage({ id: item.id, taskId, companyId, text, filePath, type: "photo" }),
      );
      if (result === "failed") {
        toast(TEXT.photoFailed);
        return;
      }
      if (result === "kept") toast("Нет связи. Фото отправлю, как появится");
      setDraft("");
      onSent?.();
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const stopRecording = async (cancelled: boolean) => {
    const active = recorder.current;
    recorder.current = null;
    stopTicking();
    setRecording(false);
    setCancelArmed(false);
    setLeft(MAX_RECORDING_SEC);
    if (!active) return;
    if (cancelled) {
      active.cancel();
      return;
    }
    // taken before the first await: the recording hold above lets go on this render, and
    // until the upload is done the voice lives only in this page (D-115)
    const release = holdUpdate();
    try {
      await sendVoice(active);
    } finally {
      release();
    }
  };

  const sendVoice = async (active: Recorder) => {
    let audio;
    try {
      audio = await active.stop();
    } catch {
      toast("Не записалось. Попробуйте ещё раз");
      return;
    }
    if (audio.durationMs < MIN_RECORDING_MS) {
      showHoldHint();
      return;
    }
    sound("recStop");

    const ext = extForMime(audio.mime);
    // the length travels with the message so the player can draw a wave and count the
    // seconds down without downloading anything (MediaRecorder files lie about duration)
    const durationMs = Math.min(audio.durationMs, MAX_RECORDING_MS);
    const item = mediaOf({ kind: "voice", blob: audio.blob, mime: audio.mime, ext, durationMs, text: "" });
    const result = await sendFile(
      item,
      async () => {
        const upload = await voiceApi.uploadUrl({ ext, context: "task_message", client_request_id: item.crid });
        await voiceApi.uploadAudio({ signed_url: upload.signed_url, blob: audio.blob, mime: audio.mime });
        return upload.audio_path;
      },
      (filePath) =>
        actions.sendMessage({ id: item.id, taskId, companyId, text: "", filePath, type: "voice", meta: { duration_ms: durationMs } }),
    );
    if (result === "failed") {
      toast("Голосовое не отправилось");
      return;
    }
    if (result === "kept") toast("Нет связи. Голосовое отправлю, как появится");
    onSent?.();
  };

  const onPointerDown = async (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (recording || uploading) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHoldHint(false);
    start.current = { x: event.clientX, y: event.clientY };
    armed.current = true;
    const mine = ++press.current;
    // before the microphone is asked for: a sound played while it records would be in the message (D-204)
    sound("recStart");
    const active = createRecorder();
    try {
      await active.start();
    } catch (error) {
      // a newer press owns the microphone now: this one leaves quietly
      if (mine !== press.current) return;
      armed.current = false;
      toast(error instanceof MicUnavailableError ? "Микрофон недоступен" : "Нет доступа к микрофону");
      return;
    }
    // a tap and then a hold while the microphone was still starting: the hold records, the tap's
    // microphone is let go — never two recorders, never one left on with nobody to stop it
    if (mine !== press.current) {
      active.cancel();
      return;
    }
    // the finger was lifted while the microphone was still starting (or permission was asked)
    if (!armed.current) {
      active.cancel();
      showHoldHint();
      return;
    }
    // whatever recorded before is gone for good (it cannot be: a press is refused while recording)
    if (recorder.current && recorder.current !== active) recorder.current.cancel();
    recorder.current = active;
    cancelling.current = false;
    setRecording(true);
    setLeft(MAX_RECORDING_SEC);
    haptic(15);

    // ten and out: at zero the recording stops and goes on its own, finger still down
    const startedAt = Date.now();
    stopTicking();
    ticker.current = setInterval(() => {
      const remaining = MAX_RECORDING_MS - (Date.now() - startedAt);
      if (remaining <= 0) {
        haptic(15);
        void stopRecording(cancelling.current);
        return;
      }
      setLeft(Math.ceil(remaining / 1000));
    }, 100);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!recording) return;
    const dx = Math.abs(event.clientX - start.current.x);
    const dy = Math.abs(event.clientY - start.current.y);
    cancelling.current = Math.max(dx, dy) > CANCEL_DISTANCE_PX;
    setCancelArmed(cancelling.current);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const dx = Math.abs(event.clientX - start.current.x);
    const dy = Math.abs(event.clientY - start.current.y);
    armed.current = false;
    void stopRecording(Math.max(dx, dy) > CANCEL_DISTANCE_PX);
  };

  const photoButton = (
    <button
      type="button"
      aria-label={TEXT.photoPick}
      disabled={uploading}
      onClick={() => fileInput.current?.click()}
      // a whole thumb (44 px, D-173); the «+» is named «Добавить фото» for a screen reader
      className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[12px] text-muted transition-transform duration-[120ms] active:scale-[0.94]"
    >
      {uploading ? (
        <span className="text-[12px] leading-4">…</span>
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      )}
    </button>
  );

  const sendButton = (
    <button
      type="button"
      onClick={sendText}
      aria-label="Отправить"
      className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-accent text-bg transition-transform duration-[120ms] active:scale-[0.94]"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 12h15M13 6l6 6-6 6" />
      </svg>
    </button>
  );

  const voiceButton = (
    <button
      type="button"
      aria-label={recording ? `Идёт запись, осталось ${left} с` : `Записать голосовое, до ${MAX_RECORDING_SEC} секунд`}
      onPointerDown={(event) => void onPointerDown(event)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ touchAction: "none" }}
      className={`relative flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full transition-transform duration-[120ms] ${
        recording ? (cancelArmed ? "scale-110 bg-danger text-bg" : "scale-110 bg-accent text-bg") : "bg-surface-2 text-text"
      }`}
      data-recording={recording ? "true" : "false"}
      data-left={recording ? left : undefined}
    >
      {recording ? (
        <>
          {/* the ring drains over the same ten seconds the number counts, so the thumb
              sees the end coming without reading a digit */}
          <svg className="absolute inset-0 -rotate-90" width="44" height="44" viewBox="0 0 44 44" aria-hidden>
            <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
            <circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="113"
              style={{ animation: `voice-countdown ${MAX_RECORDING_SEC}s linear forwards` }}
            />
          </svg>
          <span className="nums text-[15px] font-semibold leading-none">{left}</span>
        </>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      )}
    </button>
  );

  // typing turns the microphone into «Отправить»: one place, never two buttons at once
  const voiceOrSend = draft.trim() ? sendButton : voiceButton;

  const textField = (
    <textarea
      ref={field}
      className="no-bar min-h-[44px] flex-1 resize-none overflow-y-auto field px-3 py-3 text-[16px] leading-[22px] outline-none placeholder:text-muted focus:border-accent"
      rows={1}
      placeholder={
        recording
          ? cancelArmed
            ? "Отпустите — отменю"
            : `Говорите… ${left} с`
          : TEXT.composerPlaceholder
      }
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) sendText();
      }}
    />
  );

  return (
    <div className={`relative flex items-end gap-2 ${inline ? "" : "mx-auto max-w-lg"}`} data-testid="composer">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={TEXT.photoPick}
        onChange={(event) => void pickPhoto(event.target.files?.[0] ?? null)}
      />
      {/* «hold it», over the microphone where the thumb is — in the field it wrapped and was cut on a
          360 px phone; the live region below reads it out */}
      {holdHint ? (
        <span
          aria-hidden
          data-testid="composer-hold-hint"
          className={`pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-full border border-border bg-surface-2 px-3 py-1.5 text-[13px] font-semibold leading-4 text-text shadow-lg ${
            micFirst ? "left-0" : "right-0"
          }`}
        >
          {TEXT.holdToRecord}
        </span>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {holdHint ? TEXT.holdToRecord : ""}
      </span>
      {/* on a site the thumb finds the microphone first; at a desk the photo does */}
      {micFirst ? voiceOrSend : photoButton}
      {textField}
      {micFirst ? photoButton : voiceOrSend}
    </div>
  );
}
