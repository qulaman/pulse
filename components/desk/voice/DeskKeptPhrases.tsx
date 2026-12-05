"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { useReplayRounds } from "@/lib/offline/rounds";
import { bindIngestOwner, useIngestStore } from "@/lib/store/ingest";
import { pluralRu } from "@/lib/text/plural";
import { voiceApi } from "@/lib/voice/api";
import { dropPhrase, isReady, listPhrases, patchPhrase, subscribeKept, wasParkedHere, type KeptPhrase } from "@/lib/voice/kept";
import { replayRound, withPhraseLock } from "@/lib/voice/keptReplay";

/** The order line and its panel are free for a kept phrase to come back to. */
function faceFree(): boolean {
  const stage = useIngestStore.getState().stage;
  return stage === "idle" || stage === "kept";
}

/** «Запись 14:05», «Текст вчера 18:20» — today goes without the word. */
function label(phrase: KeptPhrase): string {
  const when = humanAqtobe(new Date(phrase.createdAt)).replace(/^сегодня /, "");
  return `${phrase.source === "voice" ? "Запись" : "Текст"} ${when}`;
}

/**
 * The phrases this computer keeps (D-130, principle 5) — the desk's half of the phone's
 * `KeptPhrases`: the director's phrase is written to the browser before anything leaves it (the
 * ingest store keeps it once its owner is bound), and the replay carries what is left on its way —
 * on start, when the network is back, when the tab comes to the front, on a slow beat. A phrase
 * this tab parked comes back into the order line's panel by itself once its cards are ready (the
 * director saw «разберу, как появится сеть»); one that waits for him from an earlier visit says so
 * once in a toast with «Открыть» — the desk has no pill over a tab bar.
 */
export function DeskKeptPhrases({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  // a phrase that waits for the director is said once per tab
  const told = useRef(new Set<string>());
  const tell = (phrase: KeptPhrase) => {
    if (told.current.has(phrase.id)) return;
    told.current.add(phrase.id);
    toast(`${label(phrase)} ждёт вас`, {
      lifetimeMs: 10_000,
      action: {
        label: "Открыть",
        onClick: () => {
          if (!useIngestStore.getState().restore(phrase)) toast("Сначала закончите с текущей фразой");
        },
      },
    });
  };
  const tellRef = useRef(tell);
  useEffect(() => {
    tellRef.current = tell;
  });

  // bound at once: a phrase begun before its owner is known is not kept
  useEffect(() => {
    bindIngestOwner(userId);
  }, [userId]);

  useReplayRounds(
    async (alive) => {
      const { sent, ready } = await replayRound(userId, { api: voiceApi, patch: patchPhrase, drop: dropPhrase }, { lock: withPhraseLock });
      if (!alive()) return;
      if (sent > 0) {
        toast(sent === 1 ? "Отправил то, что ждало связи" : `Отправил ${sent} ${pluralRu(sent, ["пачку", "пачки", "пачек"])}, что ждали связи`);
        void queryClient.invalidateQueries({ queryKey: ["tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["notes"] });
        void queryClient.invalidateQueries({ queryKey: ["ether"] });
        void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      }
      const back = ready.find((phrase) => wasParkedHere(phrase.id));
      if (!back) return;
      // the line is busy with another phrase, or the tab is away: it waits for a press instead
      if (faceFree() && document.visibilityState === "visible" && useIngestStore.getState().restore(back)) return;
      tellRef.current(back);
    },
    // the line parked a phrase just now: a network that is back already takes it at once
    { on: userId, exclusive: true, extra: subscribeKept },
  );

  // a phrase that waits for the director (its cards, or a step the server refused) from an earlier
  // visit or another tab; this tab's parked one with its cards ready comes back by the round above
  useEffect(() => {
    let alive = true;
    const look = async () => {
      const phrases = await listPhrases(userId);
      if (!alive) return;
      const live = useIngestStore.getState().keptId;
      for (const phrase of phrases) {
        // the one in the line right now is the line's business
        if (phrase.id === live || !isReady(phrase) || (wasParkedHere(phrase.id) && !phrase.failure)) continue;
        tellRef.current(phrase);
      }
    };
    void look();
    const off = subscribeKept(() => void look());
    return () => {
      alive = false;
      off();
    };
  }, [userId]);

  return null;
}
