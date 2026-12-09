import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  answer: { error: null as { message: string; code?: string } | null, status: 204 },
  writes: [] as { deleted_at: string | null; ids: string[] }[],
}));

vi.mock("@/components/ui/Toast", () => ({ toast: mocks.toast }));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabase: () => ({
    from: () => ({
      update: (fields: { deleted_at: string | null }) => ({
        in: async (_column: string, ids: string[]) => {
          mocks.writes.push({ deleted_at: fields.deleted_at, ids });
          return mocks.answer;
        },
      }),
    }),
  }),
}));

import { binFailedWords, NoteRefusal, restoreNotes, ServerHiccup, softDeleteNotes, undoFailedWords, undoRecordedNotes } from "./mutations";
import { NetworkError } from "@/lib/net";

beforeEach(() => {
  mocks.toast.mockReset();
  mocks.answer = { error: null, status: 204 };
  mocks.writes = [];
});

describe("the bin and its undo read the database's answer (D-266)", () => {
  it("a write that landed resolves; one the database refused throws", async () => {
    await expect(softDeleteNotes(["n1", "n2"], "2026-12-09T05:00:00.000Z")).resolves.toBeUndefined();
    expect(mocks.writes[0]).toEqual({ deleted_at: "2026-12-09T05:00:00.000Z", ids: ["n1", "n2"] });

    mocks.answer = { error: { message: "new row violates row-level security policy", code: "42501" }, status: 403 };
    await expect(softDeleteNotes(["n1"])).rejects.toBeInstanceOf(NoteRefusal);
    await expect(restoreNotes(["n1"])).rejects.toBeInstanceOf(NoteRefusal);

    mocks.answer = { error: { message: "upstream" }, status: 503 };
    await expect(restoreNotes(["n1"])).rejects.toBeInstanceOf(ServerHiccup);
  });

  it("«Отменить» of «Записал 3 заметки» that did not land says so and offers it again", async () => {
    mocks.answer = { error: { message: "Failed to fetch" }, status: 0 };
    expect(await undoRecordedNotes(["n1", "n2", "n3"])).toBe(false);
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    const [words, options] = mocks.toast.mock.calls[0]!;
    expect(words).toBe("Не отменил: нет связи — заметки остались");
    expect(options.action.label).toBe("Повторить");

    // the second try lands: quiet, the notes are in the bin
    mocks.answer = { error: null, status: 204 };
    options.action.onClick();
    await vi.waitFor(() => expect(mocks.writes).toHaveLength(2));
    expect(mocks.toast).toHaveBeenCalledTimes(1);
  });

  it("the words never claim a write is kept for later — these are not", () => {
    expect(undoFailedWords(new ServerHiccup())).toBe("Не отменил: сервер не ответил — заметки остались");
    expect(undoFailedWords(new NoteRefusal("x", "42501", "Нет прав на эту заметку"), "заметки в корзине")).toBe("Не отменил: нет прав на эту заметку — заметки в корзине");
    expect(binFailedWords(new NetworkError())).toBe("Не убрал в корзину: нет связи");
    expect(binFailedWords(new Error("boom"))).toBe("Не убрал в корзину: не получилось");
  });
});
