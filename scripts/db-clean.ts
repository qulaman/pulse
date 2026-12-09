/**
 * Clears the ACTIVITY of ONE company (D-266): tasks and their messages, points and disputes, shop
 * orders, daily reports, announcements, loose notes, meetings, errands, visits, reminders, repeats,
 * the inbox, the AI log, drafts, the push queue, the wall's feed, the voice and photo
 * files of all that and the company's smoke-* logins; the streaks go back to zero. The STRUCTURE and
 * the PEOPLE stay: people with their phones (push_subscriptions — a wiped one would silence the
 * person until they turn notifications on again), departments, settings, the shop's items (a unit an open order held goes
 * back to its item's stock), boards with their points, recordings kept for the speech corpus
 * (voice_kept) and the shop's photos.
 *
 *   pnpm db:clean --company <slug or id>
 *       shows the database, the company, what would go and what stays, and the copy it found;
 *       deletes nothing
 *   pnpm db:clean --company <slug or id> --yes "<the company's name, letter for letter>"
 *       deletes — only when the name matches AND the copies folder (BACKUP_DIR, by default
 *       ../Pulse-backups) holds a finished copy of THIS database younger than 24 hours, with no
 *       mismatch against the database, every table file its manifest names in place (not empty
 *       where it counted rows) and this company among its companies; otherwise it refuses:
 *       «сначала pnpm db:backup»
 *
 * The database is shared by every client (D-134), so there is no «everything» mode: without
 * --company nothing is deleted at all. The database's ref is printed before anything else (an
 * address set in the shell wins over .env.local and is named so). Every row is chosen by the
 * company — by its own `company_id`, or through the parent that carries one (an announcement's
 * acks and a meeting's participants go by the cascade of their parent). A table that cannot be
 * chosen by the company is never touched.
 *
 * Not one transaction: every table is its own request. A failure stops at that table and says so
 * (exit code 1); the tables before it are clean, the rest is untouched, and the same command run
 * again finishes the job. The copy is the way back. A full reset of the database does not exist
 * here: `pnpm db:reset` refuses on a remote one.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { backupRoot, projectRef } from "./db-backup";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Deleted by `company_id`, children first — the foreign keys between them have no cascade
 * (point_disputes and ether_events hold point_transactions, which hold daily_reports and tasks).
 */
export const WIPE_TABLES = [
  "task_messages",
  "point_disputes",
  "ether_events",
  // a unit an open order held goes back to the stock right after (reservedUnits)
  "orders",
  "point_transactions",
  "daily_reports",
  "announcements",
  "tv_events",
  "tasks",
  "notes",
  "events",
  "errands",
  "visits",
  "reminders",
  "recurrence_rules",
  "inbox_items",
  "ai_logs",
  "ingest_batches",
  "notification_deliveries",
] as const;

/** The rows of a wiped table that stay: those where this column is set (a board's points stay with it). */
export const KEEP_ROWS: Partial<Record<(typeof WIPE_TABLES)[number], { column: string; label: string }>> = {
  notes: { column: "board_id", label: "пункты досок" },
};

/**
 * Gone with their parent by the cascade, counted for the preview: the child without a company of
 * its own is counted through the parent's `company_id`, never on its own.
 */
export const CASCADED: readonly { table: string; parent: string; label: string; ownCompany: boolean }[] = [
  { table: "announcement_acks", parent: "announcements", label: "отметки «прочитал» объявлений", ownCompany: false },
  { table: "event_participants", parent: "events", label: "участники встреч", ownCompany: false },
  { table: "task_reads", parent: "tasks", label: "прочтения задач", ownCompany: true },
  { table: "task_reactions", parent: "tasks", label: "реакции на задачи", ownCompany: true },
];

/** The files of a company live under `<company id>/<person id>/…` in these buckets. */
export const WIPE_BUCKETS = ["voice", "photos"] as const;

/** How old a copy may be for a wipe to go ahead. */
export const BACKUP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** A copy stamped this much ahead of this computer's clock is still taken (clocks drift). */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const SMOKE_LOGIN = /^smoke-.*@demo\.local$/i;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CleanArgs = { company: string | null; yes: boolean; confirm: string | null; unknown: string[] };

