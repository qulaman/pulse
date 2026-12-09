"use client";

import { createContext, useContext, type ReactNode } from "react";

import styles from "./kit.module.css";

/**
 * How a home dashboard is dressed (D-268). `glow` — every card wears the colour of its state: a wash,
 * a tinted edge, a filled sign with its own light. `calm` — colour and light belong to the line of
 * the state on top and to the one card that leads the screen (`ToneCard lead`); every other block is
 * a flat plate that says its state with a thin mark — the chip of its sign in the state's
 * colour, the word of the stage, the figure of the deadline. The look is one attribute on the screen's root (`data-look`) and a
 * set of CSS rules under it (`kit.module.css`, «the calm look»): the markup of the two is the same,
 * and no script branches on it.
 */
export type HomeLook = "glow" | "calm";

/** The look of the homes on `/feed`. The one place to switch it for everybody. */
export const HOME_LOOK: HomeLook = "glow";

/**
 * What the root of a look carries — a home's `<main>`, the box of a sheet's content: the attribute
 * the rules hang on, and the class that lets them set the look's variables (a rule of a CSS module needs
 * a class of its own): `<main className={`… ${LOOK_CLASS}`} data-look={look}>`.
 */
export const LOOK_CLASS = styles.look;

const LookContext = createContext<HomeLook>(HOME_LOOK);

/** The look of the screen under it — for what is drawn outside the screen's root (a sheet is a portal to `<body>`). */
export function LookProvider({ look, children }: { look: HomeLook; children: ReactNode }) {
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}

/** The look of the home this is drawn for: written as `data-look` by whatever stands outside the screen's root. */
export function useLook(): HomeLook {
  return useContext(LookContext);
}
