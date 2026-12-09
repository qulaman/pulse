import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PendingMedia } from "./pending";
import { deliverMedia, isTransientMedia, mediaRound, type MediaDeps } from "./replay";

/** The phone's store, in memory (./pending.ts keeps the same contract over IndexedDB). */
const phone = vi.hoisted(() => ({ rows: new Map<string, PendingMedia>(), claimed: new Set<string>() }));

vi.mock("./pending", () => ({
  listMedia: async (userId: string) => [...phone.rows.values()].filter((item) => item.userId === userId),
  patchMedia: async (id: string, patch: Partial<PendingMedia>) => {
    const current = phone.rows.get(id);
    if (current) phone.rows.set(id, { ...current, ...patch });
  },
  dropMedia: async (id: string) => void phone.rows.delete(id),
  claimMedia: (id: string) => (phone.claimed.has(id) ? false : (phone.claimed.add(id), true)),
  releaseMedia: (id: string) => void phone.claimed.delete(id),
}));

function item(overrides: Partial<PendingMedia> = {}): PendingMedia {
  return {
    id: "m-1",
    kind: "photo",
    userId: "u-1",
    companyId: "c-1",
    taskId: "t-1",
    crid: "k-1",
    blob: new Blob(["x"]),
    mime: "image/jpeg",
    ext: "jpg",
    durationMs: null,
    text: "",
    partial: false,
    filePath: "c-1/u-1/k-1.jpg",
    createdAt: "2026-12-09T10:00:00.000Z",
    attempts: 0,
    ...overrides,
  } as PendingMedia;
}

const late = { error: { message: "RequestTimeout: Сервер не ответил вовремя" } };

beforeEach(() => {
  phone.rows.clear();
  phone.claimed.clear();
});

describe("a file whose row the base did not answer in time stays on the phone (D-266)", () => {
  it("a photo of a thread: «later», not «фото не прошло»", async () => {
    const deps: MediaDeps = { upload: vi.fn(), insertMessage: vi.fn().mockResolvedValue(late), handIn: vi.fn() };
    const error = await deliverMedia(item(), deps).catch((e: unknown) => e);
    expect(isTransientMedia(error)).toBe(true);
  });

  it("a report with a photo whose task moved on: its photo for the thread waits too", async () => {
    const deps: MediaDeps = { upload: vi.fn(), insertMessage: vi.fn().mockResolvedValue(late), handIn: vi.fn().mockResolvedValue({ status: 409 }) };
    const error = await deliverMedia(item({ kind: "report" }), deps).catch((e: unknown) => e);
    expect(isTransientMedia(error)).toBe(true);
  });

  it("the round keeps it, untouched, for the next round", async () => {
    phone.rows.set("m-1", item());
    const deps: MediaDeps = { upload: vi.fn(), insertMessage: vi.fn().mockResolvedValue(late), handIn: vi.fn() };
    expect(await mediaRound("u-1", deps)).toEqual({ sent: 0, refused: [] });
    expect(phone.rows.get("m-1")?.attempts).toBe(0);
  });

  it("a report's hand-in that got no answer (status 0 from the 75 s deadline) waits too", async () => {
    const deps: MediaDeps = { upload: vi.fn(), insertMessage: vi.fn(), handIn: vi.fn().mockResolvedValue({ status: 0 }) };
    const error = await deliverMedia(item({ kind: "report" }), deps).catch((e: unknown) => e);
    expect(isTransientMedia(error)).toBe(true);
    expect(deps.insertMessage).not.toHaveBeenCalled();
  });
});
