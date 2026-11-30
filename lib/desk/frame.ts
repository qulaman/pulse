/**
 * What the desk remembers of its frame in this browser (D-154 wave 3): the side navigation folded
 * to icons, and the width of the right-hand panel. localStorage keeps both — every access in
 * try/catch: a private window or blocked site data simply forgets. The fold is mirrored into a
 * cookie, so the layout draws the navigation as it was left and a wide frame never flashes into
 * a narrow one on load.
 */

export const NAV_WIDE = 232;
export const NAV_ICONS = 64;

export const PANEL_MIN = 360;
export const PANEL_MAX = 720;
export const PANEL_DEFAULT = 440;
/** What a panel always leaves to the list beside it. */
export const LIST_MIN = 480;

/**
 * The panel that stands under the list instead of beside it («Задачи», D-233): its height, kept
 * apart from the right-hand panel's width. `DOCK_ROOM` — what the window keeps above it: the top
 * bar and a row of the list.
 */
export const DOCK_MIN = 280;
export const DOCK_MAX = 1200;
export const DOCK_DEFAULT = 460;
export const DOCK_ROOM = 260;
/**
 * The least the panel is while it is as tall as its task (D-240): an ordinary task with its steps
 * and its buttons fits, so the panel does not grow a moment after it opens, when the thread's
 * lines land in the task's head.
 */
export const DOCK_AUTO_MIN = 420;

/** The cookie the layout reads: «icons» — folded. */
export const NAV_COOKIE = "desk_nav";
const NAV_KEY = "pulse.desk.nav";
const PANEL_KEY = "pulse.desk.panel";
const DOCK_KEY = "pulse.desk.dock";
const LANES_KEY = "pulse.desk.lanes";
const YEAR_S = 365 * 24 * 60 * 60;

/** Who draws from the remembered frame: the shell reads it through `useSyncExternalStore`. */
const listeners = new Set<() => void>();

export function subscribeFrame(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function changed(): void {
  for (const listener of listeners) listener();
}

/** The page's own memory: without storage the frame still answers until the window goes. */
let navMemory: boolean | null = null;
let panelMemory: number | null = null;
let dockMemory: number | null = null;

/** The panel stays between a readable column and half a laptop screen. */
export function clampPanel(width: number): number {
  if (!Number.isFinite(width)) return PANEL_DEFAULT;
  return Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(width)));
}

/**
 * The panel under the list keeps a readable height; `room` — the window's height, when it is
 * known: the list above keeps `DOCK_ROOM`, and a small window gives the panel its minimum.
 */
export function clampDock(height: number, room = Infinity): number {
  if (!Number.isFinite(height)) return DOCK_DEFAULT;
  const most = Math.max(DOCK_MIN, Math.min(DOCK_MAX, room - DOCK_ROOM));
  return Math.min(most, Math.max(DOCK_MIN, Math.round(height)));
}

/** How tall the panel under the list opens until its edge is dragged: a little under half of a window of `room` px. */
export function dockDefault(room: number): number {
  return clampDock(room * 0.46, room);
}

/**
 * The most the panel takes while nobody has dragged its edge (D-240) — `dockDefault` as a style, so
 * a window made smaller holds it down at once. Under that it is as tall as the task it shows.
 */
export function dockAutoMaxCss(): string {
  return `min(max(${DOCK_MIN}px, min(${DOCK_MAX}px, calc(100dvh - ${DOCK_ROOM}px))), max(${DOCK_MIN}px, 46dvh))`;
}

/** The same bound for the style: the window may shrink after the height was kept. */
export function dockHeightCss(height: number): string {
  return `min(${clampDock(height)}px, max(${DOCK_MIN}px, calc(100dvh - ${DOCK_ROOM}px)))`;
}

/** The layout's reading of the cookie. */
export function navFoldedFromCookie(value: string | null | undefined): boolean {
  return value === "icons";
}

/** Browser only: the fold this browser remembers; null — nothing remembered (or no storage). */
export function readNavFolded(): boolean | null {
  try {
    const value = window.localStorage.getItem(NAV_KEY);
    return value === null ? navMemory : value === "icons";
  } catch {
    return navMemory;
  }
}

/** Browser only: remembers the fold, and tells the server through the cookie. */
export function writeNavFolded(folded: boolean): void {
  navMemory = folded;
  try {
    window.localStorage.setItem(NAV_KEY, folded ? "icons" : "wide");
  } catch {
    // no storage: the cookie still carries it
  }
  writeNavCookie(folded);
  changed();
}

/** Browser only: the cookie the layout reads, so the next load is drawn the same. */
export function writeNavCookie(folded: boolean): void {
  document.cookie = `${NAV_COOKIE}=${folded ? "icons" : "wide"}; Max-Age=${YEAR_S}; Path=/; SameSite=Lax`;
}

/** Browser only: the panel's remembered width, clamped; null — none. */
export function readPanelWidth(): number | null {
  try {
    const value = window.localStorage.getItem(PANEL_KEY);
    return value === null ? panelMemory : clampPanel(Number(value));
  } catch {
    return panelMemory;
  }
}

export function writePanelWidth(width: number): void {
  panelMemory = clampPanel(width);
  try {
    window.localStorage.setItem(PANEL_KEY, String(clampPanel(width)));
  } catch {
    // forgotten with the window: the panel opens at its default next time
  }
  changed();
}

/** Browser only: the remembered height of the panel under the list, clamped; null — none. */
export function readDockHeight(): number | null {
  try {
    const value = window.localStorage.getItem(DOCK_KEY);
    return value === null ? dockMemory : clampDock(Number(value));
  } catch {
    return dockMemory;
  }
}

export function writeDockHeight(height: number): void {
  dockMemory = clampDock(height);
  try {
    window.localStorage.setItem(DOCK_KEY, String(dockMemory));
  } catch {
    // forgotten with the window
  }
  changed();
}

/** Browser only: the kept height is let go — the panel is as tall as its task again (a double click on its edge). */
export function clearDockHeight(): void {
  dockMemory = null;
  try {
    window.localStorage.removeItem(DOCK_KEY);
  } catch {
    // nothing was kept
  }
  changed();
}

let lanesMemory: boolean | null = null;

/**
 * Browser only: «Задачи» showed «Мои · Отделы · Все» the last time — the company has departments
 * (D-233). The screen's skeleton keeps that line's room, so nothing moves down when the screen lands.
 */
export function readLanes(): boolean {
  try {
    const value = window.localStorage.getItem(LANES_KEY);
    return value === null ? (lanesMemory ?? false) : value === "1";
  } catch {
    return lanesMemory ?? false;
  }
}

export function writeLanes(has: boolean): void {
  if (readLanes() === has) return;
  lanesMemory = has;
  try {
    window.localStorage.setItem(LANES_KEY, has ? "1" : "0");
  } catch {
    // forgotten with the window: the skeleton draws no line for the switch
  }
  changed();
}
