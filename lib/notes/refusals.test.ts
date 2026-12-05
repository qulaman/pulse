import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/Toast", () => ({ toast: () => 0, dismissToast: () => undefined }));

const { NetworkError } = await import("@/lib/net");
const { VoiceApiError } = await import("@/lib/voice/api");
const { afterRefusal, MAX_NOTE_ATTEMPTS } = await import("./pending");
const { failureWords, NOTE_REFUSED, NoteRefusal, noteFailureOf, refusedBranch, refusedLine, ServerHiccup } = await import("./mutations");
const { boardRefused, givenUp, isTransient, refusalOf } = await import("./replay");

describe("a note the server keeps refusing is given up, never retried forever (D-255)", () => {
  it("counts the rounds and gives up with the words on the last one", () => {
    let entry: { attempts?: number; failure?: string | null } = {};
    for (let round = 1; round < MAX_NOTE_ATTEMPTS; round += 1) {
      entry = afterRefusal(entry, "Этой доски уже нет");
      expect(entry).toEqual({ attempts: round, failure: null });
    }
    expect(afterRefusal(entry, "Этой доски уже нет")).toEqual({ attempts: MAX_NOTE_ATTEMPTS, failure: "Этой доски уже нет" });
  });

  it("an entry kept before attempts were counted starts from nothing", () => {
    expect(afterRefusal({}, "x").attempts).toBe(1);
  });

  it("the card and the toast say it in Russian", () => {
    expect(refusedLine("Этой доски уже нет")).toBe("Сервер не принял: этой доски уже нет");
    expect(refusedLine(NOTE_REFUSED)).toBe(NOTE_REFUSED);
    expect(givenUp("заметку", "Этой доски уже нет")).toBe("заметку — этой доски уже нет");
    expect(givenUp("доску «План»", NOTE_REFUSED)).toBe("доску «План»");
  });
});

describe("what a PostgREST answer means for a note (D-255)", () => {
  it("no network, and a server that did not answer, keep the note — they are not refusals", () => {
    expect(noteFailureOf({ message: "TypeError: Failed to fetch" }, 0)).toBeInstanceOf(NetworkError);
    for (const status of [500, 502, 503, 504, 401, 408, 429]) {
      const failure = noteFailureOf({ message: "upstream request timeout" }, status);
      expect(failure).toBeInstanceOf(ServerHiccup);
      expect(isTransient(failure)).toBe(true);
      expect(failureWords(failure)).toBe("Сервер не ответил — сохранил, отправлю сам");
    }
  });

  it("a refusal keeps the server's text for the branch rule and gives the person Russian words", () => {
    const rls = noteFailureOf({ message: 'new row violates row-level security policy for table "notes"', code: "42501" }, 403);
    expect(rls).toBeInstanceOf(NoteRefusal);
    expect(isTransient(rls)).toBe(false);
    expect(failureWords(rls)).toBe("Нет прав на эту заметку");

    const fk = noteFailureOf({ message: 'insert or update on table "notes" violates foreign key constraint "notes_board_id_fkey"', code: "23503" }, 409);
    expect(failureWords(fk)).toBe("Этой доски уже нет");

    const branch = noteFailureOf({ message: "bad_parent", code: "P0001" }, 400);
    expect(refusedBranch(branch)).toBe(true);

    const unknown = noteFailureOf({ message: "something nobody mapped", code: "XX000" }, 400);
    expect(failureWords(unknown)).toBe(NOTE_REFUSED);
  });

  it("never shows the database's English", () => {
    for (const message of ['new row violates row-level security policy for table "notes"', "value too long for type character varying(120)", "upstream request timeout"]) {
      for (const status of [400, 403, 409, 503]) expect(failureWords(noteFailureOf({ message }, status))).not.toMatch(/[a-z]{4}/i);
    }
  });

  it("a refusal of the recording's upload is kept with the route's words, else plain Russian", () => {
    expect(refusalOf(new VoiceApiError("bad_ext", 400, { error: { message_ru: "Такой файл не подходит" } }))).toBe("Такой файл не подходит");
    expect(refusalOf(new VoiceApiError("bad_ext", 400, null))).toBe("Сервер не принял запись");
    expect(isTransient(new VoiceApiError("unknown", 401, null))).toBe(true);
    expect(isTransient(new VoiceApiError("rate_limited", 429, null))).toBe(true);
  });
});

describe("a board's refusal is everything insertBoard throws but «no answer» (D-255)", () => {
  it("a rule of the base, or words nobody foresaw, are a refusal; a gateway (NetworkError) or a dead network are not", () => {
    expect(boardRefused(new Error('new row violates row-level security policy for table "mind_boards"'))).toBe(true);
    expect(boardRefused(new Error('new row for relation "mind_boards" violates check constraint "mind_boards_title_check"'))).toBe(true);
    expect(boardRefused(new Error("Could not find the 'x' column of 'mind_boards' in the schema cache"))).toBe(true);
    // a gateway's 5xx reaches the replay as NetworkError (insertBoard), never as its words
    expect(boardRefused(new NetworkError("upstream request timeout"))).toBe(false);
    expect(boardRefused(new Error("Failed to fetch"))).toBe(false);
  });
});
