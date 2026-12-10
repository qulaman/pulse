"use client";

import { useMotionValue } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { MascotState } from "@/components/brand/Mascot";
import { HomeStage } from "@/components/pulse/home/HomeStage";
import { PanelSwap } from "@/components/pulse/home/PanelSwap";
import { CHEER_MS, FACE, FACE_SMALL, PANEL_FACE, RING_RADIUS, ROW_GAP, ballsShowOf, faceBox, type Mode } from "@/components/pulse/home/stage";
import { IdleScene } from "@/components/pulse/IdleScene";
import { LocalPresence } from "@/components/pulse/LocalPresence";
import { MascotLever } from "@/components/pulse/MascotLever";
import { OrbitBalls, type OrbitBall, type OrbitId } from "@/components/pulse/OrbitBalls";
import { recede } from "@/components/pulse/PanelCard";
import { PickCard, type Picked } from "@/components/pulse/PickCard";
import { SaidBand } from "@/components/pulse/SaidBand";
import { SecretaryCard } from "@/components/pulse/SecretaryCard";
import { DESK_FACE, SecretaryDesk } from "@/components/pulse/SecretaryDesk";
import { SecretarySlot } from "@/components/pulse/SecretarySlot";
import { useStableCallback } from "@/components/pulse/stable";
import { useMascotActs } from "@/components/pulse/useMascotActs";
import type { Member, Pick } from "@/lib/idle/people";
import { directorMascot } from "@/lib/pulse/scene-face";
import type { SaidLine } from "@/lib/pulse/said";
import { DEFAULT_SECRETARY_ACTIONS } from "@/lib/settings";
import { useIngestStore } from "@/lib/store/ingest";

import { BALLS, CARD_ROWS, SUMMARY, type ErrandStep, type News } from "./fixtures";

/** px from the middle of the face to the top-left corner of the secretary's box, and how far it comes from — as on Пульс. */
const DESK_AT = { x: 82, y: -10 };
const DESK_SLIDE = 96;

function lookAt(x: number, y: number): { x: number; y: number } {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: Math.max(-0.6, y / length) };
}

const NO_ERRANDS: never[] = [];

/**
 * The director's Пульс as the page wires it (app/(director)/pulse/page.tsx), cut down to what moves:
 * the face and its lever, the balls, an open ball's card, the words over the head, the waiting
 * screen with the team, the secretary. The board, the phrase's cards and every query are left out —
 * what happens comes from the sandbox's remote. The parts are the ones Пульс itself is built from.
 */
