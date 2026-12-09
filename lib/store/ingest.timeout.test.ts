import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequestTimeout } from "../api/deadline";
import { VoiceApiError, type VoiceApi } from "../voice/api";
import type { KeptPhrase } from "../voice/kept";
import { bindIngestOwner, useIngestStore } from "./ingest";

// Hoisted: vi.mock runs before the imports it replaces.
const api = vi.hoisted(() => ({ uploadUrl: vi.fn(), uploadAudio: vi.fn(), transcribe: vi.fn(), parse: vi.fn(), confirm: vi.fn() })) satisfies Record<keyof VoiceApi, unknown>;
const said = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("@/components/ui/Toast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui/Toast")>()), toast: said.toast }));
vi.mock("../voice/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../voice/api")>()), voiceApi: api }));

/** The phone's store, in memory (lib/voice/kept.ts keeps the same contract over IndexedDB). */
const phone = vi.hoisted(() => ({ rows: new Map<string, KeptPhrase>() }));
vi.mock("../voice/kept", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../voice/kept")>()),
  keepPhrase: async (entry: KeptPhrase) => {
    phone.rows.set(entry.id, entry);
    return true;
  },
  patchPhrase: async (id: string, patch: Partial<KeptPhrase>) => {
    const next = { ...phone.rows.get(id)!, ...patch };
    phone.rows.set(id, next);
    return next;
  },
  dropPhrase: async (id: string) => void phone.rows.delete(id),
  claimPhrase: () => true,
  releasePhrase: () => undefined,
  markParked: () => undefined,
  forgetParked: () => undefined,
}));

beforeEach(() => {
  vi.clearAllMocks();
  phone.rows.clear();
  bindIngestOwner("u-dir");
  useIngestStore.getState().reset();
});

afterEach(() => {
  bindIngestOwner(null);
});

describe("a parse with no answer in 75 s (D-266)", () => {
  it("waits on the phone like a dead network, and says what happened", async () => {
    api.parse.mockRejectedValue(new VoiceApiError("network", 0, new RequestTimeout()));
    await useIngestStore.getState().submitText("Марату отчёт к пятнице");

    expect(useIngestStore.getState().stage).toBe("kept");
    expect([...phone.rows.values()][0]).toMatchObject({ stage: "heard", transcript: "Марату отчёт к пятнице" });
    expect(said.toast).toHaveBeenCalledWith("Сервер долго не отвечает. Текст сохранил — разберу сам");
  });

  it("a dead network keeps its own words", async () => {
    api.parse.mockRejectedValue(new VoiceApiError("network", 0, new TypeError("Failed to fetch")));
    await useIngestStore.getState().submitText("Марату отчёт к пятнице");
    expect(said.toast).toHaveBeenCalledWith("Нет связи. Текст сохранил — разберу, как появится сеть");
  });
});
