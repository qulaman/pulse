/**
 * What the dialog does: `remove` — the one «Удалить…» of a person at work; `erase` — «Удалить
 * насовсем…» of a person who has left; `pass` — only hand over what a person who left still holds.
 */
export type RemoveMode = "remove" | "erase" | "pass";

/** The title of «Удалить…»: the dialog and the look it has while its chunk comes say the same (D-255). */
export function removeTitle(mode: RemoveMode, kiosk: boolean): string {
  return mode === "pass" ? "Передать задачи" : kiosk && mode === "remove" ? "Выключить экран" : mode === "erase" ? "Удалить насовсем" : "Удалить сотрудника";
}
