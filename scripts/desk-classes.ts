/**
 * The desk's styles describe only what the code draws: a class that stands in a sheet of `app/desk`
 * and that no source names is a rule nobody can see — it is deleted, not kept «in case».
 *   node node_modules/tsx/dist/cli.mjs scripts/desk-classes.ts     (pnpm check:desk-classes)
 * `tests/desk-classes.test.ts` runs the same check with the unit tests.
 *
 * A class counts as used when its name stands whole in a string of `app`, `components` or `lib`
 * (tests aside) — any string but the path of an import and the value of an attribute that names no
 * class (`id`, `key`, `href`, a test id, `aria-…`, `data-…`). It also counts when the code puts such
 * names together: `tone-${kind}` on its way to a `className` — in the attribute, in a name that
 * stands in one, in `classList.add(…)` — keeps every class that begins with `tone-`. Names glued
 * for another end (an id, a key, a route) keep nothing.
 * The check errs on the side of «used»: a word of a type or of a table counts. What it cannot
 * follow — a glued name handed to a child in a prop of another name — it reports: such a class goes
 * to `KEPT` with the place that puts it on.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";

/** Classes used in a way the check cannot read: the class → where it is put on. */
export const KEPT: Record<string, string> = {};

export type Unused = { file: string; line: number; name: string };

/** `:not(…)` asks for the class to be absent: a selector with it matches without the class. */
function withoutNot(prelude: string): string {
  let out = "";
  for (let at = 0; at < prelude.length; at += 1) {
    if (!prelude.startsWith(":not(", at)) {
      out += prelude[at];
      continue;
    }
    let depth = 0;
    let end = at + 4;
    for (; end < prelude.length; end += 1) {
      if (prelude[end] === "(") depth += 1;
      else if (prelude[end] === ")" && --depth === 0) break;
    }
    // the cut keeps its line breaks, so the lines of what follows stay true
    out += prelude.slice(at, end + 1).replace(/[^\n]/g, " ");
    at = end;
  }
  return out;
}

/** The class names a sheet's selectors need, each with the line of its first mention. */
export function classesOf(source: string): Map<string, number> {
  const found = new Map<string, number>();
  // comments and strings out, their line breaks kept
  const text = source.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (cut) => cut.replace(/[^\n]/g, " "));
  let from = 0;
  let line = 1;
  for (let at = 0; at < text.length; at += 1) {
    const ch = text[at];
    if (ch === ";" || ch === "}") from = at + 1;
    else if (ch === "{") {
      // what stands before a brace is a selector or an at-rule; a declaration ends with a semicolon
      const prelude = withoutNot(text.slice(from, at));
      if (!prelude.trimStart().startsWith("@")) {
        const start = line - (prelude.match(/\n/g)?.length ?? 0);
        for (const match of prelude.matchAll(/\.(-?[A-Za-z_](?:\\.|[\w-])*)/g)) {
          const name = match[1].replace(/\\(.)/g, "$1");
          const row = start + (prelude.slice(0, match.index).match(/\n/g)?.length ?? 0);
          if (!found.has(name)) found.set(name, row);
        }
      }
      from = at + 1;
    }
    if (ch === "\n") line += 1;
  }
  return found;
}

/** `whole` — names written out; `starts`, `ends`, `mids` — the pieces class names are glued from. */
export type Names = { whole: Set<string>; starts: Set<string>; ends: Set<string>; mids: Set<string> };

const WORD = /-?[A-Za-z_][\w-]*/g;

/** A name the code gives to a class it puts together: `className`, `rowClass`, `cls`. */
const CLASSY = /class|cls/i;
/** An attribute whose value names no class. */
const NOT_A_CLASS = /^(?:id|key|href|src|alt|title|placeholder|htmlFor|layoutId|testId|role|type|name|rel|target|d|viewBox|aria-.+|data-.+)$/;

/** Every outcome of an expression that only chooses among written strings; null when it computes one. */
function choices(node: ts.Expression): string[] | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isParenthesizedExpression(node)) return choices(node.expression);
  if (ts.isConditionalExpression(node)) {
    const yes = choices(node.whenTrue);
    const no = choices(node.whenFalse);
    return yes && no ? [...yes, ...no] : null;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    const right = choices(node.right);
    return right ? [...right, ""] : null;
  }
  if (ts.isIdentifier(node) && node.text === "undefined") return [""];
  return null;
}

