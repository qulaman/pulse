"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { ACT_MS, type MascotAct, type MascotState } from "@/components/brand/Mascot";
import type { GlyphId } from "@/components/brand/mark/glyphs";
import type { ConfirmHandle } from "@/components/confirm/ConfirmInline";
import { entitiesSummary } from "@/components/confirm/format";
import type { AssistantLine } from "@/components/pulse/Assistant";
import { ERROR_THING, ERROR_VIEW, PhraseErrorButtons } from "@/components/voice/phraseErrors";
import { isSendable, whyNothingToSend } from "@/lib/confirm/entities";
import { sound } from "@/lib/sound";
import { useComposeStore } from "@/lib/store/compose";
import { useIngestStore, type IngestError } from "@/lib/store/ingest";
import { ERROR_ACT } from "@/lib/voice/stages";

import { UnparsedButtons } from "./PulseLines";
import { usePhraseThrow } from "./usePhraseThrow";

/** A recording ended too soon to say anything: the mark pinches and says this under itself, then rests. */
const TOO_SHORT_NOTE = "Скажите фразу, потом нажмите";
const TOO_SHORT_NOTE_MS = 2_200;

export type HomePhrase = {
  /** the phrase owns the screen: its cards are under the face, a tap on the face throws them */
  inHand: boolean;
  /** the cards wait for the throw (or fly): the band shows `ConfirmInline` */
  confirming: boolean;
  /** the face is listening or the phrase is on its way: what it is not about steps back (D-166) */
  listening: boolean;
  /** two cards and more: the face goes small and up, the cards take the screen (D-146) */
  crowded: boolean;
  /** the face while the phrase is in hand or did not make it; null — the screen's own face */
  face: MascotState | null;
  /** the words over the face for the phrase: «Понял так: …», «Не разобрал…», a failure */
  lines: AssistantLine[] | null;
  /** what was heard, in the speaker's bubble, over a failure or «не разобрал» */
  said: string | null;
  /** the ways out under those words */
  buttons: ReactNode;
  /** what the failure is about, held in the ring (a muted microphone, the card that cannot go) */
  thing: GlyphId | null;
  /** the mark's own short word under it — «Скажите фразу, потом нажмите» */
  note: string | null;
  /** what the lever says a tap does while the phrase is in hand */
  label: string | undefined;
  /** the face was tapped with the phrase in hand: throw it — or open «Кому?» when nothing is ready */
  tap: () => void;
};

/**
 * The phrase said to the face on a home screen (D-60, D-211, D-212) — the voice pulled down out of
 * the mark or a line typed up out of it, one pipeline (`useIngestStore`) and one parser: it plays on
 * the face, its cards come under it, a tap on the face throws them (D-36 — never by itself), a failure
 * is said in words over the mark with its ways out and the mark holds what it is about. A head of a
 * department gives tasks so from their Пульс (D-222); the director's Пульс does the same in its own
 * page. `enabled` false — the screen gives nothing: nothing here plays, says or answers a tap.
 */
