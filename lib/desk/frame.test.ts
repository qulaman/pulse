import { describe, expect, it } from "vitest";

import { clampDock, clampPanel, DOCK_DEFAULT, DOCK_MAX, DOCK_MIN, DOCK_ROOM, dockAutoMaxCss, dockDefault, dockHeightCss, navFoldedFromCookie, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN } from "./frame";

describe("the desk's frame (D-154 wave 3)", () => {
  it("keeps the panel between its bounds", () => {
    expect(clampPanel(200)).toBe(PANEL_MIN);
    expect(clampPanel(5000)).toBe(PANEL_MAX);
    expect(clampPanel(512.4)).toBe(512);
    expect(clampPanel(Number.NaN)).toBe(PANEL_DEFAULT);
  });

  it("keeps the panel under the list between its bounds, and a row of the list above it (D-233)", () => {
    expect(clampDock(100)).toBe(DOCK_MIN);
    expect(clampDock(5000)).toBe(DOCK_MAX);
    expect(clampDock(512.4)).toBe(512);
    expect(clampDock(Number.NaN)).toBe(DOCK_DEFAULT);
    // a 900 px window: the panel leaves the top bar and a row of cards
    expect(clampDock(800, 900)).toBe(900 - DOCK_ROOM);
    // a window too small for both gives the panel its minimum
    expect(clampDock(800, 400)).toBe(DOCK_MIN);
    // until its edge is dragged it opens a little under half the window
    expect(dockDefault(900)).toBe(414);
    expect(dockDefault(500)).toBe(DOCK_MIN);
    // the same bound as a style, for a panel as tall as its task (D-240)
    expect(dockAutoMaxCss()).toBe(`min(max(${DOCK_MIN}px, min(${DOCK_MAX}px, calc(100dvh - ${DOCK_ROOM}px))), max(${DOCK_MIN}px, 46dvh))`);
    expect(dockHeightCss(500)).toBe(`min(500px, max(${DOCK_MIN}px, calc(100dvh - ${DOCK_ROOM}px)))`);
  });

  it("reads the fold from the cookie", () => {
    expect(navFoldedFromCookie("icons")).toBe(true);
    expect(navFoldedFromCookie("wide")).toBe(false);
    expect(navFoldedFromCookie(undefined)).toBe(false);
  });
});
