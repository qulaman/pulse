import { describe, expect, it } from "vitest";

import type { BusySpan } from "@/lib/desk/busy";

import type { CalendarEvent } from "./queries";
import { clashWords, directorClash, directorsOf, hearsRecording, mineFor, oneMineFor, ownMeetings, privateSpans, privateWord, secretaryIdsOf, secretaryMayChange, secretaryRefusal, SPENT_KEY, takesPart } from "./secretary";

// the Aqtobe wall clock (+05:00), a Tuesday
const DAY = "2026-12-08";
const at = (hm: string) => `${DAY}T${hm}:00+05:00`;
const span = (from: string, to: string): BusySpan => ({ starts_at: at(from), ends_at: at(to) });
const iso = (hm: string) => new Date(at(hm)).toISOString();
const wall = (spans: BusySpan[]) => spans.map((one) => [new Date(one.starts_at).toISOString(), new Date(one.ends_at).toISOString()]);

const BOSS = "boss";
const SAULE = "saule";

type Who = [string, "going" | "invited" | "declined"];
function meeting(id: string, from: string, to: string | null, people: Who[] = [], extra: Partial<CalendarEvent> = {}): CalendarEvent {
  const author = extra.author_id ?? BOSS;
  return {
    id,
    title: `Встреча ${id}`,
    starts_at: at(from),
    ends_at: to ? at(to) : null,
    author_id: author,
    audio_path: null,
    body: null,
    cancelled_at: null,
    company_id: "c",
    created_at: "2026-12-01T00:00:00Z",
    everyone: false,
    inbox_item_id: null,
    location: null,
    private: false,
    recurrence_on: null,
    recurrence_rule_id: null,
    remind_before_min: 30,
    reminded_at: null,
    request_id: null,
    set_by: null,
    source_transcript: null,
    updated_at: "2026-12-01T00:00:00Z",
    ...extra,
    participants: [[author, "going"] as Who, ...people].map(([user_id, status]) => ({ event_id: id, user_id, status, reason: null, responded_at: null, created_at: "", added_by: null, person: null })),
  };
}

describe("own meetings (the own-only filter)", () => {
  const hers = meeting("hers", "10:00", "11:00", [[SAULE, "invited"]]);
  const refused = meeting("refused", "12:00", "13:00", [[SAULE, "declined"]]);
  const his = meeting("his", "14:00", "15:00", [["erlan", "going"]]);

  it("a meeting is hers when she made it or is on its list — whatever she answered", () => {
    expect(takesPart(hers, SAULE)).toBe(true);
    expect(takesPart(refused, SAULE)).toBe(true);
    expect(takesPart(his, SAULE)).toBe(false);
    expect(takesPart(meeting("own", "09:00", null, [], { author_id: SAULE }), SAULE)).toBe(true);
    expect(takesPart(hers, "")).toBe(false);
  });

  it("keeps the same list when nothing is left out", () => {
    const list = [hers, refused];
    expect(ownMeetings(list, SAULE)).toBe(list);
    expect(ownMeetings([hers, his, refused], SAULE).map((event) => event.id)).toEqual(["hers", "refused"]);
  });

  it("a director's «mine» is the company's calendar; a secretary's — only hers; nobody known — nothing yet", () => {
    const all = [hers, his, refused];
    expect(mineFor(all, { userId: BOSS, role: "director" })).toBe(all);
    expect(mineFor(all, { userId: SAULE, role: "secretary" })?.map((event) => event.id)).toEqual(["hers", "refused"]);
    expect(mineFor(all, { userId: "erlan", role: "employee" })?.map((event) => event.id)).toEqual(["his"]);
    expect(mineFor(all, null)).toBeUndefined();
    expect(mineFor(undefined, { userId: SAULE, role: "secretary" })).toBeUndefined();
  });

  it("one meeting by id: hers stays, the director's is not hers", () => {
    expect(oneMineFor(his, { userId: SAULE, role: "secretary" })).toBeNull();
    expect(oneMineFor(hers, { userId: SAULE, role: "secretary" })).toBe(hers);
    expect(oneMineFor(his, { userId: BOSS, role: "director" })).toBe(his);
    expect(oneMineFor(null, { userId: SAULE, role: "secretary" })).toBeNull();
    expect(oneMineFor(his, null)).toBeUndefined();
  });
});

