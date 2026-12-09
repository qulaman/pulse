"use client";

import { notifyManager, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { MiniMark, type MiniState } from "@/components/brand/MiniMark";
import { useOnline } from "@/lib/useOnline";

import { humanAqtobe } from "@/lib/ai/time";
import { queueStateOf, queueWords, saysSent, type CallState } from "@/lib/api/deadline";
import { latestFetch } from "@/lib/offline/persist";
import { outboxSilentSize, outboxSize, outboxTurnedDown, stateOfCall, subscribeOutbox, turnsWaiting } from "@/lib/outbox";
import { countMedia, subscribeMedia } from "@/lib/media/pending";
import { countOnTheirWay, subscribeKept } from "@/lib/voice/kept";

/** When the data on the screens was last fetched — live: the phone's copy comes back after the first paint (D-127). */
function useLatestFetch(): number | null {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    // scheduled: a cache write in another component's render (RoleScope seeds `me`) reaches us after it
    (onChange) => queryClient.getQueryCache().subscribe(() => notifyManager.schedule(onChange)),
    () => latestFetch(queryClient),
    () => null,
  );
}

/**
 * What waits for the network outside the mutation cache (D-130): the outbox a closed session
 * left, the director's phrases the phone keeps, and the files of threads.
 */
function useWaitingOnPhone(): { outbox: number; silent: number; phrases: number } {
  const [counts, setCounts] = useState({ outbox: 0, silent: 0, phrases: 0 });
  useEffect(() => {
    let alive = true;
    const read = async () => {
      // the director's phrases and the files of threads (voice, photos, a report with a photo)
      const [phrases, media] = await Promise.all([countOnTheirWay(), countMedia()]);
      if (alive) setCounts({ outbox: outboxSize(), silent: outboxSilentSize(), phrases: phrases + media });
    };
    void read();
    const offOutbox = subscribeOutbox(() => void read());
    const offKept = subscribeKept(() => void read());
    const offMedia = subscribeMedia(() => void read());
    return () => {
      alive = false;
      offOutbox();
      offKept();
      offMedia();
    };
  }, []);
  return counts;
}

/**
 * The network and the taps waiting for it; while `shown`, the top line belongs to this banner.
 * `state` — how the queue stands, from the very states the cards say (`queueStateOf`, D-266): on its
 * way, waiting for the network, or waiting for a server that got a tap and did not answer in time.
 */
export function useSendQueue(): { isOnline: boolean; paused: number; state: CallState; shown: boolean } {
  const isOnline = useOnline();
  // taps made without network wait in the mutation cache (QueryProvider, networkMode offlineFirst)
  const calls = useMutationState({
    filters: { status: "pending" },
    select: (m) => ({ state: m.state }),
  });
  // a call waiting for an earlier one of its task is in the queue, in that call's state (D-266):
  // drawn again when a call starts or stops waiting
  useSyncExternalStore(subscribeOutbox, turnsWaiting, () => 0);
  const states = calls.map((call) => stateOfCall(call, calls));
  const inMemory = states.filter((state) => state !== "sending").length;
  // a paused tap is in the outbox too: the larger of the two, not their sum
  const onPhone = useWaitingOnPhone();
  const paused = Math.max(inMemory, onPhone.outbox) + onPhone.phrases;
  const state = queueStateOf({ isOnline, calls: states, kept: { silent: onPhone.silent, offline: onPhone.outbox - onPhone.silent } });
  return { isOnline, paused, state, shown: !isOnline || paused > 0 };
}

/** How long «Отправил» stays once the queue has emptied: the mark's one beat, then the line goes. */
const SENT_MS = 1_400;

/**
 * The queue was being sent and has just emptied, all of it taken: true for a moment, so the line can
 * say so with one beat of the mark before it goes. Coming back online with nothing waiting is not such
 * a moment, nor a queue whose last tap the server refused or failed (`turnedDown` grew meanwhile) —
 * that one says itself: its plaque, its kept message (D-266).
 */
function useJustSent(draining: boolean, isOnline: boolean, turnedDown: number): boolean {
  const [was, setWas] = useState(draining);
  const [since, setSince] = useState(turnedDown);
  const [sent, setSent] = useState(false);
  if (was !== draining) {
    setWas(draining);
    setSince(turnedDown);
    setSent(saysSent({ was, draining, isOnline, turnedDown, since }));
  }
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), SENT_MS);
    return () => clearTimeout(timer);
  }, [sent]);
  return sent;
}

/**
 * A thin line at the top while the phone has no network: the assistant's own words
 * (docs/DESIGN.md §4 «Оффлайн»), no red, no exclamation. Layout stays put — the line
 * overlays the header instead of pushing it. The mascot's small self says the same in one look
 * (D-209): it stands while there is no network, is at work while the queue goes out, and beats once
 * when the last of it has gone — «Отправил», and the line leaves.
 */
export function OfflineBanner() {
  const { isOnline, paused, state, shown } = useSendQueue();
  const fetchedAt = useLatestFetch();
  const turnedDown = useSyncExternalStore(subscribeOutbox, outboxTurnedDown, () => 0);
  const sent = useJustSent(isOnline && paused > 0, isOnline, turnedDown);
  const sending = state === "sending";
  if (!shown && !sent) return null;
  // nothing to send and no network: say how old the screen is — it is the phone's copy (D-127)
  const at = state === "offline" && paused === 0 ? fetchedAt : null;
  // one short line whatever waits (D-266): the card of each tap says the same state in its own words
  const text = !shown
    ? "Отправил"
    : paused > 0
      ? queueWords(state, paused)
      : at
        ? `Нет связи · данные на ${humanAqtobe(new Date(at)).replace(/^сегодня /, "")}`
        : "Нет связи. Отправлю, как появится";
  const [mark, tone]: [MiniState, string | undefined] = !shown
    ? ["done", "var(--ok)"]
    : sending
      ? ["busy", "var(--accent)"]
      : ["still", undefined];
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
      // one slim line in the head's first row (the date, the company's name): a screen's title under it stays clear (D-266)
      style={{ top: "calc(2px + env(safe-area-inset-top))" }}
    >
      <p className="card-in flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3 py-1 text-[13px] leading-4 text-muted" style={{ boxShadow: "var(--shadow-raised)" }}>
        <MiniMark state={mark} size={14} tone={tone} />
        {text}
      </p>
    </div>
  );
}
