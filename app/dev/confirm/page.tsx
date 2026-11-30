"use client";

import { ConfirmScreen } from "@/components/confirm/ConfirmScreen";
import { Button } from "@/components/ui/Button";
import { IngestOverlay } from "@/components/voice/IngestOverlay";
import type { PostprocessedEntity } from "@/lib/ai/postprocess";
import type { AssigneeMatch } from "@/lib/matchName";
import { useIngestStore } from "@/lib/store/ingest";

import { CAST, NAMESAKES } from "../fixtures/people";

/** Component sandbox: /confirm with no network, no session and no roster behind it. */

const [ERLAN_ONE, ERLAN_TWO] = NAMESAKES;
const MARAT = CAST.marat;

const FIXTURE: PostprocessedEntity[] = [
  {
    kind: "task",
    assignee_queries: ["Марат"],
    assignee_id: MARAT.id,

    assignee_name: null,
    assignee_confidence: 0.95,
    group_id: null,
    title: "Подготовить КП для Казхрома",
    body: null,
    deadline_iso: "2026-09-11T13:00:00+05:00",
    deadline_source_text: "завтра до обеда",
    deadline_confidence: 0.9,
    priority: "high",
    scheduled_send_at: null,
    source_span: "Марату подготовить КП для Казхрома завтра до обеда",
    assignee: {
      status: "matched",
      user_id: MARAT.id,
      candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
      flag: "ok",
    },
  },
  {
    kind: "task",
    assignee_queries: ["Ерлан"],
    assignee_id: null,

    assignee_name: null,
    assignee_confidence: 0.5,
    group_id: null,
    title: "Съездить на объект в Актобе",
    body: null,
    deadline_iso: null,
    deadline_source_text: null,
    deadline_confidence: null,
    priority: "normal",
    scheduled_send_at: null,
    source_span: "Ерлану съездить на объект",
    assignee: {
      status: "ambiguous",
      user_id: null,
      candidates: [
        { user_id: ERLAN_ONE.id, full_name: ERLAN_ONE.full_name, score: 0.82 },
        { user_id: ERLAN_TWO.id, full_name: ERLAN_TWO.full_name, score: 0.79 },
      ],
      flag: "check",
    },
    blocked: "assignee_unmatched",
  },
  {
    kind: "task",
    assignee_queries: ["Динара из Казхрома"],
    assignee_id: null,

    assignee_name: null,
    assignee_confidence: 0.1,
    group_id: null,
    title: "Согласовать смету по складу",
    body: null,
    deadline_iso: "2026-09-12T18:00:00+05:00",
    deadline_source_text: "к пятнице",
    deadline_confidence: 0.6,
    priority: "normal",
    scheduled_send_at: null,
    source_span: "Динаре согласовать смету",
    assignee: { status: "unmatched", user_id: null, candidates: [], flag: "check" },
    blocked: "assignee_unmatched",
  },
  {
    kind: "announcement",
    text: "В пятницу общий сбор в 10:00 в переговорной",
    source_span: "в пятницу общий сбор",
  },
  {
    kind: "points",
    assignee_queries: ["Марат"],
    assignee_id: MARAT.id,

    assignee_name: null,
    assignee_confidence: 0.95,
    amount: 10,
    reason: "за скорость по КП",
    source_span: "плюс десять Марату",
    assignee: {
      status: "matched",
      user_id: MARAT.id,
      candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
      flag: "ok",
    },
  },
];

/** D-148: a repeating order and a weekly meeting, as «каждый понедельник …» comes back. */
const REPEATS: PostprocessedEntity[] = [
  {
    kind: "recurrence",
    assignee_queries: ["Марат"],
    assignee_id: MARAT.id,
    assignee_name: MARAT.full_name,
    assignee_confidence: 0.95,
    title: "Отчёт по продажам",
    every: "week",
    interval: 1,
    weekdays: [1],
    month_day: 0,
    due_time: "18:00",
    source_span: "Каждый понедельник Марат отчёт по продажам",
    assignee: {
      status: "matched",
      user_id: MARAT.id,
      candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
      flag: "ok",
    },
  },
  {
    kind: "event",
    title: "Планёрка",
    body: null,
    location: "в офисе",
    starts_at_iso: "2026-10-28T10:00:00+05:00",
    ends_at_iso: null,
    time_confidence: 0.95,
    time_source_text: "каждую среду в десять",
    participant_queries: [],
    participant_names: [],
    participant_ids: [],
    everyone: true,
    remind_before_min: null,
    repeat: "week",
    source_span: "каждую среду в десять планёрка, всем",
  },
];

/** D-225: orders said to departments — the head found, a long name, a department without a head, two alike. */
const deptTask = (title: string, said: string, assignee: AssigneeMatch): PostprocessedEntity =>
  ({
    kind: "task",
    assignee_queries: [said],
    assignee_id: assignee.status === "matched" ? assignee.user_id : null,
    assignee_name: null,
    assignee_confidence: 0.9,
    group_id: null,
    title,
    body: null,
    deadline_iso: "2026-12-04T09:00:00+05:00",
    deadline_source_text: "к пятнице",
    deadline_confidence: 0.6,
    priority: "normal",
    scheduled_send_at: null,
    source_span: `${said} ${title}`,
    assignee,
    ...(assignee.status === "matched" ? {} : { blocked: "assignee_unmatched" }),
  }) as PostprocessedEntity;

const ASKHAT = CAST.askhat;
const ERLAN = CAST.erlan;

