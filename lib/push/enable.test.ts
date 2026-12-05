import { beforeEach, describe, expect, it, vi } from "vitest";

import { enablePushAndSay } from "./enable";

const mocks = vi.hoisted(() => ({ toast: vi.fn(), enablePush: vi.fn(), pushPlatform: vi.fn() }));

vi.mock("@/components/ui/Toast", () => ({ toast: mocks.toast }));
vi.mock("@/lib/push/client", () => ({ enablePush: mocks.enablePush, pushPlatform: mocks.pushPlatform }));

describe("«Включить» push — one way of asking and saying, for the profile, setup, devices and the desk's ring", () => {
  beforeEach(() => {
    mocks.toast.mockReset();
    mocks.enablePush.mockReset();
    mocks.pushPlatform.mockReset().mockReturnValue({ platform: "ios", standalone: true });
  });

  it("allowed: says it is on, in the caller's words when it has its own", async () => {
    mocks.enablePush.mockResolvedValue("granted");
    expect(await enablePushAndSay()).toBe("granted");
    expect(mocks.toast).toHaveBeenLastCalledWith("Уведомления включены", { lifetimeMs: undefined });
    expect(await enablePushAndSay("Уведомления включены на этом устройстве")).toBe("granted");
    expect(mocks.toast).toHaveBeenLastCalledWith("Уведомления включены на этом устройстве", { lifetimeMs: undefined });
  });

  it("allowed on Android: the battery hint, long enough to read", async () => {
    mocks.enablePush.mockResolvedValue("granted");
    mocks.pushPlatform.mockReturnValue({ platform: "android", standalone: true });
    await enablePushAndSay();
    expect(mocks.toast.mock.calls[0][0]).toMatch(/^Уведомления включены\. Чтобы не опаздывали/);
    expect(mocks.toast.mock.calls[0][1]).toEqual({ lifetimeMs: 9000 });
  });

  it("refused: says the browser forbids them; still asking or unsupported — says nothing", async () => {
    mocks.enablePush.mockResolvedValue("denied");
    expect(await enablePushAndSay()).toBe("denied");
    expect(mocks.toast).toHaveBeenCalledWith("Уведомления запрещены в настройках браузера");
    mocks.toast.mockReset();
    mocks.enablePush.mockResolvedValue("default");
    expect(await enablePushAndSay()).toBe("default");
    mocks.enablePush.mockResolvedValue("unsupported");
    expect(await enablePushAndSay()).toBe("unsupported");
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("broken: says it failed and resolves to null, never throws", async () => {
    mocks.enablePush.mockRejectedValue(new Error("subscribe failed"));
    expect(await enablePushAndSay()).toBeNull();
    expect(mocks.toast).toHaveBeenCalledWith("Не получилось включить уведомления");
  });

  it("refused by the server with its own words: says those", async () => {
    mocks.enablePush.mockRejectedValue(Object.assign(new Error("subscribe refused"), { messageRu: "Этот браузер не умеет получать уведомления" }));
    expect(await enablePushAndSay()).toBeNull();
    expect(mocks.toast).toHaveBeenCalledWith("Этот браузер не умеет получать уведомления");
  });
});
