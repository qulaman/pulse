import { describe, expect, it } from "vitest";

import { arrivedDecisions, decisionsRow, describeDecisions } from "./head";

const task = (id: string, status: string, name = "Ерлан Сапаров") => ({ id, status, title: "КП для Казцинка", assignee: { full_name: name } });

describe("a head's Лента hears the department's decisions (D-224)", () => {
  it("a task handed in or refused just now is said in the push's words", () => {
    expect(describeDecisions([], [task("a", "pending_review")]).map((p) => p.text)).toEqual(["На приёмку · Ерлан: «КП для Казцинка»"]);
    expect(describeDecisions([task("a", "pending_review")], [task("a", "declined")]).map((p) => p.text)).toEqual(["Не может · Ерлан: «КП для Казцинка»"]);
  });

  it("what already waited is not news again", () => {
    expect(describeDecisions([task("a", "pending_review")], [task("a", "pending_review")])).toEqual([]);
    expect(arrivedDecisions([task("a", "pending_review")], [task("a", "pending_review"), task("b", "declined")])).toEqual(["b"]);
  });

  it("the row to «Отдел» counts what waits", () => {
    expect(decisionsRow(1)).toBe("Отдел: 1 ждёт решения");
    expect(decisionsRow(3)).toBe("Отдел: 3 ждут решения");
  });
});
