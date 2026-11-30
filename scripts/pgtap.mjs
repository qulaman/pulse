// pgTAP on the linked dev project without Docker (docs/TESTING.md §2). Each test file goes to the
// Management API query endpoint as one request inside the file's own begin … rollback; migration
// files named on the command line are applied first inside the same transaction. Nothing persists.
//
//   node scripts/pgtap.mjs                                   every supabase/tests/*.test.sql, then a table
//   node scripts/pgtap.mjs supabase/tests/070_x.test.sql     one file, its TAP lines
//   node scripts/pgtap.mjs <a.test.sql …> [migration.sql …]  the named tests, each over those migrations
//   node scripts/pgtap.mjs --all <migration.sql …>           every test over not yet applied migrations
//
// Exit code 1 when a file has a `not ok`, runs a different number of tests than it planned, or stops
// on an error. Needs SUPABASE_ACCESS_TOKEN (shell or .env.local) and supabase/.temp/project-ref.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
if (existsSync(join(root, ".env.local"))) process.loadEnvFile(join(root, ".env.local"));
const token = process.env.SUPABASE_ACCESS_TOKEN;
const refFile = join(root, "supabase/.temp/project-ref");

async function main() {
  if (!token) return stop("SUPABASE_ACCESS_TOKEN is not set (shell or .env.local)");
  if (!existsSync(refFile)) return stop("supabase/.temp/project-ref is missing: run `supabase link` once");
  const ref = readFileSync(refFile, "utf8").trim();

  const args = process.argv.slice(2);
  const all = args.length === 0 || args[0] === "--all";
  const rest = args.filter((a) => a !== "--all");
  const testsDir = join(root, "supabase/tests");
  const tests = all
    ? readdirSync(testsDir).filter((f) => f.endsWith(".test.sql")).sort().map((f) => join(testsDir, f))
    : rest.filter((a) => a.endsWith(".test.sql"));
  const migrations = rest.filter((a) => !a.endsWith(".test.sql"));
  if (tests.length === 0) return stop("no test file named");
  const prelude = migrations.map((m) => `-- migration ${m}\n${read(m)}\n`).join("\n");

  const run = async (path) => {
    const file = basename(path);
    let sql;
    try {
      sql = build(read(path), prelude);
    } catch (e) {
      return { file, error: e.message };
    }
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    const body = await res.text();
    if (!res.ok) {
      let msg = body;
      try {
        msg = JSON.parse(body).message ?? body;
      } catch {}
      return { file, error: String(msg).replace(/^Failed to run sql query: /, "").trim() };
    }
    // an answer without the summary — not JSON, not rows, no `tap` — is a file that told nothing: an error, never «ok»
    let rows;
    try {
      rows = JSON.parse(body);
    } catch {
      return { file, error: `the answer is not JSON: ${body.slice(0, 200)}` };
    }
    const tap = Array.isArray(rows) ? rows.at(-1)?.tap : undefined;
    if (!tap || typeof tap !== "object") return { file, error: "no TAP summary in the answer — the file's result is unknown" };
    if (Number(tap.ran ?? 0) === 0) return { file, error: "no checks ran" };
    const r = {
      file,
      planned: Number(tap.planned ?? 0),
      ran: Number(tap.ran ?? 0),
      failed: Number(tap.failed ?? 0),
      lines: (tap.lines ?? []).filter((l) => l != null),
    };
    r.planMiss = r.planned !== r.ran;
    return r;
  };

  let bad = false;
  if (tests.length === 1) {
    const r = await run(tests[0]);
    if (r.error) console.log(`ERROR ${r.error}`);
    else {
      console.log(r.lines.join("\n"));
      tail(r);
      console.log(`# ${r.ran - r.failed} ok, ${r.failed} not ok`);
    }
    bad = Boolean(r.error) || r.failed > 0 || r.planMiss;
  } else {
    const rows = [];
    for (const path of tests) {
      const r = await run(path);
      const rb = Boolean(r.error) || r.failed > 0 || r.planMiss;
      bad ||= rb;
      rows.push({ r, rb });
      const state = r.error ? "ERROR" : rb ? "FAIL" : "ok";
      const counts = r.error ? "" : `${String(r.ran - r.failed).padStart(4)} ok ${String(r.failed).padStart(4)} not ok`;
      console.log(`${r.file.padEnd(40)} ${state.padEnd(6)} ${counts}${r.planMiss ? `  (planned ${r.planned}, ran ${r.ran})` : ""}`);
    }
    const broken = rows.filter(({ rb }) => rb);
    for (const { r } of broken) {
      console.log(`\n== ${r.file}`);
      if (r.error) {
        console.log(`ERROR ${r.error}`);
        continue;
      }
      // only the failures and their diagnostics
      let keep = false;
      for (const line of r.lines.join("\n").split("\n")) {
        if (/^ok \d+/.test(line)) keep = false;
        else if (/^not ok \d+/.test(line)) keep = true;
        if (keep) console.log(line);
      }
      tail(r);
    }
    const ok = rows.reduce((n, { r }) => n + (r.error ? 0 : r.ran - r.failed), 0);
    const notOk = rows.reduce((n, { r }) => n + (r.error ? 0 : r.failed), 0);
    console.log(`\n# ${rows.length} files, ${broken.length} not clean; ${ok} ok, ${notOk} not ok`);
  }
  process.exitCode = bad ? 1 : 0;
}

const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

// pgTAP assertions return their TAP text and the endpoint answers only the last statement, so the
// top-level ones are rewritten to keep their text (with the have/want lines of a failure) in a temp
// table. pgTAP 1.3 keeps only counters (plan, failed, results run), and the summary comes from them:
// an assertion called any other way (inside a DO block, `select * from …`) is counted, not printed.
const ASSERT =
  /^select (is|isnt|ok|throws_ok|throws_like|lives_ok|results_eq|results_ne|set_eq|bag_eq|cmp_ok|matches|imatches|alike|doesnt_match|has_function|hasnt_function|has_column|hasnt_column|col_not_null|col_is_null|is_empty|isnt_empty|pass|fail|diag)\(/gm;

function build(text, prelude) {
  if (!/^begin;/m.test(text)) throw new Error("the file must open with a `begin;` line");
  const end = /select \* from finish\(\);\s*rollback;\s*$/;
  if (!end.test(text)) throw new Error("the file must end with `select * from finish();` and `rollback;`");
  return text
    .replace(
      /^begin;/m,
      () => `begin;
create temp table tap_out (n serial, line text);
grant all on tap_out to public;
grant all on sequence tap_out_n_seq to public;
${prelude}
`,
    )
    .replace(ASSERT, "insert into tap_out (line) select $1(")
    .replace(
      end,
      () => `reset role;
select json_build_object(
  'planned', _get('plan'),
  'failed', num_failed(),
  'ran', (select case when is_called then last_value else 0 end from __tresults___numb_seq),
  'lines', (select json_agg(line order by n) from tap_out)
) as tap;
rollback;
`,
    );
}

function tail(r) {
  const printed = r.lines.join("\n").match(/^(?:not )?ok \d+/gm)?.length ?? 0;
  if (printed < r.ran) console.log(`# ${r.ran - printed} results counted but not printed (not a top-level select)`);
  if (r.planMiss) console.log(`# planned ${r.planned}, ran ${r.ran}`);
}

function stop(msg) {
  console.error(msg);
  process.exitCode = 2;
}

await main();
