import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Выдать снова» that did not go says why (D-266): «Сервер не ответил» when the deadline passed — the
 * network is there and the server said nothing — and «Нет связи» only without network. The hook's
 * mutation is taken from `useMutation` here: no React is needed to run its `onError`.
 */
const seen = vi.hoisted(() => ({ options: null as null | { onError: (error: unknown) => void }, toast: vi.fn() }));

vi.mock("@tanstack/react-query", async (actual) => ({
  ...(await actual<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
  useMutation: (options: typeof seen.options) => {
    seen.options = options;
    return { mutate: () => undefined };
  },
}));
vi.mock("@/components/ui/Toast", () => ({ toast: seen.toast, dismissToast: vi.fn() }));
vi.mock("@/lib/push/client", () => ({ kickPush: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabase: () => ({}) }));

import { ApiError } from "@/lib/api/client";
import { RequestTimeout, SLOW_SERVER } from "@/lib/api/deadline";
import { NetworkError } from "@/lib/net";
import { VoiceApiError } from "@/lib/voice/api";

import { REISSUE_OFFLINE_WORDS, REISSUE_SILENT_WORDS, useReissue } from "./mutations";

beforeEach(() => {
  seen.toast.mockReset();
});

describe("«Выдать снова» that did not go (D-266)", () => {
  it("the words", () => {
    expect(REISSUE_SILENT_WORDS).toBe("Сервер не ответил — не выдал, попробуйте ещё раз");
    expect(REISSUE_OFFLINE_WORDS).toBe("Нет связи — не выдал, попробуйте ещё раз");
  });

  it("the director's (the voice route): a passed deadline is the server's silence, a dead network is «нет связи»", () => {
    useReissue("director");
    seen.options!.onError(new VoiceApiError("network", 0, new RequestTimeout(SLOW_SERVER)));
    expect(seen.toast).toHaveBeenLastCalledWith(REISSUE_SILENT_WORDS);
    seen.options!.onError(new VoiceApiError("network", 0, new NetworkError()));
    expect(seen.toast).toHaveBeenLastCalledWith(REISSUE_OFFLINE_WORDS);
  });

  it("a head's (a new task by hand): the same", () => {
    useReissue("manager");
    seen.options!.onError(new RequestTimeout(SLOW_SERVER));
    expect(seen.toast).toHaveBeenLastCalledWith(REISSUE_SILENT_WORDS);
    seen.options!.onError(new NetworkError());
    expect(seen.toast).toHaveBeenLastCalledWith(REISSUE_OFFLINE_WORDS);
  });

  it("a refusal keeps the server's own words", () => {
    useReissue("manager");
    seen.options!.onError(new ApiError(403, "forbidden", "Нет доступа", null));
    expect(seen.toast).toHaveBeenLastCalledWith("Нет доступа");
  });
});
