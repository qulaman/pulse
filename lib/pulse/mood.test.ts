import { describe, expect, it } from "vitest";

import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";
import type { BoardTask } from "./board";
import { attentionOf } from "@/lib/tasks/attention";

import { alarmOf, unreachableOrders } from "./mood";

/** 2026-09-11 09:30 Aqtobe (UTC+5) — тот же час, что и в board.test.ts */
const NOW = new Date("2026-09-11T04:30:00Z");
const ME = "d";

function row(status: TaskStatus, extra: Partial<BoardTask> = {}): BoardTask {
  const base: TaskWithPeople = {
    id: Math.random().toString(36).slice(2),
    company_id: "c",
    author_id: ME,
    assignee_id: "u-1",
    body: null,
    closed_at: null,
    completed_at: null,
    accepted_at: null,
    created_at: "2026-09-11T04:25:00Z", // five minutes ago
    deadline: null,
    group_id: null,
    parent_task_id: null,
    delegated_from: null,
    department_id: null,
    passed_by: null,
    late_fine: null,
    above_status: null,
    above_lane: null,
    passed_to: null,
    priority: "normal",
    recurrence_rule_id: null,
    recurrence_on: null,
    scheduled_send_at: null,
    source: null,
    source_audio_path: null,
    source_transcript: null,
    status,
    title: "Задача",
    updated_at: "2026-09-11T04:25:00Z",
    assignee: { full_name: "Марат Оспанов" },
    author: { full_name: "Директор" },
  };
  return { ...base, question: null, question_id: null, question_at: null, decline_reason: null, last_message: null, seen_seq: 0, ...extra };
}

const unread = (seq = 3) => ({ last_message: { id: "m1", content: "Готово?", type: "text", sender_id: "u-1", seq, created_at: NOW.toISOString() }, seen_seq: seq - 1 });

describe("alarmOf", () => {
  it("спокойная доска — тревоги нет", () => {
    expect(alarmOf([row("accepted"), row("pending_review")], NOW, ME)).toBeNull();
  });

  it("срок в пределах часа — тревога о сроке", () => {
    expect(alarmOf([row("accepted", { deadline: "2026-09-11T05:10:00Z" })], NOW, ME)).toBe("deadline");
  });

  it("срок уже прошёл — тоже тревога о сроке", () => {
    expect(alarmOf([row("accepted", { deadline: "2026-09-11T02:00:00Z" })], NOW, ME)).toBe("deadline");
  });

  it("срок дальше часа — тихо", () => {
    expect(alarmOf([row("accepted", { deadline: "2026-09-11T07:00:00Z" })], NOW, ME)).toBeNull();
  });

  it("срок у закрытой задачи не считается", () => {
    expect(alarmOf([row("done", { deadline: "2026-09-11T02:00:00Z" })], NOW, ME)).toBeNull();
  });

  it("полчаса без «Принял» — тревога о непринятой", () => {
    expect(alarmOf([row("sent", { created_at: "2026-09-11T03:50:00Z" })], NOW, ME)).toBe("unaccepted");
  });

  it("двадцать минут — ещё терпит", () => {
    expect(alarmOf([row("sent", { created_at: "2026-09-11T04:10:00Z" })], NOW, ME)).toBeNull();
  });

  it("отложенная задача считает время от отправки, а не от создания", () => {
    const fresh = row("sent", { created_at: "2026-09-10T20:00:00Z", scheduled_send_at: "2026-09-11T04:20:00Z" });
    expect(alarmOf([fresh], NOW, ME)).toBeNull();
    const stale = row("sent", { created_at: "2026-09-10T20:00:00Z", scheduled_send_at: "2026-09-11T03:30:00Z" });
    expect(alarmOf([stale], NOW, ME)).toBe("unaccepted");
  });

  it("непрочитанное сообщение — тревога о непрочитанном", () => {
    expect(alarmOf([row("accepted", unread())], NOW, ME)).toBe("unread");
  });

  it("открытый вопрос — тоже непрочитанное", () => {
    expect(alarmOf([row("accepted", { question: "Когда?", question_id: "m1" })], NOW, ME)).toBe("unread");
  });

  it("своё же сообщение не считается", () => {
    const mine = row("accepted", { last_message: { id: "m2", content: "Сделай", type: "text", sender_id: ME, seq: 4, created_at: NOW.toISOString() }, seen_seq: 3 });
    expect(alarmOf([mine], NOW, ME)).toBeNull();
  });

  it("порядок веса: срок важнее непринятой, непринятая важнее непрочитанного", () => {
    const soon = row("accepted", { deadline: "2026-09-11T05:00:00Z" });
    const stale = row("sent", { created_at: "2026-09-11T03:00:00Z" });
    const talking = row("accepted", unread());
    expect(alarmOf([talking, stale, soon], NOW, ME)).toBe("deadline");
    expect(alarmOf([talking, stale], NOW, ME)).toBe("unaccepted");
    expect(alarmOf([talking], NOW, ME)).toBe("unread");
  });

  it("D-194: уведомления исполнителю не доходят — тревога сразу, без получаса ожидания", () => {
    const fresh = row("sent");
    expect(alarmOf([fresh], NOW, ME)).toBeNull();
    expect(alarmOf([fresh], NOW, ME, new Set(["u-1"]))).toBe("unaccepted");
    // у принятой задачи канал уже не тревога: человек о ней знает
    expect(alarmOf([row("accepted")], NOW, ME, new Set(["u-1"]))).toBeNull();
  });

  it("D-216: о чём маскот уже сказал, то больше не тревога — ни «не доходят», ни «не принята» следом", () => {
    const cut = new Set(["u-1"]);
    const fresh = row("sent");
    const stale = row("sent", { created_at: "2026-09-11T03:50:00Z" });
    expect(unreachableOrders([fresh, stale, row("accepted")], cut)).toEqual([fresh.id, stale.id]);
    expect(alarmOf([fresh, stale], NOW, ME, cut, new Set([fresh.id, stale.id]))).toBeNull();
    // новое поручение тому же человеку — снова новость
    expect(alarmOf([fresh, stale], NOW, ME, cut, new Set([stale.id]))).toBe("unaccepted");
    // срок услышанным не снимается
    const late = row("sent", { deadline: "2026-09-11T02:00:00Z" });
    expect(alarmOf([late], NOW, ME, cut, new Set([late.id]))).toBe("deadline");
    // до человека снова можно достучаться — задача обычная: полчаса без «Принял» тревожат
    expect(alarmOf([stale], NOW, ME, new Set(), new Set([stale.id]))).toBe("unaccepted");
    // услышанное о другом не снимает непрочитанное
    expect(alarmOf([fresh, row("accepted", unread())], NOW, ME, cut, new Set([fresh.id]))).toBe("unread");
  });

  it("D-194: тревога Пульса и вердикт «Задач» — одно правило", () => {
    const stale = row("sent", { created_at: "2026-09-11T03:00:00Z" });
    const fresh = row("sent");
    for (const rows of [[stale], [fresh], [stale, fresh], [row("accepted", { deadline: "2026-09-11T05:00:00Z" })]]) {
      const verdict = attentionOf(rows, { now: NOW });
      expect(alarmOf(rows, NOW, ME) !== null).toBe(!verdict.ok);
    }
  });
});
