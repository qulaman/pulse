"use client";

import { useEffect, useMemo, useState } from "react";

import { useDeskFocus } from "@/components/secretary/useDeskFocus";
import { useErrandActions, useSetAway } from "@/lib/errands/mutations";
import { useErrands, useSecretaries, useSecretaryActions, useSecretarySetup, type Errand } from "@/lib/errands/queries";
import { daypartOf, isAway, quickStreak, sceneOf, todayTally, urgencyOf } from "@/lib/errands/scene";
import type { SecretaryAction } from "@/lib/settings";
import { useVisits } from "@/lib/visits/queries";

const NO_ACTIONS: SecretaryAction[] = [];
const OFFICE_HOURS = { from: "08:00", to: "21:00" };

/**
 * The secretary's Лента (D-87): the requests — nobody's yet and its own taken ones (another
 * secretary's taken request goes out by itself) — the one its face acts out, the finish after
 * «Готово», the nod on «Принял» and the hearts of a thank-you (D-97), «не на месте до 14:00»
 * (D-99), the visitor let in (D-96), the lamp of the director's door and the day's tally. Only the
 * secretary reads the requests: RLS gives the other roles not a row (D-79 §8).
 */
export function useSecretaryHome({ isSecretary, meId, now, pointsEnabled }: { isSecretary: boolean; meId: string; now: Date; pointsEnabled: boolean }) {
  const errands = useErrands(isSecretary);
  const errandRows = useMemo(() => errands.data ?? [], [errands.data]);
  const mineErrands = useMemo(
    () => errandRows.filter((e) => e.status === "sent" || (e.status === "accepted" && e.claimed_by === meId)),
    [errandRows, meId],
  );
  const catalogue = useSecretaryActions(isSecretary);
  const actions = catalogue.data ?? NO_ACTIONS;
  const secretarySetup = useSecretarySetup(isSecretary);
  const errandActions = useErrandActions();
  // «не на месте до 14:00» (D-99): the secretary's own row among the secretaries
  const secretaryPeople = useSecretaries(isSecretary);
  const meAtDesk = (secretaryPeople.data ?? []).find((p) => p.id === meId) ?? null;
  const away = meAtDesk !== null && isAway(meAtDesk, now);
  const setAway = useSetAway(meId);
  const [presenceOpen, setPresenceOpen] = useState(false);
  // what to pass back after «Готово» (D-99): this secretary's jobs of the last ten minutes
  const [skipped, setSkipped] = useState<string[]>([]);
  const errandDesk = useDeskFocus(errandRows, meId, actions, now);
  // «К вам посетитель» (D-96): the reception's own cards, and the director's «пусть заходит»
  // plays the guest scene — the door opens — unless a new request is ringing
  const visits = useVisits(isSecretary);
  const visitRows = useMemo(() => visits.data ?? [], [visits.data]);
  const letIn = visitRows.find((v) => v.status === "invited" && !v.closed_at) ?? null;
  const showsGuest = letIn !== null && errandDesk.phase !== "asked";
  const desk = showsGuest ? { ...errandDesk, scene: "guest" as const, phase: "doing" as const } : errandDesk;
  const asked = desk.phase === "asked" ? desk.errand : null;
  const escalateAfterMin = secretarySetup.data?.escalateAfterMin ?? 3;
  const urgency = urgencyOf(asked, useUrgencyClock(asked, escalateAfterMin, now), escalateAfterMin);
  const daypart = daypartOf(now, secretarySetup.data?.window ?? OFFICE_HOURS);
  // «не беспокоить», whoever of the secretaries took it: the whole screen says so
  const guarded = useMemo(() => errandRows.find((e) => e.status === "accepted" && sceneOf(e, actions) === "dnd") ?? null, [errandRows, actions]);
  const tally = useMemo(() => todayTally(errandRows, meId, now, actions), [errandRows, meId, now, actions]);
  // the game feel waits for the adaptation gate — the same switch as the points (D-40, D-48)
  const streak = pointsEnabled && desk.phase === "done" ? quickStreak(errandRows, meId, now) : 0;
  return {
    /** the requests as the board's speech hears them */
    errandsData: errands.data,
    errandRows,
    mineErrands,
    actions,
    errandActions,
    meAtDesk,
    away,
    setAway,
    presenceOpen,
    setPresenceOpen,
    skipped,
    setSkipped,
    desk,
    visitRows,
    showsGuest,
    urgency,
    daypart,
    guarded,
    tally,
    streak,
  };
}

/**
 * The face calls harder the moment a request has waited a minute, and again at the company's limit
 * (`urgencyOf`, D-97): the screen is woken at those two moments and keeps the minute clock of Лента
 * otherwise — a ten-second tick drew the whole screen six times a minute to catch them.
 */
function useUrgencyClock(errand: Pick<Errand, "created_at" | "escalated_at" | "status"> | null, escalateAfterMin: number, now: Date): Date {
  const [woke, setWoke] = useState<Date | null>(null);
  // an escalated or taken request calls as hard as it ever will: nothing to wait for
  const since = errand && errand.status === "sent" && !errand.escalated_at ? errand.created_at : null;
  useEffect(() => {
    if (!since) return;
    const born = new Date(since).getTime();
    const timers = [born + 60_000, born + escalateAfterMin * 60_000]
      .map((at) => at - Date.now())
      .filter((wait) => wait > 0)
      // a moment past the mark, so the clock read then is over it
      .map((wait) => setTimeout(() => setWoke(new Date()), wait + 50));
    return () => timers.forEach(clearTimeout);
  }, [since, escalateAfterMin]);
  return woke && woke > now ? woke : now;
}
