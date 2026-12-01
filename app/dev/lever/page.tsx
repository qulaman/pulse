"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";

import type { MascotState } from "@/components/brand/Mascot";
import { Assistant } from "@/components/pulse/Assistant";
import { MascotLever } from "@/components/pulse/MascotLever";
import { SecretaryMascot } from "@/components/secretary/SecretaryMascot";
import { LocalPresence } from "@/components/pulse/LocalPresence";
import { springs } from "@/lib/design/tokens";
import { LESSONS, LESSON_WORDS, readLessons, resetLessons, type Lesson, type LessonCounts } from "@/lib/pulse/lessons";

const STATES: { state: MascotState; label: string }[] = [
  { state: "sleeping", label: "Спит" },
  { state: "calm", label: "Спокоен" },
  { state: "happy", label: "Доволен" },
];
const WAY: Record<(typeof LESSONS)[number], string> = { down: "вниз — голос", up: "вверх — текст", right: "вправо — секретарь" };

/**
 * The mark rehearses its pulls (D-246): the lever of Пульс alone on a quiet screen. The first pull
 * is shown a moment after the page opens, the next ones a pause apart, each way once; «Сначала»
 * forgets what was shown and done and starts the visit again.
 */
export default function LeverSandbox() {
  const [state, setState] = useState<MascotState>("calm");
  const [secretary, setSecretary] = useState(true);
  const [peek, setPeek] = useState(false);
  // the pull being shown: said over the mark, as on Пульс
  const [lesson, setLesson] = useState<Lesson | null>(null);
  // a new key is a new visit: the lever mounts again and waits its first pause
  const [visit, setVisit] = useState(0);
  const [counts, setCounts] = useState<LessonCounts | null>(null);
  const nothing = useCallback(() => {}, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col px-4 py-6" data-testid="lever-sandbox">
      <h1 className="text-[20px] font-bold leading-[26px]">Маскот показывает жесты</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        {STATES.map((item) => (
          <button
            key={item.state}
            type="button"
            data-state={item.state}
            className="rounded-full border px-3 py-1.5 text-[14px] leading-5"
            style={{ borderColor: state === item.state ? "var(--accent)" : "var(--border)" }}
            onClick={() => setState(item.state)}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          data-testid="toggle-secretary"
          className="rounded-full border px-3 py-1.5 text-[14px] leading-5"
          style={{ borderColor: secretary ? "var(--accent)" : "var(--border)" }}
          onClick={() => setSecretary((on) => !on)}
        >
          Секретарь {secretary ? "есть" : "нет"}
        </button>
        <button
          type="button"
          data-testid="again"
          className="rounded-full border px-3 py-1.5 text-[14px] leading-5"
          style={{ borderColor: "var(--border)" }}
          onClick={() => {
            resetLessons();
            setCounts(null);
            setVisit((n) => n + 1);
          }}
        >
          Сначала
        </button>
        <button
          type="button"
          data-testid="counts"
          className="rounded-full border px-3 py-1.5 text-[14px] leading-5"
          style={{ borderColor: "var(--border)" }}
          onClick={() => setCounts(readLessons())}
        >
          Счётчики
        </button>
      </div>
      {counts ? (
        <p className="mt-2 text-[13px] leading-5 text-muted" data-testid="counts-line">
          {LESSONS.map((way) => `${WAY[way]}: показано ${counts[way].shown}, сделано ${counts[way].uses}`).join(" · ")}
        </p>
      ) : null}

      <div className="relative flex flex-1 flex-col items-center justify-center">
        <div className="flex h-16 w-full items-end justify-center pb-3">
          <Assistant lines={lesson ? [{ id: `lesson:${lesson}`, text: LESSON_WORDS[lesson] }] : []} />
        </div>
        <div className="relative">
          <MascotLever
            key={visit}
            state={state}
            onTap={nothing}
            onPullRight={secretary ? nothing : undefined}
            onPeek={setPeek}
            rehearse
            onRehearse={setLesson}
          />
          <LocalPresence>
            {peek ? (
              <motion.div
                key="desk"
                className="absolute left-1/2 top-1/2 z-20"
                style={{ marginLeft: 82, marginTop: -10 }}
                initial={{ opacity: 0, x: 48 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 48, transition: { duration: 0.2, ease: "easeIn" } }}
                transition={springs.object}
                data-testid="desk-slot"
              >
                <SecretaryMascot scene={null} phase="rest" size={48} mini />
              </motion.div>
            ) : null}
          </LocalPresence>
        </div>
      </div>
    </main>
  );
}