const calleeName = (call: ts.CallExpression) => (ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : call.expression.getText());
/** `el.classList.add(…)`, `.toggle(…)`, `.remove(…)`. */
const isClassList = (call: ts.CallExpression) => ts.isPropertyAccessExpression(call.expression) && /\.classList$/.test(call.expression.expression.getText());
/** `el.className = …`. */
const isClassNameSet = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && node.left.name.text === "className";

/**
 * Names whose value ends up among an element's classes: those that stand where a class is produced
 * in a `className` (not in a condition or a comparison, not as a key), and, step by step, the names
 * their own values are made of.
 */
function heldByClass(files: ts.SourceFile[]): Set<string> {
  const held = new Set<string>();
  /** The names an expression takes its value from. */
  const producers = (node: ts.Node | undefined): void => {
    if (!node) return;
    if (ts.isIdentifier(node)) held.add(node.text);
    else if (ts.isConditionalExpression(node)) {
      producers(node.whenTrue);
      producers(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) producers(node.right);
      else if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.PlusToken) {
        producers(node.left);
        producers(node.right);
      }
    } else if (ts.isPrefixUnaryExpression(node) || ts.isTypeOfExpression(node)) return;
    else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) producers(node.expression);
    else if (ts.isCallExpression(node)) producers(node.expression);
    else if (ts.isTemplateExpression(node)) node.templateSpans.forEach((span) => producers(span.expression));
    else if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node) || ts.isSpreadElement(node)) producers(node.expression);
    else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(producers);
    else if (ts.isObjectLiteralExpression(node)) return;
    else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) returns(node);
  };
  /** What a function hands back. */
  const returns = (fn: ts.FunctionLikeDeclaration): void => {
    if (!fn.body) return;
    if (!ts.isBlock(fn.body)) return producers(fn.body);
    const visit = (node: ts.Node) => {
      if (ts.isReturnStatement(node)) producers(node.expression);
      else if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit);
    };
    visit(fn.body);
  };
  const seed = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && CLASSY.test(node.name.getText())) producers(node.initializer);
    else if (ts.isCallExpression(node) && isClassList(node)) node.arguments.forEach(producers);
    else if (isClassNameSet(node)) producers(node.right);
    ts.forEachChild(node, seed);
  };
  for (const sf of files) seed(sf);
  // what a held name holds is held too: `const cls = toneOf(kind)` → `toneOf`
  for (let round = 0, before = -1; round < 4 && before !== held.size; round += 1) {
    before = held.size;
    const follow = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && held.has(node.name.text)) producers(node.initializer);
      else if (ts.isFunctionDeclaration(node) && node.name && held.has(node.name.text)) returns(node);
      ts.forEachChild(node, follow);
    };
    for (const sf of files) follow(sf);
  }
  return held;
}

/** Where a string stands: on its way to an element's classes, in a place that names no class, or elsewhere. */
function placeOf(node: ts.Node, held: Set<string>): "class" | "not-a-class" | "other" {
  for (let from: ts.Node = node, at: ts.Node | undefined = node.parent; at; from = at, at = at.parent) {
    if (ts.isJsxAttribute(at)) return CLASSY.test(at.name.getText()) ? "class" : NOT_A_CLASS.test(at.name.getText()) ? "not-a-class" : "other";
    if (ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) return "not-a-class";
    if (isClassNameSet(at) && at.right === from) return "class";
    if (ts.isCallExpression(at) && at.expression !== from) {
      if (isClassList(at)) return "class";
      if (at.expression.kind === ts.SyntaxKind.ImportKeyword || at.expression.getText() === "require") return "not-a-class";
      // an argument: of a call that hands classes on (`place(...)` in a className), or of anything else — a lookup by id, a route
      const callee = calleeName(at);
      if (!CLASSY.test(callee) && !held.has(callee)) return "other";
    }
    if ((ts.isVariableDeclaration(at) || ts.isFunctionDeclaration(at)) && at.name) {
      const name = at.name.getText();
      if (CLASSY.test(name) || held.has(name)) return "class";
    } else if (ts.isPropertyAssignment(at) && at.initializer === from) {
      // the value of a key: a class when the key says so (`className: …`), otherwise whatever reads the key decides, and that is not followed
      return CLASSY.test(at.name.getText()) ? "class" : "other";
    } else if ((ts.isParameter(at) || ts.isMethodDeclaration(at)) && CLASSY.test(at.name.getText())) return "class";
  }
  return "other";
}

