import { describe, expect, it } from "vitest";

import { withRequestKey } from "@/lib/request-key";

import { newPersonSignature } from "./queries";

describe("«Добавить» a person: one key for the same card (D-255, principle 7)", () => {
  it("the same card is the same signature, whatever the order of its fields; the password is not in it", () => {
    const card = { full_name: "Айгуль Ахметова", role: "employee" as const, phone: "+77010000000", department_id: "d1" };
    const again = { department_id: "d1", phone: "+77010000000", role: "employee" as const, full_name: "Айгуль Ахметова" };
    expect(newPersonSignature(card)).toBe(newPersonSignature(again));
    expect(newPersonSignature({ ...card, email: "a@x.kz", password: "secret-1" })).toBe(newPersonSignature({ ...card, email: "a@x.kz", password: "secret-2" }));
    expect(newPersonSignature({ ...card, email: "a@x.kz", password: "secret-1" })).not.toContain("secret");
    expect(newPersonSignature(card)).not.toBe(newPersonSignature({ ...card, full_name: "Айгуль Сейтова" }));
  });

  it("a lost answer and a tap again go under the first key; once it landed, the next card is a new one", async () => {
    const signature = newPersonSignature({ full_name: "Стас", role: "employee" });
    const keys: string[] = [];
    await expect(
      withRequestKey(signature, async (key) => {
        keys.push(key);
        throw new Error("Не получилось создать");
      }),
    ).rejects.toThrow();
    await withRequestKey(signature, async (key) => {
      keys.push(key);
      return { id: "p1" };
    });
    await withRequestKey(signature, async (key) => {
      keys.push(key);
      return { id: "p2" };
    });
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });
});