/**
 * `--company <x>` or `--company=<x>`; `--yes <the company's name>` or `--yes=<name>` — the name is
 * kept exactly as typed. Anything else is named back, never guessed.
 */
export function parseCleanArgs(argv: readonly string[]): CleanArgs {
  const out: CleanArgs = { company: null, yes: false, confirm: null, unknown: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--yes") {
      out.yes = true;
      const value = argv[i + 1];
      if (value !== undefined && !value.startsWith("--")) {
        out.confirm = value === "" ? null : value;
        i += 1;
      }
    } else if (arg.startsWith("--yes=")) {
      out.yes = true;
      out.confirm = arg.slice("--yes=".length) || null;
    } else if (arg === "--company") {
      const value = argv[i + 1];
      if (value && !value.startsWith("--")) {
        out.company = value.trim() || null;
        i += 1;
      }
    } else if (arg.startsWith("--company=")) out.company = arg.slice("--company=".length).trim() || null;
    else out.unknown.push(arg);
  }
  return out;
}

/** Which column names the company: an id is looked up by id, anything else by slug. */
export function companyLookup(value: string): { column: "id" | "slug"; value: string } {
  return GUID.test(value) ? { column: "id", value: value.toLowerCase() } : { column: "slug", value };
}

export type BackupCheck = { ok: true; dir: string; createdAt: string } | { ok: false; reason: string };

/** Why a copy's manifest does not let a wipe go ahead; null when it does. */
export function manifestProblem(manifest: unknown, ref: string, now: Date): string | null {
  if (!manifest || typeof manifest !== "object") return "manifest.json не читается";
  const m = manifest as { project_ref?: unknown; created_at?: unknown; complete?: unknown; mismatches?: unknown };
  if (m.project_ref !== ref) return `копия другой базы (${String(m.project_ref ?? "—")}), а не ${ref}`;
  const created = typeof m.created_at === "string" ? Date.parse(m.created_at) : NaN;
  if (Number.isNaN(created)) return "в manifest.json нет времени копии";
  const age = now.getTime() - created;
  if (age < -CLOCK_SKEW_MS) return "время копии впереди часов этого компьютера";
  if (age > BACKUP_MAX_AGE_MS) return `копия старше 24 часов (${Math.floor(age / 3_600_000)} ч)`;
  if (m.complete !== true) return "копия неполная (ошибки при снятии) или снята прежней версией db:backup";
  if (Array.isArray(m.mismatches) ? m.mismatches.length > 0 : m.mismatches !== 0) {
    return Array.isArray(m.mismatches)
      ? `копия расходится с базой в ${m.mismatches.length} табл. — пока она снималась, в базу писали`
      : "в manifest.json нет сверки с базой (mismatches)";
  }
  return null;
}

const TABLE_NAME = /^[a-z0-9_]+$/;

/**
 * Why the copy itself does not hold what its manifest says; null when it does. Every table file the
 * manifest names is there, a table with rows has a file that is not empty, and the company about to
 * be wiped is among the copy's companies (a company younger than the copy has nothing in it).
 */
export function copyProblem(dir: string, manifest: unknown, companyId: string): string | null {
  const m = manifest as { tables?: unknown; ops_tables?: unknown; auth?: unknown };
  if (!m.tables || typeof m.tables !== "object" || Object.keys(m.tables).length === 0) return "в manifest.json нет таблиц";
  const auth = (m.auth ?? {}) as { users?: unknown; identities?: unknown };
  const files: { file: string; rows: number }[] = [
    { file: "auth/users.jsonl", rows: Number(auth.users ?? 0) },
    { file: "auth/identities.jsonl", rows: Number(auth.identities ?? 0) },
  ];
  for (const [schema, entries] of [["public", m.tables], ["ops", m.ops_tables]] as const) {
    for (const [table, entry] of Object.entries((entries ?? {}) as Record<string, { rows?: unknown }>)) {
      if (!TABLE_NAME.test(table)) return `в manifest.json странное имя таблицы «${table}»`;
      files.push({ file: `${schema}/${table}.jsonl`, rows: Number(entry?.rows ?? 0) });
    }
  }
  for (const { file, rows } of files) {
    let size: number;
    try {
      size = statSync(join(dir, ...file.split("/"))).size;
    } catch {
      return `в копии нет файла ${file}`;
    }
    if (rows > 0 && size === 0) return `файл ${file} пуст, а по manifest.json в нём ${rows} строк`;
  }
  let companies: string;
  try {
    companies = readFileSync(join(dir, "public", "companies.jsonl"), "utf8");
  } catch {
    return "в копии нет файла public/companies.jsonl";
  }
  const present = companies.split("\n").some((line) => {
    try {
      return line.trim() !== "" && (JSON.parse(line) as { id?: unknown }).id === companyId;
    } catch {
      return false;
    }
  });
  return present ? null : "в копии нет этой компании — она моложе копии";
}