describe("what a director's form says of «Личное»", () => {
  it("a new meeting always says it", () => {
    expect(privateWord(null, false)).toEqual({ private: false });
    expect(privateWord(undefined, true)).toEqual({ private: true });
  });

  it("an edit says it only when the switch was moved from where the meeting had it", () => {
    expect(privateWord({ private: false }, false)).toEqual({});
    expect(privateWord({ private: true }, true)).toEqual({});
    expect(privateWord({ private: false }, true)).toEqual({ private: true });
    expect(privateWord({ private: true }, false)).toEqual({ private: false });
  });
});

describe("who hears the recording a meeting was set with", () => {
  const seat = (user_id: string, added_by: string | null) => ({ event_id: "m", user_id, status: "invited", reason: null, responded_at: null, created_at: "", added_by, person: null });
  const voiced = meeting("m", "10:00", "11:00", [], { audio_path: "c/boss/1.webm" });
  const withSeats = { ...voiced, participants: [...voiced.participants, seat("erlan", null), seat("aigul", SAULE)] };

  it("whoever said it and any director", () => {
    expect(hearsRecording(withSeats, { userId: BOSS, isDirector: true })).toBe(true);
    expect(hearsRecording(withSeats, { userId: "boss2", isDirector: true })).toBe(true);
    expect(hearsRecording({ ...withSeats, author_id: "erlan" }, { userId: "erlan", isDirector: false })).toBe(true);
  });

  it("a person the director seated hears it; a person the secretary seated does not", () => {
    expect(hearsRecording(withSeats, { userId: "erlan", isDirector: false })).toBe(true);
    expect(hearsRecording(withSeats, { userId: "aigul", isDirector: false })).toBe(false);
  });

  it("a secretary without a seat, and nobody at all, hear nothing", () => {
    expect(hearsRecording(withSeats, { userId: SAULE, isDirector: false })).toBe(false);
    expect(hearsRecording(withSeats, { userId: "", isDirector: false })).toBe(false);
  });
});

describe("private time: busy spans minus the meetings she sees", () => {
  it("what no visible meeting covers is left", () => {
    // busy 10–12 merged from a visible 10–11 and a private 11–12
    const visible = [meeting("v", "10:00", "11:00")];
    expect(wall(privateSpans([span("10:00", "12:00")], visible))).toEqual([[iso("11:00"), iso("12:00")]]);
  });

  it("a private meeting inside a visible one leaves nothing; around one — two pieces", () => {
    expect(privateSpans([span("10:00", "11:00")], [meeting("v", "09:30", "11:30")])).toEqual([]);
    expect(wall(privateSpans([span("09:00", "13:00")], [meeting("v", "10:00", "11:00")]))).toEqual([
      [iso("09:00"), iso("10:00")],
      [iso("11:00"), iso("13:00")],
    ]);
  });

  it("a meeting without an end covers an hour; a cancelled one covers nothing", () => {
    expect(privateSpans([span("10:00", "11:00")], [meeting("v", "10:00", null)])).toEqual([]);
    expect(wall(privateSpans([span("10:00", "11:00")], [meeting("gone", "10:00", "11:00", [], { cancelled_at: "2026-12-07T00:00:00Z" })]))).toEqual([[iso("10:00"), iso("11:00")]]);
  });

  it("several spans, overlapping meetings, slivers dropped", () => {
    const visible = [meeting("a", "10:00", "10:30"), meeting("b", "10:15", "11:00"), meeting("c", "15:00", "15:59")];
    const spans = [span("10:00", "11:00"), span("14:00", "16:00")];
    expect(wall(privateSpans(spans, visible))).toEqual([
      [iso("14:00"), iso("15:00")],
      [iso("15:59"), iso("16:00")],
    ]);
    // half a minute of a span past the meeting's end is the clock's rounding, not a private meeting
    expect(privateSpans([{ starts_at: at("10:00"), ends_at: "2026-12-08T06:00:30Z" }], [meeting("v", "10:00", "11:00")])).toEqual([]);
  });

  it("no meetings seen: all of the busy time is private", () => {
    expect(wall(privateSpans([span("10:00", "11:00")], []))).toEqual([[iso("10:00"), iso("11:00")]]);
  });
});

