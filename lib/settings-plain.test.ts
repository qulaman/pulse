import { describe, expect, it } from "vitest";

import { CompanySettingsSchema, DEFAULT_SECRETARY_ACTIONS, parseCompanySettings } from "./settings";
import {
  CONFIDENCE_STEPS,
  PLAIN_SECRETARY_ACTIONS,
  plainCompanySettings,
  RETENTION_CLOSED_STEPS,
  RETENTION_DEFAULTS,
  RETENTION_ORPHAN_STEPS,
  stepsWith,
} from "./settings-plain";

describe("the settings' choices, the phone's and the desk's", () => {
  it("keep the steps they had", () => {
    expect(CONFIDENCE_STEPS).toEqual([0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(RETENTION_CLOSED_STEPS).toEqual([30, 90, 180, 365]);
    expect(RETENTION_ORPHAN_STEPS).toEqual([7, 30, 90]);
  });

  it("a value set some other way is its own step, in order, never twice", () => {
    expect(stepsWith(RETENTION_ORPHAN_STEPS, 14)).toEqual([7, 14, 30, 90]);
    expect(stepsWith(RETENTION_ORPHAN_STEPS, 30)).toEqual([7, 30, 90]);
    expect(stepsWith(CONFIDENCE_STEPS, 0.75)).toEqual([0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1]);
  });

  it("the screens' default terms are the schema's", () => {
    expect(CompanySettingsSchema.parse({}).voice_retention).toEqual(RETENTION_DEFAULTS);
    expect(CompanySettingsSchema.parse({ voice_retention: "broken" }).voice_retention).toEqual(RETENTION_DEFAULTS);
  });
});

/** A row as the server writes it: every section saved once from «Настройки», the server's keys too. */
const SAVED = {
  brand: { logo_url: "https://example.com/logo.png", accent: "#1A2B3C", tagline: "Строим" },
  stt: { provider: "elevenlabs", fallback: "openai", language: "ru" },
  parser: { model: "deepseek-chat", escalation_model: "claude-sonnet-5", escalate: false, kinds: ["task", "note", "points"] },
  parser_rules: {
    versions: [
      {
        version: 2,
        text: "Склад — это Ерлан",
        saved_at: "2026-11-20T10:00:00Z",
        saved_by: "u1",
        saved_by_name: "Директор",
        eval: { cases: 81, failed: 1, assignee: 0.99, f1: 0.95, deadline: 0.97, model: "deepseek-chat", cost_usd: 0.12 },
      },
    ],
    request_id: "r-1",
  },
  vocabulary: ["Арлан", "Склад №2"],
  vocabulary_meta: { "арлан": { kind: "counterparty", added_at: "2026-11-01T00:00:00Z", added_by: "u1" } },
  word_kinds: [
    { id: "counterparty", label: "Контрагент" },
    { id: "tool", label: "Инструмент" },
  ],
  conventions: [
    { key: "before_lunch", phrase: "до обеда", time: "12:00", day: "same", confidence: 0.8 },
    { key: "end_of_week", phrase: "к концу недели", time: "17:00", day: "friday", confidence: 0.6 },
  ],
  matching: { autoThreshold: 0.9, minGap: 0.1 },
  points_enabled: true,
  rating_mode: "full",
  mascot_seasons: false,
  mascot_telegraph: false,
  lab_for_all: true,
  dev_tools: true,
  points_rules: {
    quick_accept: 2,
    quick_accept_min: 15,
    on_time: 4,
    early: 6,
    late_on: true,
    late: 3,
    reactions: { like: 2, fire: 20, heart: 50, clap: 1, zap: 0, think: 0, dislike: 0 },
    daily_report: 1,
    daily_report_missed: 5,
  },
  ether_events: { merch: false, praise: true },
  delivery_window: { from: "09:00", to: "24:00" },
  secretary: {
    escalate_after_min: 5,
    actions: [
      { code: "coffee", label: "Кофе", icon: "☕", synonyms: ["кофе"] },
      { code: "taxi", label: "Такси", icon: "", synonyms: [], scene: "taxi" },
    ],
    security_phone: "+7 701 000 00 00",
  },
  dictionary: { dismissed: ["u1:склад"], dismissed_words: ["арлан"] },
  daily_report: {
    enabled: true,
    workdays: [5, 1, 2, 3, 4],
    holidays: ["2026-12-16", "2026-01-01"],
    work_start: "08:30",
    remind_at: "17:30",
    ask_from: "16:00",
    started_on: "2026-11-01",
    checked_on: "2026-12-03",
  },
  morning_brief: { enabled: false },
  voice_retention: { closed_days: 180, orphan_days: 7 },
  departments: { overdue_days: 3 },
};

describe("the phone reads a settings row without zod (D-255, D-126)", () => {
  it("an empty row is the schema's defaults, every section", () => {
    expect(plainCompanySettings({})).toEqual(parseCompanySettings({}));
    expect(plainCompanySettings(null)).toEqual(parseCompanySettings(null));
  });

  it("a row the server wrote reads as the schema reads it", () => {
    expect(plainCompanySettings(SAVED)).toEqual(parseCompanySettings(SAVED));
  });

  it("a row with some sections reads the rest as defaults", () => {
    for (const key of Object.keys(SAVED) as (keyof typeof SAVED)[]) {
      const row = { [key]: SAVED[key] };
      expect(plainCompanySettings(row), key).toEqual(parseCompanySettings(row));
    }
  });

  it("the secretary's default buttons are the schema's", () => {
    expect(PLAIN_SECRETARY_ACTIONS).toEqual(DEFAULT_SECRETARY_ACTIONS);
  });

  it("a value of the wrong kind reads as its default, never as a broken read", () => {
    const plain = plainCompanySettings({ points_enabled: "yes", delivery_window: { from: 8 }, daily_report: { workdays: "weekdays" }, secretary: { actions: [{ code: "" }] } });
    expect(plain.points_enabled).toBe(false);
    expect(plain.delivery_window).toEqual({ from: "08:00", to: "21:00" });
    expect(plain.daily_report.workdays).toEqual([1, 2, 3, 4, 5]);
    expect(plain.secretary.actions).toEqual(DEFAULT_SECRETARY_ACTIONS);
  });
});