/** The newest finished copy of `ref` in `root`, holding `companyId`, that lets a wipe go ahead, or why there is none. */
export function freshBackup(root: string, ref: string, companyId: string, now: Date): BackupCheck {
  let folders: string[];
  try {
    folders = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .reverse();
  } catch {
    return { ok: false, reason: `папки копий ${root} нет` };
  }
  let newest: string | null = null;
  for (const folder of folders) {
    let manifest: unknown;
    try {
      manifest = JSON.parse(readFileSync(join(root, folder, "manifest.json"), "utf8"));
    } catch {
      // no manifest: a copy cut short, or not a copy at all
      continue;
    }
    const dir = join(root, folder);
    const problem = manifestProblem(manifest, ref, now) ?? copyProblem(dir, manifest, companyId);
    if (!problem) return { ok: true, dir, createdAt: (manifest as { created_at: string }).created_at };
    newest ??= `последняя копия ${folder}: ${problem}`;
  }
  return { ok: false, reason: newest ?? `в ${root} нет ни одной законченной копии (manifest.json)` };
}

/** Why the wipe must not go ahead; null when it may. Asked only once --yes is given. */
export function wipeRefusal(args: CleanArgs, companyName: string, backup: BackupCheck): string | null {
  if (args.confirm === null) {
    return `Отказ: после --yes наберите название компании дословно: --yes "${companyName}". Ничего не стёрто.`;
  }
  if (args.confirm !== companyName) {
    return `Отказ: «${args.confirm}» — не название этой компании («${companyName}»). Ничего не стёрто.`;
  }
  if (!backup.ok) return `Отказ: сначала pnpm db:backup — ${backup.reason}. Ничего не стёрто.`;
  return null;
}

type OrderRow = { item_id: string; status: string; stock_reserved: boolean | null };

/** Units an open order still holds, per item: what goes back to the stock when the orders go (as cancel_shop_order). */
export function reservedUnits(orders: readonly OrderRow[]): Map<string, number> {
  const units = new Map<string, number>();
  for (const order of orders) {
    if ((order.status === "pending" || order.status === "approved") && order.stock_reserved) {
      units.set(order.item_id, (units.get(order.item_id) ?? 0) + 1);
    }
  }
  return units;
}

/** The listed files minus those that stay. */
export function filesToWipe(listed: readonly string[], kept: ReadonlySet<string>): string[] {
  return listed.filter((path) => !kept.has(path));
}

type Service = SupabaseClient;
type Company = { id: string; name: string; slug: string | null };

async function countRows(service: Service, table: string, companyId: string, set?: { column: string; isSet: boolean }): Promise<number> {
  const rows = service.from(table).select("*", { count: "exact", head: true }).eq("company_id", companyId);
  const { count, error } = !set ? await rows : set.isSet ? await rows.not(set.column, "is", null) : await rows.is(set.column, null);
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

/** A child without `company_id`, counted through its parent's company (an inner join). */
async function countThroughParent(service: Service, table: string, parent: string, companyId: string): Promise<number> {
  const { count, error } = await service
    .from(table)
    .select(`${parent}!inner(company_id)`, { count: "exact", head: true })
    .eq(`${parent}.company_id`, companyId);
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

type Page = PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>;

/** Every value of `column` over the pages `read` gives (rows from..to, in a fixed order). */
async function columnValues(label: string, column: string, read: (from: number, to: number) => Page): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await read(from, from + 999);
    if (error) throw new Error(`${label}: ${error.message}`);
    const page = data ?? [];
    for (const row of page) out.push(String(row[column]));
    if (page.length < 1000) return out;
  }
}

