/**
 * The guard in place of `supabase db reset --linked` (D-266). A reset drops the whole database and
 * pours the seed in; the linked project is the one database of every client (D-134), so on it a
 * reset is the loss of every company. This command never resets a remote database:
 *
 *   pnpm db:reset      a project is linked (supabase/.temp/project-ref) — refuses, says why, exit 1
 *                      nothing is linked — resets the LOCAL database only (`supabase db reset --local`)
 *
 * One company's activity is cleared by `pnpm db:clean --company <slug>` (scripts/db-clean.ts);
 * a copy of the data is `pnpm db:backup` (scripts/db-backup.ts).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The linked remote project, as `supabase link` left it; "" when nothing is linked. */
export function linkedRef(root: string = ROOT): string {
  try {
    return readFileSync(join(root, "supabase", ".temp", "project-ref"), "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * Why the reset must not run, in words for the person at the console; null — it may (local only).
 * Any flag that points the CLI at a remote database is refused too, linked or not.
 */
export function resetRefusal(args: readonly string[], linked: string): string | null {
  const remote = args.find((arg) => arg === "--linked" || arg.startsWith("--db-url") || arg.startsWith("--project-ref"));
  if (remote) {
    return `Отказ: сброс удалённой базы (${remote}) запрещён. В ней живые компании — сброс стёр бы их все.`;
  }
  if (linked) {
    return [
      `Отказ: проект подключён к удалённой базе ${linked}.`,
      "Это общая база всех компаний (D-134): сброс стёр бы данные каждой из них.",
      "Стереть дела одной тестовой компании: pnpm db:clean --company <slug> (сначала без --yes — покажет, что сотрёт).",
      "Снять копию данных: pnpm db:backup.",
      "Сбросить локальную базу в Docker: supabase unlink, затем pnpm db:reset.",
    ].join("\n");
  }
  return null;
}

function main(): void {
  const args = process.argv.slice(2);
  const refusal = resetRefusal(args, linkedRef());
  if (refusal) {
    console.error(refusal);
    process.exit(1);
  }
  console.log("Проект не подключён к удалённой базе: сбрасываю только локальную (supabase db reset --local).");
  const run = spawnSync("supabase", ["db", "reset", "--local"], { stdio: "inherit", shell: process.platform === "win32" });
  process.exit(run.status ?? 1);
}

// run as a script: `tsx scripts/db-reset.ts`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
