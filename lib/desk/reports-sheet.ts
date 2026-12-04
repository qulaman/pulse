import { storedChoice } from "@/lib/store/storedChoice";

/**
 * «Отчёты» on the desk (D-201): whether the «Табель» card stands open with its people — this
 * computer's own choice, kept in localStorage; folded until somebody opens it. A browser without
 * storage still answers from the page's memory until the window goes; another tab's choice follows.
 */
const SHEET_KEY = "pulse.desk.reports.sheet";

const sheet = storedChoice<boolean>(SHEET_KEY, { parse: (value) => value === "open", format: (open) => (open ? "open" : "folded"), storageFirst: true });

export function subscribeSheet(listener: () => void): () => void {
  return sheet.subscribe(listener);
}

/** Browser only: the card is remembered open. */
export function readSheetOpen(): boolean {
  return sheet.read();
}

/** The server draws the card folded; the browser's choice comes with hydration. */
export const sheetOpenOnServer = () => false;

export function writeSheetOpen(open: boolean): void {
  sheet.write(open);
}
