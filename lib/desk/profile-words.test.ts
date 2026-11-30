import { describe, expect, it } from "vitest";

import { profileWords } from "./profile-words";

describe("«Профиль» on the desk says what the role's desk really does (E-7)", () => {
  it("a head hears his meetings and gets his tasks in working hours — no requests, no «Охрана»", () => {
    const words = profileWords("manager");
    expect(words.sound).toBe("Звонок за 15 минут до встречи");
    expect(words.push).toBe("Задачи и ответы по ним — в рабочие часы компании");
    expect(`${words.sound} ${words.push} ${words.actions}`).not.toMatch(/Охран|просьб|заявк|пульт/i);
    // the switch keeps the head's own default — the shell reads the same role
    expect(words.soundRole).toBe("manager");
  });

  it("the secretary hears requests and «Охрана», the director his visitors and the secretary's words", () => {
    expect(profileWords("secretary").sound).toMatch(/«Охрана»/);
    expect(profileWords("secretary").soundRole).toBe("secretary");
    expect(profileWords("director").sound).toMatch(/посетитель/);
    expect(profileWords("director").actions).toMatch(/пульта/);
    expect(profileWords("director").soundRole).toBe("director");
  });
});