const DEPARTMENTS: PostprocessedEntity[] = [
  deptTask("Подготовить отчёт по дилерам", "отделу продаж", {
    status: "matched",
    user_id: MARAT.id,
    candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
    flag: "ok",
    department: { said: "отделу продаж", options: [{ id: "d-sales", name: "Продажи", head_id: MARAT.id }] },
  }),
  deptTask("Заказать арматуру на третий объект", "снабжению объектов", {
    status: "matched",
    user_id: ASKHAT.id,
    candidates: [{ user_id: ASKHAT.id, full_name: ASKHAT.full_name, score: 1 }],
    flag: "check",
    department: { said: "снабжению объектов", options: [{ id: "d-sites", name: "Снабжение строительных объектов", head_id: ASKHAT.id }] },
  }),
  deptTask("Принять цемент", "складу", {
    status: "unmatched",
    user_id: null,
    candidates: [],
    flag: "check",
    department: { said: "складу", options: [{ id: "d-store", name: "Склад", head_id: null }] },
  }),
  deptTask("Заказать бумагу и картриджи", "снабжению", {
    status: "ambiguous",
    user_id: null,
    candidates: [
      { user_id: ERLAN.id, full_name: ERLAN.full_name, score: 1 },
      { user_id: ASKHAT.id, full_name: ASKHAT.full_name, score: 1 },
    ],
    flag: "check",
    department: {
      said: "снабжению",
      options: [
        { id: "d-office", name: "Снабжение офиса", head_id: ERLAN.id },
        { id: "d-sites", name: "Снабжение строительных объектов", head_id: ASKHAT.id },
      ],
    },
  }),
  // D-236: the group's head on vacation — the head above stands in; a top head on sick leave — nobody does
  deptTask("Обзвонить оптовиков по новому прайсу", "отделу опта", {
    status: "matched",
    user_id: MARAT.id,
    candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
    flag: "ok",
    department: { said: "отделу опта", options: [{ id: "d-opt", name: "Опт", head_id: MARAT.id, away: { id: ERLAN.id, full_name: ERLAN.full_name, availability: "vacation" } }] },
  }),
  // two departments alike, one head behind both — the head of «Опт» away, Марат stands in: two chips, the chip is the department
  deptTask("Свести продажи за ноябрь", "продажам", {
    status: "ambiguous",
    user_id: null,
    candidates: [{ user_id: MARAT.id, full_name: MARAT.full_name, score: 1 }],
    flag: "check",
    department: {
      said: "продажам",
      options: [
        { id: "d-opt", name: "Опт", head_id: MARAT.id, away: { id: ERLAN.id, full_name: ERLAN.full_name, availability: "vacation" } },
        { id: "d-sales", name: "Продажи", head_id: MARAT.id },
      ],
    },
  }),
  deptTask("Сдать акты сверки", "бухгалтерии", {
    status: "unmatched",
    user_id: null,
    candidates: [],
    flag: "check",
    department: { said: "бухгалтерии", options: [{ id: "d-acc", name: "Бухгалтерия", head_id: null, away: { id: CAST.aigul.id, full_name: CAST.aigul.full_name, availability: "sick" } }] },
  }),
];

export default function DevConfirmPage() {
  const loadFixture = () =>
    useIngestStore.setState({
      stage: "confirm",
      error: null,
      retryFrom: null,
      source: "voice",
      clientRequestId: crypto.randomUUID(),
      transcript:
        "Марату подготовить КП для Казхрома завтра до обеда, Ерлану съездить на объект, " +
        "Динаре согласовать смету к пятнице, в пятницу общий сбор, плюс десять Марату",
      entities: FIXTURE,
      parsedEntities: FIXTURE,
    });

  const loadRepeats = () =>
    useIngestStore.setState({
      stage: "confirm",
      error: null,
      retryFrom: null,
      source: "voice",
      clientRequestId: crypto.randomUUID(),
      transcript: "Каждый понедельник Марат отчёт по продажам, и каждую среду в десять планёрка, всем",
      entities: REPEATS,
      parsedEntities: REPEATS,
    });

  const loadDepartments = () =>
    useIngestStore.setState({
      stage: "confirm",
      error: null,
      retryFrom: null,
      source: "voice",
      clientRequestId: crypto.randomUUID(),
      transcript:
        "Отделу продаж подготовить отчёт по дилерам к пятнице, снабжению объектов заказать арматуру, " +
        "складу принять цемент, снабжению заказать бумагу и картриджи",
      entities: DEPARTMENTS,
      parsedEntities: DEPARTMENTS,
    });

  const showSttError = () =>
    useIngestStore.setState({
      stage: "error",
      error: { code: "stt_failed" },
      retryFrom: "transcribe",
      audioPath: "dev/fixture.webm",
      entities: [],
    });

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
        <Button variant="secondary" onClick={loadFixture}>
          Загрузить фикстуру
        </Button>
        <Button variant="secondary" onClick={loadRepeats}>
          Повторы
        </Button>
        <Button variant="secondary" onClick={loadDepartments}>
          Отделы
        </Button>
        <Button variant="secondary" onClick={showSttError}>
          Ошибка: stt_failed
        </Button>
        <Button variant="ghost" onClick={() => useIngestStore.getState().reset()}>
          Сброс
        </Button>
      </div>

      <ConfirmScreen sandbox />
      <IngestOverlay navigate={false} />
    </div>
  );
}
