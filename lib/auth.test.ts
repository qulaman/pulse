import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => null }));

const { AuthError, loadProfile } = await import("./auth");

type Claims = { data: { claims: { sub: string } } | null; error: { name: string; message: string; status?: number } | null };
type Read = {
  data: { id: string; company_id: string; role: string; is_active: boolean; full_name: string } | null;
  error: { message: string; code?: string } | null;
  status: number;
};

const ROW = { id: "u1", company_id: "c1", role: "employee", is_active: true, full_name: "Айгуль" };
const SIGNED = { data: { claims: { sub: "u1" } }, error: null };

/** A Supabase client that answers getClaims and the one profile read as told. */
function client(claims: Claims, read: Read = { data: ROW, error: null, status: 200 }) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => read,
  };
  return { auth: { getClaims: async () => claims }, from: () => chain } as unknown as Parameters<typeof loadProfile>[0];
}

async function outcome(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof AuthError) return `auth ${error.status} ${error.code}`;
    return "error";
  }
}

describe("loadProfile — what is «not signed in» and what is a hiccup", () => {
  it("a working session gives the profile", async () => {
    await expect(loadProfile(client(SIGNED))).resolves.toMatchObject({ userId: "u1", companyId: "c1", role: "employee" });
  });

  it("no session, a refused token, no profile row — 401", async () => {
    expect(await outcome(loadProfile(client({ data: null, error: null })))).toBe("auth 401 unauthorized");
    expect(await outcome(loadProfile(client({ data: null, error: { name: "AuthSessionMissingError", message: "missing", status: 400 } })))).toBe(
      "auth 401 unauthorized",
    );
    expect(await outcome(loadProfile(client({ data: null, error: { name: "AuthInvalidJwtError", message: "bad", status: 400 } })))).toBe(
      "auth 401 unauthorized",
    );
    expect(await outcome(loadProfile(client({ data: null, error: { name: "AuthApiError", message: "session_not_found", status: 403 } })))).toBe(
      "auth 401 unauthorized",
    );
    expect(await outcome(loadProfile(client(SIGNED, { data: null, error: null, status: 200 })))).toBe("auth 401 unauthorized");
  });

  it("the base refusing the token itself is 401 too", async () => {
    expect(await outcome(loadProfile(client(SIGNED, { data: null, error: { message: "JWT expired", code: "PGRST303" }, status: 401 })))).toBe(
      "auth 401 unauthorized",
    );
  });

  it("a switched-off person — 403 inactive", async () => {
    expect(await outcome(loadProfile(client(SIGNED, { data: { ...ROW, is_active: false }, error: null, status: 200 })))).toBe(
      "auth 403 inactive",
    );
  });

  it("Auth that does not answer is not a sign-out: a plain error", async () => {
    for (const error of [
      { name: "AuthRetryableFetchError", message: "fetch failed", status: 0 },
      { name: "AuthRetryableFetchError", message: "Service Unavailable", status: 503 },
      { name: "AuthUnknownError", message: "Unexpected token <" },
      { name: "AuthApiError", message: "Internal", status: 500 },
    ]) {
      expect(await outcome(loadProfile(client({ data: null, error })))).toBe("error");
    }
  });

  it("a profile read that fails on the way is not a sign-out: a plain error", async () => {
    for (const read of [
      { data: null, error: { message: "TypeError: fetch failed", code: "" }, status: 0 },
      { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" }, status: 500 },
      { data: null, error: { message: "upstream connect error", code: undefined }, status: 503 },
    ]) {
      expect(await outcome(loadProfile(client(SIGNED, read)))).toBe("error");
    }
  });
});
