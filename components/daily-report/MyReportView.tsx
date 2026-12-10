"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Mascot } from "@/components/brand/Mascot";

import { Button } from "@/components/ui/Button";
import { PageHead } from "@/components/ui/PageHead";
import { dayState, dayTitle, formProblem, pointsHint, reviewFacts, SUMMARY_MAX, timeOf } from "@/lib/daily-report/format";
import { readDraft, writeDraft } from "@/lib/daily-report/draft";
import { dayLoadToSend, loadChanged, shownLoad, withTaskLine } from "@/lib/daily-report/form";
import { AI_NOTICE, asDayLoad } from "@/lib/daily-report/load";
import type { DailyReport, DailyReportWorkTask, DayLoad, MyDailyReportDay, SubmitDailyReportInput } from "@/lib/daily-report/types";
import { fitHeight } from "@/lib/ui/fitHeight";

import { DayLoadPick } from "./DayLoadPick";
import { DayTasks } from "./DayTasks";
import { InWorkTasks } from "./InWorkTasks";
import { PointsPop, type Pop } from "./PointsPop";
import { ReportHistory, type MoreHistory } from "./ReportHistory";
import { ReviewFacts } from "./ReviewFacts";
import { HistoryBone } from "./Skeletons";
import { Icon } from "@/components/tasks/icons";

const FIELD =
  "w-full field px-3 py-3 text-[16px] leading-[22px] text-text placeholder:text-muted outline-none focus:border-accent";
const MAX_FIELD_PX = 360;

/**
 * «Отчёт за день» (D-152, D-198, D-270): the day and its state in the head, the tasks the day closed
 * and the ones in hand (both written in by themselves), «Что сделали» under the line that the words
 * are read by AI, «Каким был день», one button — «Сдать отчёт», later «Сохранить» while
 * the day lasts — then the month's «Табель» (D-219) and the past days. No «Пришёл / Ушёл»: the report
 * is the words, the tasks and the moment it went (D-198). After the hand-in the director's marks stand under it, only those
 * that happened. The data is the page's (`useMyDailyReport`).
 */
export function MyReportView({
  day,
  history,
  more,
  now,
  onSubmit,
  waiting = false,
  pop = null,
  tabel,
  branch,
  userId,
}: {
  day: MyDailyReportDay;
  /**
   * Who is signed in (`useMe`): the draft is signed with it and only theirs is read back (D-270, one
   * phone for the office). Absent — the draft's own reader binding decides (lib/daily-report/draft.ts).
   */
  userId?: string | null;
  /** «Табель» — the person's month, between the form and the past days (D-219); the page's `MyTabel`. */
  tabel?: ReactNode;
  /** A head's way into his branch's reports (Q6b), under his own form; the page's `BranchReportsRow`. */
  branch?: ReactNode;
  /** Past days, newest first; undefined while they load. */
  history: readonly DailyReport[] | undefined;
  /** «Показать ещё» under the past days; absent — everything is here. */
  more?: MoreHistory;
  now: Date;
  onSubmit: (input: SubmitDailyReportInput) => void;
  /** The submit waits for the network (it is on the phone, the outbox delivers it). */
  waiting?: boolean;
  /** «+1» to play over the button. */
  pop?: Pop | null;
}) {
  const state = dayState(day);
  const past = history?.filter((report) => report.report_date !== day.date);
  // D-155 §1: before the first report handed in, a miss is not fined — the form says so
  const handedInBefore = past ? past.some((report) => report.status === "submitted") : undefined;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead
        eyebrow={dayTitle(day.date)}
        title="Отчёт за день"
        tone={state.tone === "ok" ? "ok" : "muted"}
        state={waiting ? "Сдан · ждёт связи" : state.text}
      />

      {day.enabled ? (
        <ReportForm
          key={day.date}
          day={day}
          now={now}
          userId={userId}
          handedInBefore={handedInBefore}
          onSubmit={onSubmit}
          waiting={waiting}
          pop={pop}
        />
      ) : (
        <div className="card-in mt-3 flex flex-col items-center rounded-[20px] border border-border/70 px-6 py-9 text-center" data-testid="reports-off">
          <Mascot state="calm" size={56} />
          <p className="mt-3 font-display text-[17px] font-semibold">Отчёты выключены</p>
          <p className="mt-1 text-[14px] leading-[19px] text-muted">Директор включает их в настройках — тогда здесь появится форма</p>
        </div>
      )}

      {/* the head's branch: below his own report, so nothing stands between him and «Сдать» */}
      {day.enabled ? branch : null}

      {tabel ? (
        <>
          <h2 className="eyebrow mt-8 px-1">Табель</h2>
          {tabel}
        </>
      ) : null}

      <h2 className="eyebrow mt-8 px-1">Прошлые отчёты</h2>
      <div className="mt-2">{past ? <ReportHistory items={past} now={now} more={more} /> : <HistoryBone />}</div>
    </main>
  );
}

