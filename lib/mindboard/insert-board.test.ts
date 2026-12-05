import { beforeEach, describe, expect, it, vi } from "vitest";

/** PostgREST's answers, in the order the calls ask for them. */
const { answers } = vi.hoisted(() => ({ answers: [] as { data: unknown; error: { message: string; code?: string } | null; status: number }[] }));
vi.mock("@/components/ui/Toast", () => ({ toast: () => undefined }));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabase: () => {
    const chain = { insert: () => chain, select: () => chain, eq: () => chain, single: async () => answers.shift() };
    return { from: () => chain };
  },
}));

const { NetworkError } = await import("@/lib/net");
const { insertBoard } = await import("./mutations");

const me = { userId: "u1", companyId: "c1" };
const row = { id: "b1", title: "План", client_request_id: "b1" };

beforeEach(() => {
  answers.length = 0;
});

describe("insertBoard: only the server's word on the board is a refusal (D-255)", () => {
  it("no answer — no network, a gateway, a rate limit — is NetworkError", async () => {
    for (const status of [0, 401, 408, 429, 502, 504]) {
      answers.push({ data: null, error: { message: "upstream request timeout" }, status });
      await expect(insertBoard(me, row)).rejects.toBeInstanceOf(NetworkError);
    }
  });

  it("a board that landed before, whose read-back got no answer, is not refused", async () => {
    answers.push({ data: null, error: { message: 'duplicate key value violates unique constraint "mind_boards_client_request_id_key"', code: "23505" }, status: 409 });
    answers.push({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 });
    await expect(insertBoard(me, row)).rejects.toBeInstanceOf(NetworkError);
  });

  it("a board that landed before is read back", async () => {
    answers.push({ data: null, error: { message: "duplicate key", code: "23505" }, status: 409 });
    answers.push({ data: { id: "b1" }, error: null, status: 200 });
    await expect(insertBoard(me, row)).resolves.toEqual({ id: "b1" });
  });

  it("a refusal, in words foreseen or not, is a plain Error", async () => {
    answers.push({ data: null, error: { message: "Could not find the 'x' column of 'mind_boards' in the schema cache", code: "PGRST204" }, status: 400 });
    const error = await insertBoard(me, row).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NetworkError);
  });
});
