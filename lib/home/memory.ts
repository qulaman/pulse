/**
 * What a home screen remembers of the person's own hand (D-268): which folded rows they opened,
 * which card they unfolded. The rule alone — the store that holds it is `components/home/kit/memory`.
 *
 * A screen has a live rule for what is open by default («В работе» is open on a calm day, folded
 * when something calls). A choice made by hand stands over that rule for the rest of the day: it is
 * neither folded back by a live update nor lost on the way to an order's screen and back. A new day
 * starts from a clean sheet — the memory of another day reads as nothing chosen.
 */
export type Kept = boolean | string | null;

export type HomeMemory = { day: string; kept: Readonly<Record<string, Kept>> };

export const NO_MEMORY: HomeMemory = { day: "", kept: {} };

/** What was chosen for `key` today; undefined — never touched (the screen's own rule decides). */
export function keptOf(memory: HomeMemory, key: string, day: string): Kept | undefined {
  return memory.day === day ? memory.kept[key] : undefined;
}

/** The memory with one more choice; what was chosen on another day is dropped. */
export function keepIn(memory: HomeMemory, key: string, value: Kept, day: string): HomeMemory {
  const today = memory.day === day ? memory.kept : {};
  if (memory.day === day && today[key] === value) return memory;
  return { day, kept: { ...today, [key]: value } };
}

/** The memory without the choices whose key starts with `prefix` (a screen forgets its own alone). */
export function forgetIn(memory: HomeMemory, prefix: string): HomeMemory {
  const kept = Object.fromEntries(Object.entries(memory.kept).filter(([key]) => !key.startsWith(prefix)));
  return { day: memory.day, kept };
}