/**
 * The names the sources can put on an element: the words of their strings, and the pieces they glue
 * class names from. Each source is `[file, text]`.
 */
export function namesOf(sources: [file: string, source: string][]): Names {
  const into: Names = { whole: new Set(), starts: new Set(), ends: new Set(), mids: new Set() };
  const files = sources.map(([file, source]) => ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  const held = heldByClass(files);
  const whole = (value: string) => {
    for (const piece of value.split(/\s+/)) if (piece) into.whole.add(piece);
    for (const word of value.match(WORD) ?? []) into.whole.add(word);
  };
  // a piece of a class name: its letters only, three of them — or two with the joint (`t-`) where a name begins or ends
  const piece = (text: string, inside = false) => /^[\w-]+$/.test(text) && /[A-Za-z]/.test(text) && (text.length >= 3 || (!inside && text.length === 2 && /[-_]/.test(text)));
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const place = placeOf(node, held);
      if (place !== "not-a-class") whole(node.text);
      // "tone-" + kind
      const parent = node.parent;
      if (place === "class" && ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const text = parent.left === node ? (node.text.split(/\s+/).pop() ?? "") : (node.text.split(/\s+/)[0] ?? "");
        if (piece(text)) (parent.left === node ? into.starts : into.ends).add(text);
      }
    } else if (ts.isTemplateExpression(node)) {
      const place = placeOf(node, held);
      // an insert that is empty or brings its own space glues nothing: `row${on ? " row-on" : ""}`
      const glue = node.templateSpans.map((span) => {
        const values = choices(span.expression);
        return { before: !values || values.some((value) => value !== "" && !/^\s/.test(value)), after: !values || values.some((value) => value !== "" && !/\s$/.test(value)) };
      });
      const pieces = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
      pieces.forEach((value, index) => {
        if (place !== "not-a-class") whole(value);
        if (place !== "class" || !value) return;
        const after = index > 0 && glue[index - 1].after && !/^\s/.test(value); // an insert stands right before it
        const before = index < pieces.length - 1 && glue[index].before && !/\s$/.test(value); // and right after it
        const words = value.split(/\s+/).filter(Boolean);
        if (words.length === 1 && after && before) {
          if (piece(words[0], true)) into.mids.add(words[0]);
          return;
        }
        if (after && piece(words[0])) into.ends.add(words[0]);
        if (before && piece(words[words.length - 1])) into.starts.add(words[words.length - 1]);
      });
    } else if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) && ts.isIdentifier(node.name) && placeOf(node.parent, held) === "class") {
      // cn({ active: on })
      into.whole.add(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  for (const sf of files) visit(sf);
  return into;
}

export function isUsed(name: string, names: Names): boolean {
  if (names.whole.has(name)) return true;
  for (const piece of names.starts) if (name.startsWith(piece)) return true;
  for (const piece of names.ends) if (name.endsWith(piece)) return true;
  for (const piece of names.mids) if (name.includes(piece)) return true;
  return false;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Every class of the desk's sheets that no source names, from the repository's root. */
export function checkDeskClasses(root: string = process.cwd()): Unused[] {
  const sources: [string, string][] = [];
  for (const dir of ["app", "components", "lib"]) {
    for (const full of walk(join(root, dir))) {
      if (/\.(tsx?|mjs)$/.test(full) && !/\.(test|d)\.tsx?$/.test(full)) sources.push([full, readFileSync(full, "utf8")]);
    }
  }
  const names = namesOf(sources);
  const found: Unused[] = [];
  for (const full of walk(join(root, "app", "desk"))) {
    if (!full.endsWith(".css")) continue;
    const file = relative(root, full).replace(/\\/g, "/");
    for (const [name, line] of classesOf(readFileSync(full, "utf8"))) {
      if (!isUsed(name, names) && !(name in KEPT)) found.push({ file, line, name });
    }
  }
  return found.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/desk-classes.ts")) {
  const found = checkDeskClasses();
  for (const item of found) console.log(`${item.file}:${item.line}  .${item.name}`);
  console.log(
    found.length === 0
      ? "Классы компьютера: каждый описанный класс назван в коде."
      : `Описаны в стилях, но не названы в коде: ${found.length}. Сначала найди, кто ставит класс: если код собирает его имя по частям — впиши класс в KEPT (scripts/desk-classes.ts) с этим местом. Если его не ставит никто — удали правило.`,
  );
  process.exit(found.length === 0 ? 0 : 1);
}
