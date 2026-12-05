import { describe, expect, it } from "vitest";

import { ManualTaskSchema } from "./manual-issue";
import { canGive, emptyGive, GIVE_LIMITS, giveBody, givePresets, giveProblems, giveReceipt, giveWhen, isInstant, nextOpening, pendingGiven, reissueBody } from "./give";

// Monday 2026-11-30, 12:00 Aqtobe
const NOW = new Date("2026-11-30T07:00:00Z");

describe("«Новая задача» of a head (D-227)", () => {
  it("the form's check is the route's schema without zod (D-255): the same deadlines pass, the same bounds", () => {
    const stas = "11111111-1111-4111-8111-111111111111";
    const shapes = [
      "2026-12-01T18:00:00+05:00",
      "2026-12-01T18:00:00.000Z",
      "2026-12-01T18:00:00.123456789Z",
      "2026-12-01T18:00Z",
      "2026-12-01T18:00+05:00",
      "2026-12-01T18:00:00+0500",
      "2026-12-01 18:00:00Z",
      "2026-13-01T18:00:00Z",
      "2026-02-30T18:00:00Z",
      "2026-12-01T25:00:00Z",
      "2026-12-01T18:00:00",
      "2026-12-01T18:00:60Z",
    ];
    for (const iso of shapes) {
      const draft = { ...emptyGive([stas]), title: "КП", deadlineIso: iso };
      const schema = ManualTaskSchema.safeParse(giveBody(draft, "22222222-2222-4222-8222-222222222222")).success;
      expect(isInstant(iso), iso).toBe(schema);
      expect(canGive(draft, NOW), iso).toBe(schema);
    }
    const ids = Array.from({ length: GIVE_LIMITS.people + 1 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const body = (draft: Parameters<typeof giveBody>[0]) => ManualTaskSchema.safeParse(giveBody(draft, "22222222-2222-4222-8222-222222222222")).success;
    for (const draft of [
      { ...emptyGive(ids.slice(0, GIVE_LIMITS.people)), title: "x" },
      { ...emptyGive(ids), title: "x" },
      { ...emptyGive([stas]), title: "x".repeat(GIVE_LIMITS.title) },
      { ...emptyGive([stas]), title: "x".repeat(GIVE_LIMITS.title + 1) },
      { ...emptyGive([stas]), title: "x", body: "y".repeat(GIVE_LIMITS.body) },
      { ...emptyGive([stas]), title: "x", body: "y".repeat(GIVE_LIMITS.body + 1) },
    ]) {
      expect(canGive(draft, NOW)).toBe(body(draft));
    }
  });

  it("needs somebody and one line of what to do", () => {
    expect(giveProblems(emptyGive(), NOW)).toEqual(["nobody", "no_title"]);
    const stas = "11111111-1111-4111-8111-111111111111";
    expect(canGive({ ...emptyGive([stas]), title: "  Обзвонить дилеров " }, NOW)).toBe(true);
    // the body is the route's own schema
    expect(ManualTaskSchema.safeParse(giveBody({ ...emptyGive([stas]), title: "КП", deadlineIso: "2026-12-01T18:00:00+05:00", urgent: true }, "22222222-2222-4222-8222-222222222222")).success).toBe(true);
    expect(giveProblems({ ...emptyGive(["stas"]), title: "x".repeat(301) }, NOW)).toEqual(["title_long"]);
    expect(giveProblems({ ...emptyGive(Array.from({ length: 21 }, (_, i) => `p${i}`)), title: "x" }, NOW)).toEqual(["too_many"]);
    expect(giveProblems({ ...emptyGive(["stas"]), title: "x", deadlineIso: "2026-11-30T11:00:00+05:00" }, NOW)).toEqual(["deadline_past"]);
  });

  it("the body of the route: trimmed, one person once, only what was said", () => {
    expect(giveBody({ assigneeIds: ["stas", "stas", "aigul"], title: " Обзвонить   дилеров ", body: "  ", deadlineIso: null, urgent: false }, "key")).toEqual({
      assignee_ids: ["stas", "aigul"],
      title: "Обзвонить дилеров",
      client_request_id: "key",
    });
    expect(giveBody({ assigneeIds: ["stas"], title: "КП", body: "Цены с Айгуль", deadlineIso: "2026-12-01T18:00:00+05:00", urgent: true }, "k")).toMatchObject({
      body: "Цены с Айгуль",
      deadline_iso: "2026-12-01T18:00:00+05:00",
      priority: "high",
    });
  });

  it("the receipt names one or two, counts more", () => {
    expect(giveReceipt(["Стас Ибраев"])).toBe("Поручено · Стас");
    expect(giveReceipt(["Стас Ибраев", "Айгуль Сейтказиева"])).toBe("Поручено · Стас и Айгуль");
    expect(giveReceipt(["a b", "c d", "e f"])).toBe("Поручено · 3 человека");
  });

  it("the quiet hours say when it goes", () => {
    expect(giveWhen(true, "08:00")).toBe("уйдёт в 08:00");
    expect(giveWhen(false, "08:00")).toBeNull();
  });

  it("the deadline chips: today, tomorrow, Friday and the month's last working day, 18:00", () => {
    expect(givePresets(NOW)).toEqual([
      { label: "Сегодня", iso: "2026-11-30T18:00:00+05:00" },
      { label: "Завтра", iso: "2026-12-01T18:00:00+05:00" },
      { label: "Конец недели", iso: "2026-12-04T18:00:00+05:00" },
    ]);
    // late in the evening «Сегодня» is gone; on Saturday the week's end is next Friday
    expect(givePresets(new Date("2026-12-05T14:00:00Z")).map((p) => p.label)).toEqual(["Завтра", "Конец недели", "Конец месяца"]);
    expect(givePresets(new Date("2026-12-05T14:00:00Z")).find((p) => p.label === "Конец месяца")?.iso).toBe("2026-12-31T18:00:00+05:00");
  });

  it("the rows «У отдела» shows at the tap, one per person; held for the morning outside the window", () => {
    const rows = pendingGiven(
      { assigneeIds: ["stas", "aigul"], title: "КП", body: "", deadlineIso: null, urgent: false },
      { requestId: "r", people: [{ id: "stas", full_name: "Стас Ибраев" }], head: { id: "marat", full_name: "Марат Оспанов" }, departmentId: "sales", companyId: "c", now: NOW, heldUntil: null },
    );
    expect(rows.map((row) => [row.id, row.status, row.assignee?.full_name, row.department_id])).toEqual([
      ["pending:r:0", "sent", "Стас Ибраев", "sales"],
      ["pending:r:1", "sent", "", "sales"],
    ]);
    const held = pendingGiven(emptyGive(["stas"]), { requestId: "r", people: [], head: { id: "m", full_name: "М" }, departmentId: null, companyId: "c", now: NOW, heldUntil: "2026-12-01T03:00:00Z" });
    expect(held[0]?.status).toBe("scheduled");
  });
});

describe("the quiet hours' opening", () => {
  it("this morning before it, tomorrow after the evening", () => {
    expect(nextOpening(new Date("2026-11-30T01:00:00Z"), "08:00")).toBe("2026-11-30T03:00:00.000Z");
    expect(nextOpening(new Date("2026-11-30T17:00:00Z"), "08:00")).toBe("2026-12-01T03:00:00.000Z");
  });
});

describe("«Выдать снова» of a head goes as «Новая задача» (D-139, D-227)", () => {
  const stas = "11111111-1111-4111-8111-111111111111";
  const key = "22222222-2222-4222-8222-222222222222";

  it("the same words to the person picked, the deadline picked, «срочно» kept — the route's own schema", () => {
    const body = reissueBody({ title: " Обзвонить  дилеров ", body: "Список у Айгуль", priority: "high" }, stas, "2026-12-01T18:00:00+05:00", key);
    expect(body).toEqual({
      assignee_ids: [stas],
      title: "Обзвонить дилеров",
      body: "Список у Айгуль",
      deadline_iso: "2026-12-01T18:00:00+05:00",
      priority: "high",
      client_request_id: key,
    });
    expect(ManualTaskSchema.safeParse(body).success).toBe(true);
  });

  it("no deadline, no details, a plain one — only what there is; long words are cut to the form's bounds", () => {
    expect(reissueBody({ title: "КП", body: null, priority: "normal" }, stas, null, key)).toEqual({ assignee_ids: [stas], title: "КП", client_request_id: key });
    const long = reissueBody({ title: "x".repeat(400), body: "y".repeat(2500) }, stas, null, key);
    expect(long.title).toHaveLength(300);
    expect(long.body).toHaveLength(2000);
    expect(ManualTaskSchema.safeParse(long).success).toBe(true);
  });
});