function ReportForm({
  day,
  now,
  userId,
  handedInBefore,
  onSubmit,
  waiting,
  pop,
}: {
  day: MyDailyReportDay;
  /** The screen's clock — what the deadlines of the tasks in hand are said against. */
  now: Date;
  /** Whose draft this form reads and writes; absent — the draft's reader binding. */
  userId: string | null | undefined;
  /** A report handed in on an earlier day; undefined while the past days load. */
  handedInBefore: boolean | undefined;
  onSubmit: (input: SubmitDailyReportInput) => void;
  waiting: boolean;
  pop: Pop | null;
}) {
  const saved = day.report?.status === "submitted" ? day.report : null;
  // a cache or a base from before D-270 has no load: read as none
  const savedLoad = asDayLoad(saved?.day_load);
  // a draft of this day wins over what is handed in — it is what the person typed since; the
  // person's own only (D-270: one phone may serve the whole office)
  const [initial] = useState<{ summary: string; picked: DayLoad | null | undefined; restored: boolean }>(() => {
    const draft = typeof window === "undefined" ? null : readDraft(day.date, userId);
    if (draft) return { summary: draft.summary, picked: draft.day_load, restored: true };
    return { summary: saved?.summary ?? "", picked: undefined, restored: false };
  });
  const [summary, setSummary] = useState(initial.summary);
  // D-270: what the person did to the load here or in their draft — a load, null (taken off by a tap)
  // or undefined (untouched): untouched, the form shows the saved load, whenever the report comes
  const [picked, setPicked] = useState<DayLoad | null | undefined>(initial.picked);
  const load = shownLoad(picked, savedLoad);
  const [tried, setTried] = useState(false);
  // a draft is what the person did: an untouched form writes none
  const [touched, setTouched] = useState(initial.restored);
  const field = useRef<HTMLTextAreaElement>(null);
  // where the caret goes once a task's line is in the field (`pickTask`)
  const caret = useRef<number | null>(null);

  // D-183: the person's own words always — the director reads them; the tasks go in by themselves.
  // D-270: how many words is theirs — nothing judges the length
  const problem = formProblem(summary);
  const wordsMissing = !summary.trim();
  const wordsChanged = !saved || (saved.summary ?? "").trim() !== summary.trim();
  // the day's load is part of the report: the person changing it alone is something to save
  const dirty = wordsChanged || loadChanged(picked, savedLoad);

  // the words and the load survive a reload until the server has them — signed by whose they are
  useEffect(() => {
    if (touched) writeDraft(dirty ? { date: day.date, summary, day_load: picked, user_id: userId ?? undefined } : null);
  }, [touched, dirty, day.date, summary, picked, userId]);

  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    if (!summary) {
      node.style.height = "";
      return;
    }
    fitHeight(node, MAX_FIELD_PX, 2);
  }, [summary]);

  // after the field has grown for a task's line: the caret at its end, where the person writes on
  useLayoutEffect(() => {
    const node = field.current;
    const at = caret.current;
    if (!node || at === null) return;
    caret.current = null;
    node.setSelectionRange(at, at);
  }, [summary]);

  /**
   * A task «В работе» tapped (D-270): its line at the end of the words, the field focused inside the
   * tap (that is what lets the phone raise the keyboard), the caret after the line. Written already —
   * the words stay, the caret goes to that line.
   */
  const pickTask = (task: DailyReportWorkTask) => {
    // a line fitting two titles in hand is the longer one's (`taskLineEnd`)
    const next = withTaskLine(summary, task.title, (day.in_work ?? []).map((one) => one.title));
    const node = field.current;
    node?.focus();
    if (next.text === summary) {
      node?.setSelectionRange(next.caret, next.caret);
      return;
    }
    caret.current = next.caret;
    setTouched(true);
    setSummary(next.text);
  };

  const submit = () => {
    setTried(true);
    if (problem) {
      if (wordsMissing) field.current?.focus();
      return;
    }
    // D-270: the picked load, "" only for one the person took off, nothing when untouched
    const dayLoad = dayLoadToSend(picked, savedLoad);
    // D-198: the report asks no «Пришёл / Ушёл» — the moment it goes is the server's; `date` is the
    // Aqtobe day of the tap, which alone tells a report sent offline before midnight from the next day's
    onSubmit({
      arrived_at: null,
      left_at: null,
      date: day.date,
      summary: summary.trim(),
      ...(dayLoad === undefined ? {} : { day_load: dayLoad }),
      client_request_id: crypto.randomUUID(),
    });
  };

  const tooLong = summary.trim().length > SUMMARY_MAX;
  // the director's marks under the plate — «сдан» is the plate itself
  const marks = saved && !waiting ? reviewFacts(saved).filter((fact) => fact.kind !== "submitted") : [];

  return (
    <>
      <h2 className="eyebrow mt-4 flex items-center gap-1.5 px-1">
        Закрыто сегодня
        {day.tasks.length ? <span className="nums text-muted">{day.tasks.length}</span> : null}
      </h2>
      <div className="mt-2">
        <DayTasks
          tasks={day.tasks}
          empty={
            <p className="rounded-[16px] border border-border/70 px-4 py-4 text-[14px] leading-[19px] text-muted">
              Сегодня ничего не сдано — напишите, чем занимались
            </p>
          }
        />
      </div>

      {/* D-270: the tasks in hand — in the report by themselves; a tap writes one into the words */}
      <InWorkTasks tasks={day.in_work ?? []} words={summary} now={now} onPick={pickTask} />

      <label htmlFor="report-summary" className="eyebrow mt-6 block px-1">
        Что сделали
      </label>
      {/* D-270: said plainly before the first word, there all the time — a line, not a gate */}
      <p id="report-ai-notice" className="mt-1.5 flex items-start gap-1.5 px-1 text-[13px] leading-[18px] text-muted" data-testid="report-ai-notice">
        <NoticeMark />
        <span>{AI_NOTICE}</span>
      </p>
      <textarea
        id="report-summary"
        ref={field}
        rows={4}
        value={summary}
        onChange={(event) => {
          setTouched(true);
          setSummary(event.target.value);
        }}
        placeholder="Что сделано и чем закончилось, где были, что мешало"
        autoCapitalize="sentences"
        aria-describedby="report-ai-notice"
        aria-invalid={tried && wordsMissing ? true : undefined}
        className={`${FIELD} mt-2 resize-none ${tried && wordsMissing ? "border-danger" : ""}`}
        data-testid="report-summary"
      />
      {summary.length > SUMMARY_MAX - 500 ? (
        <p className={`nums mt-1 px-1 text-right text-[13px] leading-4 ${tooLong ? "text-danger" : "text-muted"}`}>
          {summary.trim().length} / {SUMMARY_MAX}
        </p>
      ) : null}

      <DayLoadPick
        value={load}
        onChange={(next) => {
          setTouched(true);
          setPicked(next);
        }}
      />

      <div className="relative mt-5">
        <PointsPop pop={pop} />
        {saved && !dirty ? (
          <p
            className="card-in flex min-h-[52px] items-center justify-center gap-2 rounded-[12px] border border-ok/40 bg-ok/10 px-4 text-[15px] font-semibold leading-5 text-ok"
            data-testid="report-done"
          >
            <Icon name="check" size={18} />
            {waiting ? "Отправлю, как появится связь" : `Сдан в ${timeOf(saved.submitted_at)}`}
          </p>
        ) : (
          <Button block size="lg" onClick={submit} data-testid="report-submit">
            {saved ? "Сохранить" : "Сдать отчёт"}
          </Button>
        )}
      </div>

      {tried && problem && dirty ? (
        <p role="alert" className="mt-2 px-1 text-center text-[14px] leading-5 text-danger">
          {problem}
        </p>
      ) : saved && dirty ? (
        <p className="mt-2 px-1 text-center text-[13px] leading-[18px] text-muted" data-testid="report-edit-hint">
          {/* D-198: said before the save, no tap more — the check comes off with new words; a new
              day's load alone keeps it (D-270), as the base does */}
          {saved.checked_at && wordsChanged ? "Директор уже проверил — после правки отметка снимется" : "Сохраню поверх сданного — очки второй раз не начисляются"}
        </p>
      ) : saved ? (
        <div className="mt-2 px-1 text-center text-[13px] leading-[18px] text-muted">
          {marks.length ? <ReviewFacts facts={marks} capital className="block" /> : null}
          <p className={marks.length ? "mt-0.5" : undefined}>Можно поправить до конца дня</p>
        </div>
      ) : day.workday && day.points.enabled ? (
        <p className="nums mt-2 px-1 text-center text-[13px] leading-[18px] text-muted" data-testid="report-points-hint">
          {pointsHint(day, handedInBefore).map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}

/** A small four-point spark before the AI line: the line's own mark, in its quiet colour. */
function NoticeMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden className="mt-[2px] shrink-0">
      <path d="M8 1C8.6 5.4 10.6 7.4 15 8C10.6 8.6 8.6 10.6 8 15C7.4 10.6 5.4 8.6 1 8C5.4 7.4 7.4 5.4 8 1Z" fill="currentColor" />
    </svg>
  );
}
