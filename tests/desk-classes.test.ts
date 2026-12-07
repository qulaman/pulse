import { describe, expect, it } from "vitest";

import { checkDeskClasses, classesOf, isUsed, namesOf } from "../scripts/desk-classes";

describe("the desk's styles describe only what the code draws", () => {
  it("has no class in a sheet of app/desk that no source names — run `pnpm check:desk-classes`", () => {
    // a rule for a class nobody puts on an element is dead weight: delete it with the element it dressed
    expect(checkDeskClasses().map((item) => `${item.file}:${item.line} .${item.name}`)).toEqual([]);
  }, 60_000);

  it("reads the classes a selector needs: not those of comments, values, at-rules or :not()", () => {
    const css = [
      "/* .ghost stays a comment */",
      'html[data-surface="desk"][data-graphite] {',
      "  .row,",
      "  .row-head > .nums:not(.text-muted\/60, .is-off) {",
      "    margin: 0.5px;",
      '    content: ".quoted";',
      "    &.is-on:hover {",
      "      color: red;",
      "    }",
      "  }",
      "  @media (min-width: 1280.5px) {",
      "    :is(.wide, .wider) .cell {",
      "      width: calc(100% - 1.5px);",
      "    }",
      "  }",
      "}",
      "@keyframes k {",
      "  50.5% {",
      "    opacity: 0.5;",
      "  }",
      "}",
    ].join("\n");
    expect([...classesOf(css)]).toEqual([
      ["row", 3],
      ["row-head", 4],
      ["nums", 4],
      ["is-on", 7],
      ["wide", 12],
      ["wider", 12],
      ["cell", 12],
    ]);
  });

  const names = (...lines: string[]) => namesOf([["x.tsx", lines.join("\n")]]);

  it("counts a class named whole in a string, and a class the code glues on the way to a className", () => {
    const found = names(
      'const tones = { late: "row-late" };',
      "const place = (kind: string) => `cell-${kind}`;",
      "function toneOf(kind: string) {",
      "  return `via-${kind}`;",
      "}",
      "export const X = ({ tone, on, a, b }: { tone: string; on: boolean; a: string; b: string }) => {",
      "  const look = toneOf(tone);",
      '  return <p className={`row tone-${tone}${on ? " row-on" : ""} ${place("a")} t-${tone} ${a}-mid-${b} ${look}`} />;',
      "};",
      'document.querySelector(".picked");',
    );
    for (const name of ["row", "row-late", "row-on", "tone-red", "cell-wide", "via-red", "t-red", "x-mid-y", "picked"]) expect(isUsed(name, found), name).toBe(true);
    // `row${…}` glues nothing: its insert is empty or brings its own space
    for (const name of ["row-gone", "tones", "ghost"]) expect(isUsed(name, found), name).toBe(false);
  });

  it("follows a class set by hand or named by a key of an object; a glued name in a prop of another name it does not", () => {
    const found = names(
      "export function Y({ kind, on, node }: { kind: string; on: boolean; node: HTMLElement }) {",
      "  node.classList.add(`fx-${kind}`);",
      "  node.className = `mood-${kind}`;",
      "  return <Chip tone={`chip-${kind}`} className={cn({ active: on })} />;",
      "}",
    );
    for (const name of ["fx-burst", "mood-red", "active"]) expect(isUsed(name, found), name).toBe(true);
    // such a class is reported, and goes to KEPT with this place
    expect(isUsed("chip-red", found)).toBe(false);
  });

  it("does not take an id, a key, a test id, a link or an import for a class", () => {
    const found = names(
      'import { routes } from "@/lib/desk/routes-table";',
      "export const anchor = (id: string) => `set-${id}`;",
      "export const X = ({ id, k }: { id: string; k: string }) => (",
      '  <a id={`nb-row-${id}`} key={`day-${id}`} data-testid={`moment-${id}`} href={`/desk/${id}`} title="only-title" className={k === id ? "a" : "b"}>',
      "    {document.getElementById(`cal-${id}`)?.id}",
      "  </a>",
      ");",
      "const id = `leak-${routes}`;",
    );
    for (const name of ["set-card", "nb-row-head", "day-card", "moment-bar", "cal-grid", "leak-x", "routes-table", "only-title"]) expect(isUsed(name, found), name).toBe(false);
  });
});