/** The company's orders: what each still holds of the stock. */
async function readOrders(service: Service, companyId: string): Promise<OrderRow[]> {
  const out: OrderRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await service
      .from("orders")
      .select("item_id, status, stock_reserved")
      .eq("company_id", companyId)
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`orders: ${error.message}`);
    out.push(...((data ?? []) as OrderRow[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** Files that stay in each bucket: corpus recordings and a kept board point's voice; the shop's photos. */
async function keptFiles(service: Service, companyId: string): Promise<Record<(typeof WIPE_BUCKETS)[number], Set<string>>> {
  const corpus = await columnValues("voice_kept", "path", (from, to) =>
    service.from("voice_kept").select("path").eq("company_id", companyId).order("path").range(from, to),
  );
  const boardVoice = await columnValues("notes", "audio_path", (from, to) =>
    service
      .from("notes")
      .select("audio_path")
      .eq("company_id", companyId)
      .not("board_id", "is", null)
      .not("audio_path", "is", null)
      .order("id")
      .range(from, to),
  );
  const shop = await columnValues("shop_items", "photo_path", (from, to) =>
    service.from("shop_items").select("photo_path").eq("company_id", companyId).not("photo_path", "is", null).order("id").range(from, to),
  );
  return { voice: new Set([...corpus, ...boardVoice]), photos: new Set(shop) };
}

/** Every file under `prefix`, folders walked down; a page of the listing is at most 1000 entries. */
async function listFiles(service: Service, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await service.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`${bucket}/${prefix}: ${error.message}`);
    for (const entry of data ?? []) {
      const path = `${prefix}/${entry.name}`;
      // a folder has no id in the listing
      if (entry.id === null) out.push(...(await listFiles(service, bucket, path)));
      else out.push(path);
    }
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** The company's smoke-* logins: the address pattern AND a profile in this company. */
async function smokeLogins(service: Service, companyId: string): Promise<{ id: string; email: string }[]> {
  const { data: people, error } = await service.from("profiles").select("id").eq("company_id", companyId);
  if (error) throw new Error(`profiles: ${error.message}`);
  const ours = new Set((people ?? []).map((person: { id: string }) => person.id));
  const found: { id: string; email: string }[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error: listError } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (listError) throw new Error(`listUsers: ${listError.message}`);
    for (const user of data.users) {
      if (ours.has(user.id) && SMOKE_LOGIN.test(user.email ?? "")) found.push({ id: user.id, email: user.email ?? "" });
    }
    if (data.users.length < 200) break;
  }
  return found;
}

/** `units` back to an item's stock: a compare-and-set on the stock read, retried when it moved meanwhile. */
async function returnStock(service: Service, companyId: string, itemId: string, units: number): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await service.from("shop_items").select("stock").eq("id", itemId).eq("company_id", companyId).maybeSingle();
    if (error) throw new Error(error.message);
    const stock = (data as { stock: number | null } | null)?.stock ?? null;
    // the item is gone or never runs out: nothing to give back
    if (stock === null) return;
    const { data: moved, error: moveError } = await service
      .from("shop_items")
      .update({ stock: stock + units })
      .eq("id", itemId)
      .eq("company_id", companyId)
      .eq("stock", stock)
      .select("id");
    if (moveError) throw new Error(moveError.message);
    if ((moved ?? []).length === 1) return;
  }
  throw new Error("склад менялся во время возврата");
}

type Plan = { company: Company; files: Map<(typeof WIPE_BUCKETS)[number], string[]>; smoke: { id: string; email: string }[] };