describe("does a stretch run into the director's busy time", () => {
  const known = [
    meeting("visible", "10:00", "11:00", [["erlan", "going"]]),
    meeting("refused", "13:00", "14:00", [], { author_id: "other", participants: [] }),
    meeting("other-director", "16:00", "17:00", [], { author_id: "boss2" }),
  ];
  // boss: visible 10–11 and a private 11:30–12:30; boss2: 16–17 (the busy spans of both, merged)
  const spans = [span("10:00", "11:00"), span("11:30", "12:30"), span("16:00", "17:00")];

  it("his meeting and his private time both count", () => {
    expect(wall(directorClash({ spans, known, directorId: BOSS, from: at("10:30"), to: at("11:45") }))).toEqual([
      [iso("10:00"), iso("11:00")],
      [iso("11:30"), iso("12:30")],
    ]);
  });

  it("a free stretch, and the stretch's edges touching his time, are no clash", () => {
    expect(directorClash({ spans, known, directorId: BOSS, from: at("12:30"), to: at("13:30") })).toEqual([]);
    expect(directorClash({ spans, known, directorId: BOSS, from: at("11:00"), to: at("11:30") })).toEqual([]);
  });

  it("another director's meeting is not his; a meeting being moved never runs into itself", () => {
    expect(directorClash({ spans, known, directorId: BOSS, from: at("16:00"), to: at("17:00") })).toEqual([]);
    expect(directorClash({ spans, known, directorId: BOSS, exceptId: "visible", from: at("10:15"), to: at("10:45") })).toEqual([]);
  });

  it("a meeting he refused does not make him busy", () => {
    const refused = [meeting("r", "13:00", "14:00", [[BOSS, "declined"]], { author_id: "boss2" })];
    expect(directorClash({ spans: [], known: refused, directorId: BOSS, from: at("13:00"), to: at("14:00") })).toEqual([]);
  });

  it("before the spans are read, the meetings known still speak", () => {
    expect(wall(directorClash({ spans: null, known, directorId: BOSS, from: at("10:30"), to: at("12:00") }))).toEqual([[iso("10:00"), iso("11:00")]]);
  });

  it("said in one line", () => {
    expect(clashWords([])).toBeNull();
    expect(clashWords([span("15:00", "16:00")])).toBe("Директор в это время занят · 15:00–16:00");
    expect(clashWords([span("09:00", "10:00"), span("11:00", "12:00"), span("13:00", "14:00")])).toBe("Директор в это время занят · 09:00–10:00, 11:00–12:00 и ещё 1");
  });
});

describe("what the secretary may do and for whom", () => {
  it("anything but a private meeting", () => {
    expect(secretaryMayChange({ private: false })).toBe(true);
    expect(secretaryMayChange({ private: true })).toBe(false);
  });

  it("the active directors, by name", () => {
    const people = [
      { id: "1", full_name: "Шолпан Аманова", role: "director", is_active: true },
      { id: "2", full_name: "Аян Сапаров", role: "director", is_active: true },
      { id: "3", full_name: "Бывший Директор", role: "director", is_active: false },
      { id: "4", full_name: "Сауле Ахметова", role: "secretary", is_active: true },
    ];
    expect(directorsOf(people).map((person) => person.id)).toEqual(["2", "1"]);
  });
});

describe("her forms offer no secretary (D-256)", () => {
  it("every secretary of the company, herself included, and nobody else", () => {
    const people = [
      { id: "1", role: "director" },
      { id: "2", role: "secretary" },
      { id: "3", role: "employee" },
      { id: "4", role: "secretary" },
      { id: "5", role: null },
    ];
    expect(secretaryIdsOf(people)).toEqual(["2", "4"]);
    expect(secretaryIdsOf([])).toEqual([]);
  });
});

describe("the server's limits on her writes, in words", () => {
  it("each code finds its words inside the server's message", () => {
    expect(secretaryRefusal("event_too_long")).toBe("Слишком длинно: название — до 200 знаков");
    expect(secretaryRefusal("P0001: event_bad_time")).toBe("Проверьте время встречи");
    expect(secretaryRefusal("too_many_meetings")).toBe("На сегодня встреч поставлено слишком много");
  });
  it("any other refusal is not one of them — and a spent key is not a limit", () => {
    expect(secretaryRefusal("forbidden")).toBeNull();
    expect(secretaryRefusal(SPENT_KEY)).toBeNull();
  });
});
