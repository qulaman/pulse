"use client";

import Link from "next/link";
import { useMemo, useRef } from "react";

import { ActionButton, Badge, Glide, GlideList, Kicker, ToneCard, usePick, useStamps } from "@/components/home/kit";
import { markSound } from "@/components/home/kit/feel";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { useAcknowledge, useEther } from "@/lib/ether/queries";
import { shortName } from "@/lib/people/names";
import type { Me } from "@/lib/tasks/queries";
import { pluralRu } from "@/lib/tasks/status-text";
import { useNow } from "@/lib/useNow";

/**
 * «Эфир» on the very top of the home screen (D-264) — only while there is a word to everyone the
 * person has not said «Ознакомился» to: the word itself, its recording, and «Ознакомился» right
 * on the card, one tap. With nothing new there is no card and it holds no room. Several unread
 * come one at a time, the oldest first — the order they were said in; the count of the rest is on
 * the card. It reads everything itself by `me`: the head's home mounts the same card first. The card
 * comes and goes the way every card of the home does (`Glide`); «Ознакомился» is answered where the
 * card stood — the stamp of a tick over data already written.
 *
 * The card is a plain surface with a gold sign and a thin gold edge, not a wash of colour: a word to
 * everyone is not an order, and must not read as one among the amber cards under it.
 *
 * `compact` — something under it waits for the person's own tap (an order to take, a decision): the
 * card stays first and whole in meaning, but takes less of the first screen — «Ознакомился» moves up
 * into its head beside who said the word, the word keeps three lines. `compact="tight"` — the screen
 * under it is at its heaviest (a head's late tasks and a decision at once): the word keeps one line,
 * the card is under 100 px. On any card a tap on the word unfolds what its lines cut.
 *
 * `quiet` — the screen has a main deed with its own key: «Ознакомился» is drawn as the neutral plate,
 * not in the accent, which is that one key's (on a compact card always — the deed under it calls).
 */
export function EtherNews({ me, compact = false, quiet = false }: { me: Me; compact?: boolean | "tight"; quiet?: boolean }) {
  const tight = compact === "tight";
  const meId = me.userId;
  const ether = useEther();
  const acknowledge = useAcknowledge(meId);
  const now = useNow();
  // the feed is newest first; what was said earlier is read earlier
  const unread = useMemo(() => (ether.data ?? []).filter((item) => !item.acks.some((ack) => ack.user_id === meId)).reverse(), [ether.data, meId]);
  // a second tap in the same frame, while the card is still leaving, sends nothing (principle 7)
  const sending = useRef<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const { stamp, layer } = useStamps();
  const item = unread[0] ?? null;
  const more = unread.length - 1;
  // the word opened in full; a new word starts folded. Kept in the homes' memory: the way to an order's
  // screen and back finds the word as it was left, in the first frame (`kit/memory`)
  const [opened, setOpened] = usePick("home:ether", null);
  const said = item ? humanAqtobe(new Date(item.created_at), now) : "";
  // beside the key of a compact card there is room for the hour alone: «сегодня» is what a bare hour means
  const whoWhen = item ? `${shortName(item.author?.full_name) || "Директор"} · ${compact ? said.replace(/^сегодня /, "") : said}` : "";
  const rest =
    item && more > 0 ? (
      <Link href="/ether" className="nums relative -my-2 flex min-h-[44px] shrink-0 items-center text-[13px] font-semibold leading-4 text-muted" data-testid="home-ether-more">
        ещё {more} {pluralRu(more, ["новое", "новых", "новых"])} ›
        <HapticSwitch />
      </Link>
    ) : null;
  // the word itself is the way to all of it: a tap unfolds what the card's lines cut, so nobody
  // says «Ознакомился» to half a word; its tap target is 44 px even on one line
  const word = (clamp: string, type: string) =>
    item ? (
      <button type="button" onClick={() => setOpened(opened === item.id ? null : item.id)} aria-expanded={opened === item.id} className="relative -my-[11px] block w-full py-[11px] text-left">
        <span className={`${opened === item.id ? "block" : clamp} whitespace-pre-line font-medium text-text ${type}`} data-testid="home-ether-text">
          {item.transcript}
        </span>
        <HapticSwitch />
      </button>
    ) : null;
  const ack = item ? (
    <ActionButton
      size={compact ? "md" : "lg"}
      icon="check"
      block={!compact}
      className={compact ? "shrink-0 !px-3.5" : ""}
      look={compact || quiet ? "tonal" : undefined}
      tone="gold"
      testId="home-ether-ack"
      onClick={() => {
        if (sending.current === item.id) return;
        sending.current = item.id;
        // heard at the tap, beside the write (`kit/feel`); the tap's own tick is the touch
        markSound();
        stamp({ icon: "check", tone: "gold" }, card.current);
        // written at once (the cache says «ознакомился» before the server does); the card leaves over it
        acknowledge.mutate(item.id, {
          onError: () => {
            sending.current = null;
          },
        });
      }}
    >
      Ознакомился
    </ActionButton>
  ) : null;

  return (
    <>
      <GlideList>
        {item ? (
          <Glide key={item.id} ref={card} testId="home-ether">
          {compact ? (
            <ToneCard tone="gold" weight="quiet" className={tight ? "px-3.5 py-2.5" : "px-3.5 py-3"}>
              <div className="flex items-center gap-2.5" data-announcement={item.id} data-compact={tight ? "tight" : ""}>
                <Badge icon="megaphone" tone="gold" size={36} ping />
                <div className="min-w-0 flex-1">
                  <Kicker tone="gold">
                    <span className="truncate">Эфир · всем</span>
                  </Kicker>
                  <p className="nums truncate text-[12px] leading-4 text-muted">{whoWhen}</p>
                </div>
                {ack}
              </div>
              <div className={tight ? "mt-1.5" : "mt-2.5"}>{word(tight ? "line-clamp-1" : "line-clamp-3", "text-[16px] leading-[22px]")}</div>
              {item.audio_path ? <AudioOriginal path={item.audio_path} /> : null}
              {rest ? <div className="mt-2 flex justify-end">{rest}</div> : null}
            </ToneCard>
          ) : (
            <ToneCard tone="gold" weight="quiet" className="p-4">
              <div className="flex items-center gap-3" data-announcement={item.id}>
                <Badge icon="megaphone" tone="gold" size={44} ping />
                <div className="min-w-0 flex-1">
                  <Kicker tone="gold">Эфир · всем</Kicker>
                  <p className="nums truncate text-[13px] leading-[18px] text-muted">{whoWhen}</p>
                </div>
                {rest}
              </div>
              <div className="mt-2.5">{word("line-clamp-5", "text-[17px] leading-6")}</div>
              {item.audio_path ? <AudioOriginal path={item.audio_path} /> : null}
              <div className="mt-3">{ack}</div>
            </ToneCard>
          )}
          </Glide>
        ) : null}
      </GlideList>
      {layer}
    </>
  );
}