/** The wipe itself; the exit code — 1 whenever anything was not done. */
async function wipe(service: Service, { company, files, smoke }: Plan): Promise<number> {
  const problems: string[] = [];
  // read before the orders go: which units their items get back
  const units = reservedUnits(await readOrders(service, company.id));

  for (const table of WIPE_TABLES) {
    const keep = KEEP_ROWS[table];
    const rows = service.from(table).delete({ count: "exact" }).eq("company_id", company.id);
    const { count, error } = keep ? await rows.is(keep.column, null) : await rows;
    if (error) {
      console.error(`  ${table}: ${error.message}`);
      console.error(`Стёрто не всё: остановился на ${table}. Таблицы выше уже чистые, остальное не тронуто — тот же запуск ещё раз доделает.`);
      return 1;
    }
    console.log(`  ${table.padEnd(26)} −${count ?? 0}`);
    if (table === "orders") {
      for (const [itemId, n] of units) {
        try {
          await returnStock(service, company.id, itemId, n);
          console.log(`    на склад товара ${itemId}       +${n}`);
        } catch (error) {
          problems.push(`склад товара ${itemId}: не вернул ${n} шт. (${error instanceof Error ? error.message : String(error)}) — верните вручную`);
        }
      }
    }
  }

  const { count: streaks, error: streakError } = await service
    .from("profiles")
    .update({ streak_count: 0, streak_updated_at: null }, { count: "exact" })
    .eq("company_id", company.id);
  if (streakError) problems.push(`серии: ${streakError.message}`);
  else console.log(`  ${"серии".padEnd(26)} обнулены у ${streaks ?? 0}`);

  // tv_state is state, not activity: the wall goes back to the ether, its boards stay; the version
  // moves so the wall takes the change
  const { data: tv, error: tvReadError } = await service.from("tv_state").select("version").eq("company_id", company.id).maybeSingle();
  if (tvReadError) problems.push(`tv_state: ${tvReadError.message}`);
  else if (tv) {
    const version = (tv as { version: number }).version;
    const { error: tvError } = await service
      .from("tv_state")
      .update({ mode: "ether", employee_id: null, task_id: null, expires_at: null, guest: false, guest_until: null, version: version + 1 })
      .eq("company_id", company.id);
    if (tvError) problems.push(`tv_state: ${tvError.message}`);
    else console.log(`  ${"tv_state".padEnd(26)} → эфир`);
  }

  for (const bucket of WIPE_BUCKETS) {
    const paths = files.get(bucket)!;
    let removed = 0;
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { data, error } = await service.storage.from(bucket).remove(chunk);
      if (error) problems.push(`файлы ${bucket}: ${error.message}`);
      // the answer lists what was really removed
      removed += (data ?? []).length;
    }
    console.log(`  файлы ${bucket.padEnd(20)} −${removed} из ${paths.length}`);
    if (removed < paths.length) problems.push(`файлы ${bucket}: не стёрто ${paths.length - removed}`);
  }

  let logins = 0;
  for (const user of smoke) {
    const { error } = await service.auth.admin.deleteUser(user.id);
    if (error) problems.push(`вход ${user.email}: ${error.message}`);
    else logins += 1;
  }
  console.log(`  входы smoke-*               −${logins} из ${smoke.length} (профили уходят каскадом)`);

  const { count } = await service.from("profiles").select("id", { count: "exact", head: true }).eq("company_id", company.id);
  if (problems.length > 0) {
    console.error(`Сделано не всё (${problems.length}):`);
    for (const problem of problems) console.error(`  · ${problem}`);
    console.error("Тот же запуск ещё раз доделает стирание; склад, если назван выше, — вручную.");
    return 1;
  }
  console.log(`Готово. Людей в компании осталось: ${count ?? 0}`);
  return 0;
}

