/**
 * «0:07», «1:05», «12:41» — a duration in whole seconds as minutes and seconds: a recording's length,
 * the time a microphone has been open, what is left on a sign-in code. The caller rounds its own way
 * (down while it runs, to the nearest for a length, up for what is left); this only writes it. Pure.
 */
export function clockOfSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