export function Scene({
  rest,
  members,
  news,
  errand,
  acceptKey,
  onTheWay,
  cheerKey,
}: {
  /** the face at rest: asleep on a quiet board, watchful when something waits */
  rest: "sleeping" | "alert";
  members: Member[];
  news: News | null;
  errand: ErrandStep;
  /** bumped when the secretary takes the request */
  acceptKey: number;
  /** grows by one when a request leaves for the secretary */
  onTheWay: number;
  /** bumped when a phrase has landed: the face jumps for joy */
  cheerKey: number;
}) {
  const stage = useIngestStore((s) => s.stage);
  const toSecretary = useIngestStore((s) => s.toSecretary);

  const [mode, setMode] = useState<Mode>("idle");
  const [panel, setPanel] = useState<OrbitId | null>(null);
  const [wakeKey, setWakeKey] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [looking, setLooking] = useState<Pick | null>(null);
  const [deskOpen, setDeskOpen] = useState(false);
  const [deskPeek, setDeskPeek] = useState(false);
  // how far the pull to the right has gone: the lever writes it, the secretary's slot reads it
  const deskPull = useMotionValue(0);
  const [now] = useState(() => new Date());

  const [cheerSeen, setCheerSeen] = useState(cheerKey);
  const [cheering, setCheering] = useState(false);
  if (cheerSeen !== cheerKey) {
    setCheerSeen(cheerKey);
    setCheering(true);
  }
  useEffect(() => {
    if (!cheering) return;
    const timer = setTimeout(() => setCheering(false), CHEER_MS);
    return () => clearTimeout(timer);
  }, [cheering, cheerKey]);

  const listening = stage === "recording" || stage === "uploading" || stage === "transcribing" || stage === "parsing";
  const dictating = stage === "recording" && toSecretary;
  const mood: MascotState | null = rest === "alert" ? "alert" : null;
  const attending = picked !== null && (stage === "idle" || stage === "recording");
  const reading = looking !== null && mode === "idle" && stage === "idle";
  const deskBusy = errand.phase !== "rest" || dictating;
  const showDesk = mode === "idle" && (stage === "idle" || stage === "recording") && (deskOpen || deskPeek || deskBusy);
  const asking = deskOpen && showDesk && stage === "idle";
  const handoff = showDesk && !asking && stage === "idle" && errand.phase === "done";
  const panelFace: MascotState | null = mode === "panel" && panel ? PANEL_FACE[panel] : null;

  const mascot = directorMascot({
    confirm: cheering ? "celebrating" : null,
    handoff,
    oops: false,
    unparsed: false,
    job: panelFace,
    news: news !== null,
    newsAct: Boolean(news?.act),
    mood,
    idle: mode === "idle",
    rest: asking || attending || reading || dictating ? "calm" : rest,
    awake: mood ?? "calm",
  });
  const gaze =
    attending && picked
      ? lookAt(picked.x, picked.y)
      : reading && looking
        ? lookAt(looking.x, looking.y)
        : asking || handoff || dictating
          ? lookAt(DESK_AT.x + DESK_FACE.x, DESK_AT.y + DESK_FACE.y)
          : null;

  const acts = useMascotActs(mascot, stage === "idle" && !cheering && mode !== "panel" && !attending && !reading && !asking && !handoff && !news);
  const playAct = acts.play;
  const playedNews = useRef<string | null>(null);
  useEffect(() => {
    if (!news?.act || playedNews.current === news.id) return;
    playedNews.current = news.id;
    playAct(news.act);
  }, [news, playAct]);

  const onFaceTap = useStableCallback(() => {
    if (asking) {
      setDeskOpen(false);
      return;
    }
    if (picked) {
      const store = useIngestStore.getState();
      if (store.stage === "recording") void store.stopVoice();
      else if (store.stage === "idle") void store.startVoice(picked.address, { id: picked.id, name: picked.name });
      return;
    }
    if (mode === "idle") {
      setWakeKey((key) => key + 1);
      setMode("ring");
      acts.play("wave");
    } else if (mode === "panel") {
      setMode("ring");
      setPanel(null);
    } else {
      setMode("idle");
      setPanel(null);
      if (!mood) acts.play("yawn");
    }
  });
  const onPullRight = useStableCallback(() => {
    setMode("idle");
    setPanel(null);
    if (rest === "sleeping" && !picked) setWakeKey((key) => key + 1);
    setPicked(null);
    setDeskOpen(true);
  });
  const pick = useStableCallback((ball: OrbitBall) => {
    if (mode === "panel" && panel === ball.id) {
      setMode("ring");
      setPanel(null);
    } else {
      setMode("panel");
      setPanel(ball.id);
    }
  });
  const closePanel = useStableCallback(() => {
    setMode("ring");
    setPanel(null);
  });
  const onPickOrb = useStableCallback((orb: Pick | null) => {
    if (orb && !picked && !asking && rest === "sleeping") setWakeKey((key) => key + 1);
    setDeskOpen(false);
    setPicked(orb ? { id: orb.id, name: orb.name, address: orb.address, x: orb.x, y: orb.y } : null);
  });
  const onLookAt = useStableCallback((person: Pick | null) => {
    if (person && !picked && !asking && rest === "sleeping") setWakeKey((key) => key + 1);
    if (person) setDeskOpen(false);
    setLooking(person);
  });

  const cardOpen = mode === "panel";
  const faceSize = cardOpen ? FACE_SMALL : FACE;
  const box = faceBox(mode, faceSize);
  const ballsShow = ballsShowOf(mode, cardOpen);
  const rowTop = box / 2 + ROW_GAP;
  const orbit = useMemo(
    () => <OrbitBalls balls={BALLS} show={ballsShow} activeId={panel} radius={RING_RADIUS} rowTop={rowTop} onPick={pick} receded={listening} />,
    [ballsShow, panel, rowTop, pick, listening],
  );
  const gazeX = gaze?.x;
  const gazeY = gaze?.y;
  const faceGaze = useMemo(() => (gazeX === undefined || gazeY === undefined ? null : { x: gazeX, y: gazeY }), [gazeX, gazeY]);
  const pin = useMemo(() => (picked ? { id: picked.id, name: picked.name, address: picked.address } : null), [picked]);
  const teamScene = useMemo(() => ({ members, allHref: () => "#" }), [members]);

  const newsUp = news !== null && !reading && !attending && !asking;
  const lines = useMemo<SaidLine[]>(
    () => (newsUp && news ? [{ id: news.id, text: news.text, tone: news.tone, news: true }] : mode !== "idle" && !cheering ? [SUMMARY] : []),
    [newsUp, news, mode, cheering],
  );

  const rows = panel ? (CARD_ROWS[panel] ?? []) : [];
  const cardBody = (
    <div className="flex min-h-full flex-col gap-2 pt-1">
      <div className="relative">
        <PanelSwap panel={panel}>
          <div className="flex flex-col gap-2">
            {rows.map((row) => (
              <div key={row} className="card px-4 py-3 text-[15px] leading-5">
                {row}
              </div>
            ))}
            {rows.length === 0 ? <p className="px-1 py-6 text-center text-[14px] text-muted">Пока пусто</p> : null}
          </div>
        </PanelSwap>
      </div>
    </div>
  );

  return (
    <HomeStage
      mode={mode}
      box={box}
      words={<SaidBand show={lines.length > 0} lines={lines} receded={listening} />}
      face={
        <>
          <div className="pointer-events-none absolute inset-0" style={recede(stage === "recording" && !picked)}>
            <IdleScene
              active={mode === "idle" && (stage === "idle" || stage === "recording")}
              quiet={!news && stage === "idle" && !attending && !reading && !asking}
              beat={mascot === "sleeping" ? "sleep" : "awake"}
              team={teamScene}
              picked={picked?.id ?? null}
              onPick={onPickOrb}
              onLook={onLookAt}
            />
          </div>
          <MascotLever
            state={mascot}
            act={acts.act}
            onTap={onFaceTap}
            size={faceSize}
            wakeKey={wakeKey}
            pin={pin}
            gaze={faceGaze}
            onPullRight={stage === "idle" ? onPullRight : undefined}
            onPeek={setDeskPeek}
            pullRight={deskPull}
            around={orbit}
            play={playAct}
          />
          <LocalPresence>
            {picked && mode === "idle" && (stage === "idle" || stage === "recording") ? (
              <div key={picked.id} className="absolute bottom-full left-1/2 z-30 mb-3 -translate-x-1/2">
                <PickCard picked={picked} onClose={() => setPicked(null)} />
              </div>
            ) : null}
          </LocalPresence>
          <LocalPresence>
            {showDesk ? (
              <SecretarySlot key="desk" at={DESK_AT} slide={DESK_SLIDE} held={deskOpen || deskBusy} pull={deskPull}>
                <div className="origin-top-left [@media(max-width:380px)]:scale-[0.84]" style={recede(stage === "recording" && !toSecretary, { scale: false })}>
                  <SecretaryDesk
                    attending={asking}
                    scene={errand.scene}
                    phase={errand.phase}
                    urgency={errand.urgency}
                    count={errand.phase === "asked" || errand.phase === "doing" ? 1 : 0}
                    away={null}
                    seen={errand.seen}
                    waiting={0}
                    etaLeft={errand.etaLeft}
                    asking={false}
                    listening={dictating}
                    acceptKey={acceptKey}
                    peeking={deskPeek}
                    onTheWay={onTheWay}
                    beat={mascot === "sleeping" ? "sleep" : "awake"}
                    face={mascot}
                    onHold={(down) => {
                      const store = useIngestStore.getState();
                      if (down) {
                        if (store.stage === "idle") {
                          setDeskOpen(false);
                          void store.startVoice(undefined, undefined, "secretary");
                        }
                      } else if (store.stage === "recording") {
                        void store.stopVoice();
                      }
                    }}
                    tone={errand.phase === "doing" ? "var(--ok)" : "var(--warn)"}
                    label={asking ? "Секретарь: убрать кнопки" : "Секретарь: Юля — попросить"}
                    onTap={() => {
                      if (stage !== "idle") return;
                      if (!asking && rest === "sleeping" && !picked) setWakeKey((key) => key + 1);
                      setPicked(null);
                      setDeskOpen(!asking);
                    }}
                  />
                </div>
              </SecretarySlot>
            ) : null}
          </LocalPresence>
          <LocalPresence>
            {asking ? (
              // the buttons of the card would write a real request: here only «Закрыть» works
              <div
                key="secretary"
                className="absolute bottom-full left-1/2 z-30 mb-3 -translate-x-1/2"
                onClickCapture={(event) => {
                  if (!(event.target as HTMLElement).closest('[aria-label="Закрыть"]')) event.stopPropagation();
                }}
              >
                <SecretaryCard names="Юля" actions={DEFAULT_SECRETARY_ACTIONS} errands={NO_ERRANDS} now={now} onRefresh={() => undefined} onClose={() => setDeskOpen(false)} />
              </div>
            ) : null}
          </LocalPresence>
        </>
      }
      band={null}
      card={{ open: cardOpen, panel: panel ?? "", label: BALLS.find((ball) => ball.id === panel)?.label ?? "Панель", receded: listening, onClose: closePanel, body: cardBody }}
    />
  );
}