export function useHomePhrase({
  enabled,
  play,
  pointsEnabled,
  confirmRef,
}: {
  enabled: boolean;
  play: (act: MascotAct) => void;
  pointsEnabled: boolean;
  /** the screen's `ConfirmInline` under the face: a tap throws its cards */
  confirmRef: RefObject<ConfirmHandle | null>;
}): HomePhrase {
  const stage = useIngestStore((state) => state.stage);
  const ingestError = useIngestStore((state) => state.error);
  const entities = useIngestStore((state) => state.entities);
  const requestId = useIngestStore((state) => state.clientRequestId);
  const heard = useIngestStore((state) => state.transcript);
  const notice = useIngestStore((state) => state.notice);
  const resetIngest = useIngestStore((state) => state.reset);
  const retryIngest = useIngestStore((state) => state.retry);
  const startManual = useIngestStore((state) => state.startManual);

  const { throwing, cheering, startThrow } = usePhraseThrow();
  const [oops, setOops] = useState<MascotAct | null>(null);
  const oopsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const confirming = enabled && (stage === "confirm" || stage === "sending") && entities.length > 0;
  const inHand = confirming || (enabled && throwing);
  const unparsed = enabled && stage === "confirm" && entities.length === 0 && heard.trim() !== "";
  // «Слишком коротко» is a pinch and a word under the face, never words over it
  const failed = enabled && stage === "error" && ingestError !== null && ingestError.code !== "record_too_short" ? ingestError : null;
  const sendableCount = entities.filter((entity) => isSendable(entity, pointsEnabled)).length;
  const listening = enabled && (stage === "recording" || stage === "uploading" || stage === "transcribing" || stage === "parsing");

  // each failure plays its act once — the error object is new with every failure
  const playedError = useRef<IngestError | null>(null);
  useEffect(() => {
    if (!enabled || stage !== "error" || !ingestError || ingestError.code === "record_too_short" || playedError.current === ingestError) return;
    playedError.current = ingestError;
    const act = ERROR_ACT[ingestError.code];
    play(act);
    setOops(act);
    if (oopsTimer.current) clearTimeout(oopsTimer.current);
    oopsTimer.current = setTimeout(() => setOops(null), ACT_MS[act]);
  }, [enabled, stage, ingestError, play]);
  // too short to say anything: the pinch, a word under the face, and the face is free at once
  useEffect(() => {
    if (!enabled) return;
    return useIngestStore.subscribe((current, previous) => {
      if (current.stage !== previous.stage && current.stage !== "idle" && current.stage !== "error") setNote(null);
      if (current.stage !== "error" || current.error?.code !== "record_too_short" || current.error === previous.error) return;
      play("pinch");
      setOops("pinch");
      if (oopsTimer.current) clearTimeout(oopsTimer.current);
      oopsTimer.current = setTimeout(() => setOops(null), ACT_MS.pinch);
      setNote(TOO_SHORT_NOTE);
      if (noteTimer.current) clearTimeout(noteTimer.current);
      noteTimer.current = setTimeout(() => setNote(null), TOO_SHORT_NOTE_MS);
      // after this round of the store's listeners: a reset inside it would reach the rest out of order
      queueMicrotask(() => {
        if (useIngestStore.getState().error?.code === "record_too_short") useIngestStore.getState().reset();
      });
    });
  }, [enabled, play]);
  // no network: the phrase stays on the phone and goes by itself (D-130) — the phone held up for signal
  useEffect(() => {
    if (!enabled) return;
    return useIngestStore.subscribe((current, previous) => {
      if (current.stage !== "kept" || previous.stage === "kept") return;
      play("signal");
      setOops("signal");
      if (oopsTimer.current) clearTimeout(oopsTimer.current);
      oopsTimer.current = setTimeout(() => setOops(null), ACT_MS.signal);
    });
  }, [enabled, play]);
  useEffect(
    () => () => {
      if (oopsTimer.current) clearTimeout(oopsTimer.current);
      if (noteTimer.current) clearTimeout(noteTimer.current);
    },
    [],
  );
  // «не разобрал» plays the moment the parse comes back empty, once per phrase
  const playedUnparsed = useRef<string | null>(null);
  useEffect(() => {
    if (!unparsed || !requestId || playedUnparsed.current === requestId) return;
    playedUnparsed.current = requestId;
    play("scratch");
    sound("refuse");
  }, [unparsed, requestId, play]);

  // the face while the phrase is in hand: throwing, glad once it has landed, offering the cards or
  // puzzled; a failure keeps it awake while its words are up; «не разобрал» — thinking
  const face: MascotState | null = !enabled
    ? null
    : throwing
      ? "sending"
      : cheering
        ? "celebrating"
        : confirming
          ? sendableCount > 0
            ? "offering"
            : "thinking"
          : stage === "error" || oops !== null
            ? "calm"
            : unparsed
              ? "thinking"
              : null;

  const lines = useMemo<AssistantLine[] | null>(() => {
    if (!enabled) return null;
    if (inHand) {
      const said: AssistantLine[] = [
        {
          id: `confirm:${requestId ?? "draft"}:${entities.length}:${sendableCount}:${throwing ? "fly" : "wait"}`,
          text: throwing ? "Отправляю…" : `Понял так: ${entitiesSummary(entities)}.${sendableCount > 0 ? "" : ` ${whyNothingToSend(entities, pointsEnabled)}`}`,
          tone: sendableCount > 0 ? "ok" : "warn",
        },
      ];
      // what the server left out of the phrase, in its words (a head's — D-222)
      if (notice && !throwing) said.push({ id: `notice:${requestId ?? ""}`, text: `${notice}: остальное не взял.`, tone: "warn" });
      return said;
    }
    if (unparsed) return [{ id: `unparsed:${requestId ?? ""}`, text: "Не разобрал: не нашёл здесь задачи.", tone: "warn" }];
    if (failed) return [{ id: `failed:${requestId ?? ""}:${failed.code}`, text: failed.message ?? ERROR_VIEW[failed.code].line, tone: "warn" }];
    return null;
  }, [enabled, inHand, requestId, entities, sendableCount, throwing, pointsEnabled, notice, unparsed, failed]);

  const failedCode = failed?.code ?? null;
  const buttons = useMemo(() => {
    const write = () => useComposeStore.getState().request(useIngestStore.getState().transcript);
    if (unparsed) return <UnparsedButtons onFix={write} onManual={startManual} onClose={resetIngest} />;
    if (failedCode) return <PhraseErrorButtons code={failedCode} onRetry={() => void retryIngest()} onManual={startManual} onWrite={write} onClose={resetIngest} />;
    return null;
  }, [unparsed, failedCode, startManual, resetIngest, retryIngest]);

  return {
    inHand,
    confirming,
    listening,
    crowded: confirming && entities.length >= 2,
    face,
    lines,
    said: unparsed ? heard : failed && heard.trim() ? heard : null,
    buttons,
    thing: failedCode ? ERROR_THING[failedCode] : null,
    note,
    label: inHand ? (sendableCount > 0 ? "Маскот: нажмите — отправить" : "Маскот: нажмите — указать, кому") : undefined,
    tap: () => {
      if (confirmRef.current?.throwBatch()) startThrow();
    },
  };
}
