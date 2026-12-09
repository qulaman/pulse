import { afterEach, describe, expect, it } from "vitest";

import { movesOnTheWay, type CallOnTheWay, type KeptCall } from "./in-flight";
import { bindMovesOnTheWay, holdStatus, moveHolds, withOverlays } from "./task-cache";

const transition = (taskId: string, to: string, failed?: "server", from?: string): KeptCall => ({
  path: `/api/tasks/${taskId}/transition`,
  payload: { to_status: to, client_request_id: `k-${taskId}` },
  ...(failed ? { failed } : {}),
  ...(from ? { from } : {}),
});
const call = (
  taskId: string,
  toStatus: string,
  state: CallOnTheWay["state"] = "sending",
  alsoMove?: { taskId: string; status: string },
  start?: CallOnTheWay["start"],
): CallOnTheWay =>
  ({
    variables: { taskId, toStatus, requestId: `r-${taskId}`, ...(alsoMove ? { alsoMove } : {}) },
    state,
    ...(start ? { start } : {}),
  }) as CallOnTheWay;
const row = (id: string, status: string) => ({ id, status, title: id });

describe("ход в пути держит задачу там, куда её поставил (D-266)", () => {
  afterEach(() => bindMovesOnTheWay(() => []));

  it("ход из очереди: без связи — «ждёт связи», после молчащего сервера — «сервер не отвечает»", () => {
    const moves = movesOnTheWay([], [transition("a", "accepted", undefined, "sent"), transition("b", "pending_review", "server")]);
    expect(moves.get("a")).toEqual({ taskId: "a", to: "accepted", state: "offline", from: ["sent"] });
    // a call kept by an earlier build: not known where it started
    expect(moves.get("b")).toEqual({ taskId: "b", to: "pending_review", state: "silent", from: null });
  });

  it("идущий вызов этой сессии важнее записи очереди; из очереди берутся только переходы задач", () => {
    const moves = movesOnTheWay([call("a", "accepted", "silent", undefined, { from: "sent" })], [transition("a", "accepted", undefined, "sent"), { path: "/api/tasks/c/nudge", payload: {} }]);
    expect(moves.get("a")).toEqual({ taskId: "a", to: "accepted", state: "silent", from: ["sent"] });
    expect(moves.has("c")).toBe(false);
  });

  it("поздний ход задачи важнее раннего, а база может показать начало любого из них; задача руководителя, поднятая тем же вызовом, держится тоже", () => {
    const moves = movesOnTheWay(
      [
        call("a", "accepted", "sending", undefined, { from: "sent" }),
        call("a", "pending_review", "sending", undefined, { from: "accepted" }),
        call("sub", "done", "offline", { taskId: "own", status: "pending_review" }, { from: "pending_review", alsoFrom: "accepted" }),
      ],
      [],
    );
    expect(moves.get("a")).toEqual({ taskId: "a", to: "pending_review", state: "sending", from: ["sent", "accepted"] });
    expect(moves.get("own")).toEqual({ taskId: "own", to: "pending_review", state: "offline", from: ["accepted"] });
  });

  it("свежее чтение списка не возвращает задачу в «Новые», пока ход в пути", () => {
    bindMovesOnTheWay(() => movesOnTheWay([call("a", "accepted", "silent", undefined, { from: "sent" })], []).values());
    const fresh = [row("a", "sent"), row("b", "sent")];
    expect(withOverlays(fresh)).toEqual([row("a", "accepted"), row("b", "sent")]);
    // the task's own read too
    expect(withOverlays(row("a", "sent"))).toEqual(row("a", "accepted"));
  });

  it("база ушла с того места, откуда начался ход (отозвана, ушла дальше с другого устройства), — карточка показывает базу, ход ждёт ответа", () => {
    bindMovesOnTheWay(() => movesOnTheWay([], [transition("a", "accepted", "server", "sent")]).values());
    const revoked = [row("a", "revoked")];
    expect(withOverlays(revoked)).toBe(revoked);
    const movedOn = row("a", "pending_review");
    expect(withOverlays(movedOn)).toBe(movedOn);
    // the base still where the tap was: held
    expect(withOverlays([row("a", "sent")])).toEqual([row("a", "accepted")]);
  });

  it("цепочка ходов: база на промежуточном шаге — держится последний", () => {
    bindMovesOnTheWay(() =>
      movesOnTheWay([call("a", "pending_review", "silent", undefined, { from: "accepted" })], [transition("a", "accepted", undefined, "sent")]).values(),
    );
    expect(withOverlays(row("a", "sent"))).toEqual(row("a", "pending_review"));
    expect(withOverlays(row("a", "accepted"))).toEqual(row("a", "pending_review"));
    expect(withOverlays(row("a", "rework"))).toEqual(row("a", "rework"));
  });

  it("ход без известного начала (старая запись очереди) уступает только концу: отозвана, закрыта, отклонена", () => {
    expect(moveHolds(null, "sent")).toBe(true);
    expect(moveHolds(null, "rework")).toBe(true);
    for (const end of ["revoked", "done", "declined"]) expect(moveHolds(null, end)).toBe(false);
    expect(moveHolds(["sent"], "sent")).toBe(true);
    expect(moveHolds(["sent"], "accepted")).toBe(false);
    bindMovesOnTheWay(() => movesOnTheWay([], [transition("a", "accepted")]).values());
    expect(withOverlays([row("a", "sent")])).toEqual([row("a", "accepted")]);
    const revoked = [row("a", "revoked")];
    expect(withOverlays(revoked)).toBe(revoked);
  });

  it("ход снят — чтение показывает базу как есть, тот же объект", () => {
    const fresh = [row("a", "sent")];
    expect(withOverlays(fresh)).toBe(fresh);
  });

  it("задача уже там, куда шёл ход, — данные не переписываются", () => {
    const list = [row("a", "accepted")];
    expect(holdStatus(list, "a", "accepted")).toBe(list);
    expect(holdStatus(list, "zzz", "done")).toBe(list);
    expect(holdStatus(null, "a", "done")).toBeNull();
  });
});