/** The exit code; never `process.exit` once a request went out (Node on Windows aborts on open handles). */
async function main(argv: readonly string[]): Promise<number> {
  // an address already in the environment wins over .env.local: say so next to the ref
  const fromShell = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  try {
    process.loadEnvFile(join(ROOT, ".env.local"));
  } catch {
    // no .env.local: the variables may come from the shell
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!url) {
    console.error("NEXT_PUBLIC_SUPABASE_URL не задан (.env.local или окружение) — ничего не стёрто.");
    return 1;
  }
  const ref = projectRef(url);
  console.log(`База: ${ref}${fromShell ? "  (адрес задан в окружении оболочки, не в .env.local)" : ""}`);

  const args = parseCleanArgs(argv);
  if (args.unknown.length > 0) {
    console.error(`Не понял: ${args.unknown.join(" ")}. Можно только --company <slug или id> и --yes "<название компании>".`);
    return 1;
  }
  if (!args.company) {
    console.error(
      [
        "Отказ: не названа компания — ничего не стёрто.",
        "База общая для всех клиентов; стирать можно только дела одной компании:",
        "  pnpm db:clean --company <slug или id>                           покажет, что сотрёт",
        '  pnpm db:clean --company <slug или id> --yes "<название компании>"  сотрёт (нужна копия моложе 24 часов)',
      ].join("\n"),
    );
    return 1;
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!serviceKey) {
    console.error("SUPABASE_SERVICE_ROLE_KEY не задан (.env.local или окружение) — ничего не стёрто.");
    return 1;
  }
  const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const lookup = companyLookup(args.company);
  const { data: found, error: companyError } = await service.from("companies").select("id, name, slug").eq(lookup.column, lookup.value).maybeSingle();
  if (companyError) throw new Error(`companies: ${companyError.message}`);
  if (!found) {
    console.error(`Компании «${args.company}» нет (искал по ${lookup.column === "id" ? "id" : "slug"}). Ничего не стёрто.`);
    return 1;
  }
  const company = found as Company;

  console.log(`Компания: ${company.name}`);
  console.log(`  id ${company.id} · slug ${company.slug ?? "—"}`);
  console.log(args.yes ? "\nБудет стёрто:" : "\nБудет стёрто (без --yes ничего не стираю):");

  for (const table of WIPE_TABLES) {
    const keep = KEEP_ROWS[table];
    const count = await countRows(service, table, company.id, keep ? { column: keep.column, isSet: false } : undefined);
    console.log(`  ${table.padEnd(26)} ${count}${keep ? `  (кроме: ${keep.label})` : ""}`);
  }
  const units = reservedUnits(await readOrders(service, company.id));
  const unitCount = [...units.values()].reduce((sum, n) => sum + n, 0);
  console.log(`    на склад вернётся          ${unitCount} шт. (открытые заказы держали их)`);
  console.log("  вместе с родителем:");
  for (const child of CASCADED) {
    const count = child.ownCompany
      ? await countRows(service, child.table, company.id)
      : await countThroughParent(service, child.table, child.parent, company.id);
    console.log(`    ${child.table.padEnd(24)} ${count}  (${child.label})`);
  }
  const kept = await keptFiles(service, company.id);
  const files = new Map<(typeof WIPE_BUCKETS)[number], string[]>();
  for (const bucket of WIPE_BUCKETS) {
    const listed = await listFiles(service, bucket, company.id);
    const doomed = filesToWipe(listed, kept[bucket]);
    files.set(bucket, doomed);
    console.log(`  файлы ${bucket.padEnd(20)} ${doomed.length}  (остаются ${listed.length - doomed.length})`);
  }
  const smoke = await smokeLogins(service, company.id);
  console.log(`  входы smoke-*               ${smoke.length}`);
  console.log(`  серии                        обнулятся`);
  console.log(`  tv_state                     стена вернётся в «Эфир»`);

  console.log("\nОстанется:");
  console.log(`  люди                         ${await countRows(service, "profiles", company.id)}`);
  console.log(`  доски                        ${await countRows(service, "mind_boards", company.id)}`);
  console.log(`  пункты досок                 ${await countRows(service, "notes", company.id, { column: "board_id", isSet: true })}`);
  console.log(`  товары магазина              ${await countRows(service, "shop_items", company.id)}`);
  console.log(`  записи «в корпус»            ${await countRows(service, "voice_kept", company.id)}`);

  const root = backupRoot();
  const backup = freshBackup(root, ref, company.id, new Date());
  console.log(
    backup.ok
      ? `\nКопия: ${backup.dir} (снята ${backup.createdAt}; файлы на месте, компания в ней есть)`
      : `\nГодной копии нет: ${backup.reason}. Перед стиранием — сначала pnpm db:backup.`,
  );

  if (!args.yes) {
    console.log(`\nНичего не стёрто. Чтобы стереть — тот же запуск с --yes "${company.name}".`);
    return 0;
  }
  const refusal = wipeRefusal(args, company.name, backup);
  if (refusal) {
    console.error(`\n${refusal}`);
    return 1;
  }

  console.log("\nСтираю:");
  return wipe(service, { company, files, smoke });
}

// run as a script: `tsx scripts/db-clean.ts --company <slug>`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    },
  );
}
