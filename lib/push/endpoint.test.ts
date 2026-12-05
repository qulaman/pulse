import { describe, expect, it } from "vitest";

import { isPushEndpoint, MAX_DEVICES_PER_PERSON, targetsByPerson } from "./endpoint";

describe("targetsByPerson — whom the worker pushes to", () => {
  const sub = (user_id: string, n: number, endpoint = `https://fcm.googleapis.com/fcm/send/${user_id}-${n}`) => ({ id: `${user_id}-${n}`, user_id, endpoint });

  it("groups by person and skips an address that is no push service", () => {
    const byPerson = targetsByPerson([sub("a", 1), sub("b", 1), sub("a", 2, "https://10.255.255.1/x"), sub("a", 3)]);
    expect(byPerson.get("a")?.map((s) => s.id)).toEqual(["a-1", "a-3"]);
    expect(byPerson.get("b")?.map((s) => s.id)).toEqual(["b-1"]);
  });

  it("a person whose only address is refused has no targets at all", () => {
    expect(targetsByPerson([sub("c", 1, "http://fcm.googleapis.com/x")]).has("c")).toBe(false);
  });

  it("keeps at most MAX_DEVICES_PER_PERSON, the first ones (rows come newest first)", () => {
    const rows = Array.from({ length: MAX_DEVICES_PER_PERSON + 5 }, (_, i) => sub("a", i));
    const kept = targetsByPerson(rows).get("a") ?? [];
    expect(kept).toHaveLength(MAX_DEVICES_PER_PERSON);
    expect(kept[0].id).toBe("a-0");
    expect(kept.at(-1)?.id).toBe(`a-${MAX_DEVICES_PER_PERSON - 1}`);
  });
});

describe("isPushEndpoint — only the browsers' push services, over https", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/dQw4w9WgXcQ:APA91bH",
    "https://fcm.googleapis.com/wp/dQw4w9WgXcQ",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk",
    "https://web.push.apple.com/QGuQyavXutnMH",
    "https://api.push.apple.com/3/device/abc",
    "https://wns2-db5p.notify.windows.com/w/?token=BQYAAAB",
    "https://FCM.GoogleApis.com/fcm/send/x",
  ])("takes %s", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    // not https
    "http://fcm.googleapis.com/fcm/send/x",
    // another host, a private address, a look-alike
    "https://10.255.255.1/x",
    "https://example.com/push",
    "https://fcm.googleapis.com.example.com/x",
    "https://evilpush.apple.com/x",
    "https://notify.windows.com.example.net/x",
    "https://push.apple.com/x",
    // a port or a user part
    "https://fcm.googleapis.com:8443/fcm/send/x",
    "https://user@fcm.googleapis.com/fcm/send/x",
    "https://example.com@fcm.googleapis.com/x",
    // not a URL at all
    "fcm.googleapis.com/fcm/send/x",
    "",
  ])("refuses %s", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(false);
  });
});
