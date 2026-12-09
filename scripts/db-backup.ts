/**
 * A copy of the data to a folder outside the repository (D-266). Read only: nothing in the
 * database or Storage is written, locked or changed.
 *
 *   pnpm db:backup                    → ../Pulse-backups/<YYYY-MM-DD_HH-mm-ss Aqtobe>/
 *   BACKUP_DIR=D:/copies pnpm db:backup → D:/copies/<…>/
 *
 * What lands in the folder:
 *   public/<table>.jsonl     every table of the `public` schema, one JSON row per line, read by the
 *                            service key page by page in the order of the primary key (keyset pages
 *                            of 1000 — the API's row cap — so a live insert never shifts a page)
 *   ops/<table>.jsonl        every table of the `ops` schema (the console's operators, tickets and
 *                            journal; the API does not serve it), by read-only queries, the same
 *                            keyset pages
 *   auth/users.jsonl         the sign-in accounts: the columns a restore needs (id, email, phone,
 *   auth/identities.jsonl    password hash, confirmations, metadata, dates) and their identities,
 *                            by a read-only query (Management API); no tokens of any kind
 *   storage/buckets.json     the buckets with their settings
 *   storage/objects.json     every object: bucket, path, size, type, dates
 *   storage/<bucket>/<path>  the files themselves
 *   manifest.json            written LAST, only when the copy finished: rows per table in the copy
 *                            and in the database right after it, `complete` (every table and file
 *                            read without an error) and `mismatches`; `pnpm db:clean` trusts a copy
 *                            only by this file
 *
 * The exit code is 1 when anything failed or a table's rows in the copy differ from the database
 * right after it (a live company wrote meanwhile: run it again when the database is quiet).
 *
 * The copy is NOT one snapshot: the tables are read one after another while the clients keep
 * working, so a row written during the copy may be in it while the row it points at is not. The
 * restore below therefore checks every foreign key before it commits.
 *
 * The folder holds personal data and password hashes: it never goes into the repository (the
 * script refuses a folder inside it, whatever the letter case and through links), a chat or a
 * shared drive. Not in the copy: sessions (everyone signs in again), the migrations history (the
 * schema comes from the files).
 * Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ACCESS_TOKEN (.env.local).
 *
 * Restore — described here, never scripted: a restore is a decision of the owner, made by hand.
 * No line of the copy is ever pasted into SQL text: a quote in a task's text would break the
 * statement, and a crafted one would run as SQL. The lines go in as DATA through psql's \copy.
 *  1. Restore into an EMPTY project, never over live data: a new Supabase project (Frankfurt),
 *     `supabase link --project-ref <new>`, `supabase db push` — tables, functions, policies and
 *     buckets come from supabase/migrations.
 *  2. psql with the new project's database URL (role postgres), started IN the copy's folder, and
 *     everything below in ONE transaction:
 *       begin;
 *       -- no app triggers on restored rows (no pushes queued, no counters bumped); this also turns
 *       -- off the foreign-key checks, so step 4 makes them by hand before the commit
 *       set local session_replication_role = replica;
 *       create temp table restore_lines (line jsonb) on commit drop;
 *  3. Every file of the copy the same way — auth/users.jsonl into auth.users and auth/identities.jsonl
 *     into auth.identities first, then each public/<table>.jsonl and ops/<table>.jsonl:
 *       \copy restore_lines (line) from 'public/tasks.jsonl' with (format csv, quote e'\x01', delimiter e'\x02')
 *       insert into public.tasks overriding system value
 *         select r.* from restore_lines l, jsonb_populate_record(null::public.tasks, l.line) r;
 *       truncate restore_lines;
 *     (csv with control characters as quote and delimiter: a JSON line never holds them raw, so each
 *     line arrives whole and no backslash is read as an escape.) For auth.users and auth.identities
 *     name the columns of the file (AUTH_USER_COLUMNS, AUTH_IDENTITY_COLUMNS) in both lists instead
 *     of `*` / `r.*`, so the columns left out of the copy take their defaults.
 *  4. Before the commit, every foreign key of public and ops by hand (the replica mode skipped
 *     them); one orphan raises, and the whole transaction rolls back:
 *       do $$ declare fk record; bad bigint; begin
 *         for fk in select c.conname, c.conrelid::regclass as child, c.confrelid::regclass as parent,
 *             (select string_agg(format('c.%I', a.attname), ', ' order by k.i) from unnest(c.conkey) with ordinality k(n, i)
 *                join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n) as cc,
 *             (select string_agg(format('p.%I', a.attname), ', ' order by k.i) from unnest(c.confkey) with ordinality k(n, i)
 *                join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n) as pc
 *           from pg_constraint c where c.contype = 'f' and c.connamespace in ('public'::regnamespace, 'ops'::regnamespace)
 *         loop
 *           execute format('select count(*) from %s c where row(%s) is not null and not exists (select 1 from %s p where row(%s) = row(%s))',
 *                          fk.child, fk.cc, fk.parent, fk.pc, fk.cc) into bad;
 *           if bad > 0 then raise exception 'orphans in %: % rows', fk.conname, bad; end if;
 *         end loop; end $$;
 *       commit;
 *     An orphan means the copy caught a moment of live work (see «not one snapshot» above): take a
 *     new copy when the database is quiet rather than delete rows to make it fit.
 *  5. Identity counters: for every identity column (public.login_attempts.id, ops.audit.id,
 *     ops.storage_queue.id today)
 *       select setval(pg_get_serial_sequence('<schema>.<table>', 'id'), coalesce(max(id), 1)) from <schema>.<table>;
 *  6. Files: each storage/<bucket>/<path> uploaded with the service key to the same bucket and path,
 *     with the type from storage/objects.json (`storage.from(bucket).upload(path, bytes, { contentType })`).
 *  7. Check: rows per table against manifest.json (`select count(*)`), a sign-in of one person of
 *     each company, one voice message played.
 *  8. Point the app at the new project: NEXT_PUBLIC_SUPABASE_URL, the anon and service keys in
 *     Vercel and .env.local. The VAPID keys stay the same, so the phones keep their subscriptions.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** The API's row cap (`max_rows`): a page asks for no more than it gives. */
const PAGE = 1000;

/** Where the copies go: BACKUP_DIR, or Pulse-backups beside the repository. */
export function backupRoot(env: Record<string, string | undefined> = process.env, root: string = ROOT): string {
  return resolve(env.BACKUP_DIR || join(root, "..", "Pulse-backups"));
}

/** The project a Supabase address names: `<ref>.supabase.co` → ref; any other address as its host. */
export function projectRef(url: string): string {
  const { hostname, host } = new URL(url);
  return hostname.endsWith(".supabase.co") ? hostname.split(".")[0]! : host;
}

/** The real path: the nearest part that exists resolved through links and junctions, the rest appended. */
export function realPathOf(path: string, real: (path: string) => string = realpathSync.native): string {
  const absolute = resolve(path);
  const rest: string[] = [];
  for (let head = absolute; ; ) {
    try {
      return join(real(head), ...rest);
    } catch {
      const parent = dirname(head);
      if (parent === head) return absolute;
      rest.unshift(basename(head));
      head = parent;
    }
  }
}

/**
 * Whether `dir` is `root` or lies under it, in letters of any case (the file systems of Windows and
 * macOS ignore it) and through links: as written and as resolved, each against each.
 */
export function isInside(dir: string, root: string, real?: (path: string) => string): boolean {
  const fold = (path: string) => path.toLowerCase();
  for (const child of [resolve(dir), realPathOf(dir, real)]) {
    for (const parent of [resolve(root), realPathOf(root, real)]) {
      const rel = relative(fold(parent), fold(child));
      if (rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))) return true;
    }
  }
  return false;
}

/** The account columns a restore needs; tokens of confirmation, recovery and change are left out. */
export const AUTH_USER_COLUMNS = [
  "instance_id",
  "id",
  "aud",
  "role",
  "email",
  "encrypted_password",
  "email_confirmed_at",
  "phone",
  "phone_confirmed_at",
  "raw_app_meta_data",
  "raw_user_meta_data",
  "is_super_admin",
  "is_sso_user",
  "is_anonymous",
  "banned_until",
  "deleted_at",
  "last_sign_in_at",
  "created_at",
  "updated_at",
] as const;

export const AUTH_IDENTITY_COLUMNS = ["id", "user_id", "provider_id", "provider", "identity_data", "last_sign_in_at", "created_at", "updated_at"] as const;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value inside a PostgREST logic filter: always in double quotes, so `:`, `.`, `,` and `()` stay literal. */
export function quoteValue(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * The next keyset page after `last`, as the inside of PostgREST's `or=(…)`: (a > x) or (a = x and
 * b > y) or … — the rows after the last one in the order of the primary key, for a key of any width.
 */
export function keysetFilter(pk: readonly string[], last: Record<string, unknown>): string {
  return pk
    .map((column, i) => {
      const equal = pk.slice(0, i).map((before) => `${before}.eq.${quoteValue(last[before])}`);
      const after = `${column}.gt.${quoteValue(last[column])}`;
      return equal.length === 0 ? after : `and(${[...equal, after].join(",")})`;
    })
    .join(",");
}

/** The folder's name: the moment on the Aqtobe clock, sortable, no characters a file system refuses. */
export function backupStamp(now: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Aqtobe",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}-${parts.second}`;
}

/** An object's path as a file under the copy: refused when a segment could climb out of the folder. */
export function safeStoragePath(name: string): string | null {
  const segments = name.split("/");
  if (name.startsWith("/") || segments.some((segment) => segment === "" || segment === "." || segment === ".." || /[\\:]/.test(segment))) return null;
  return segments.join("/");
}

/** An identifier in SQL: always in double quotes. */
function sqlName(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** A value in SQL: always a quoted literal, the column's type takes it as it does a typed one. */
export function sqlLiteral(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replace(/'/g, "''")}'`;
}

/** The next keyset page after `last` in SQL: the row comparison `(a, b) > ('x', 'y')`; "" for the first page. */
export function sqlKeysetWhere(pk: readonly string[], last: Record<string, unknown> | null): string {
  if (!last) return "";
  return `where (${pk.map(sqlName).join(", ")}) > (${pk.map((column) => sqlLiteral(last[column])).join(", ")})`;
}

type TableEntry = { rows: number; pk: string[]; db_rows_after: number | null; error?: string };

export type Manifest = {
  created_at: string;
  finished_at: string;
  project_ref: string;
  /** Every table, account and file read without an error. */
  complete: boolean;
  /** Tables whose rows in the copy differ from the database right after it. */
  mismatches: string[];
  tables: Record<string, TableEntry>;
  /** The `ops` schema, read by SQL: the API does not serve it. */
  ops_tables: Record<string, TableEntry>;
  auth: { users: number; identities: number };
  storage: { buckets: number; objects: number; bytes: number; files_saved: number; skipped: string[] };
  not_in_copy: string[];
};

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} не задан (.env.local или окружение)`);
  return value;
}

/** One read-only statement through the Management API (`read_only: true` — the API refuses a write). */
async function sqlRead<T>(ref: string, token: string, query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, read_only: true }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T[];
}

/** A table, every row, in key order, to a JSONL file; answers the number of rows written. */
async function dumpTable(service: SupabaseClient, table: string, pk: string[], file: string): Promise<number> {
  writeFileSync(file, "");
  let rows = 0;
  let last: Record<string, unknown> | null = null;
  for (;;) {
    let query = service.from(table).select("*");
    if (last) query = query.or(keysetFilter(pk, last));
    for (const column of pk) query = query.order(column, { ascending: true });
    const { data, error } = await query.limit(PAGE);
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as Record<string, unknown>[];
    if (page.length > 0) appendFileSync(file, page.map((row) => JSON.stringify(row)).join("\n") + "\n");
    rows += page.length;
    if (page.length < PAGE) return rows;
    last = page[page.length - 1]!;
  }
}

/** A table the API does not serve, every row through read-only SQL, keyset pages in key order. */
async function dumpSqlTable(ref: string, token: string, schema: string, table: string, pk: string[], file: string): Promise<number> {
  writeFileSync(file, "");
  let rows = 0;
  let last: Record<string, unknown> | null = null;
  for (;;) {
    const page: { row: Record<string, unknown> }[] = await sqlRead<{ row: Record<string, unknown> }>(
      ref,
      token,
      `select to_jsonb(t) as row from ${sqlName(schema)}.${sqlName(table)} t ${sqlKeysetWhere(pk, last)}
        order by ${pk.map(sqlName).join(", ")} limit ${PAGE}`,
    );
    if (page.length > 0) appendFileSync(file, page.map(({ row }) => JSON.stringify(row)).join("\n") + "\n");
    rows += page.length;
    if (page.length < PAGE) return rows;
    last = page[page.length - 1]!.row;
  }
}

/** The tables of a schema with the columns of their primary keys. */
function tablesOf(ref: string, token: string, schema: "public" | "ops"): Promise<{ tbl: string; pk: string[] | null }[]> {
  return sqlRead<{ tbl: string; pk: string[] | null }>(
    ref,
    token,
    // json, not a Postgres array: the API hands an array back as its text «{a,b}»
    `select t.relname as tbl,
            (select json_agg(a.attname::text order by array_position(c.conkey, a.attnum))
               from pg_attribute a where a.attrelid = t.oid and a.attnum = any (c.conkey)) as pk
       from pg_class t
       left join pg_constraint c on c.conrelid = t.oid and c.contype = 'p'
      where t.relnamespace = '${schema}'::regnamespace and t.relkind in ('r', 'p')
      order by 1`,
  );
}

/** An auth table through read-only SQL, keyset by its uuid `id`, to a JSONL file. */
async function dumpAuth(ref: string, token: string, table: "users" | "identities", wanted: readonly string[], file: string): Promise<number> {
  const present = new Set(
    (await sqlRead<{ column_name: string }>(ref, token, `select column_name from information_schema.columns where table_schema = 'auth' and table_name = '${table}'`)).map(
      (row) => row.column_name,
    ),
  );
  const columns = wanted.filter((column) => present.has(column));
  writeFileSync(file, "");
  let rows = 0;
  let last = "";
  for (;;) {
    if (last && !GUID.test(last)) throw new Error(`auth.${table}: unexpected id`);
    const after = last ? `where id > '${last}'::uuid` : "";
    const page = await sqlRead<Record<string, unknown>>(ref, token, `select ${columns.join(", ")} from auth.${table} ${after} order by id limit ${PAGE}`);
    if (page.length > 0) appendFileSync(file, page.map((row) => JSON.stringify(row)).join("\n") + "\n");
    rows += page.length;
    if (page.length < PAGE) return rows;
    last = String(page[page.length - 1]!.id);
  }
}

async function main(): Promise<void> {
  process.loadEnvFile(join(ROOT, ".env.local"));
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const service = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const token = env("SUPABASE_ACCESS_TOKEN");
  const ref = projectRef(url);

  const dir = join(backupRoot(), backupStamp(new Date()));
  const refuseInside = () => {
    if (isInside(dir, ROOT)) throw new Error(`Отказ: папка копии ${dir} внутри репозитория — в ней личные данные`);
  };
  refuseInside();
  for (const sub of ["public", "ops", "auth", "storage"]) mkdirSync(join(dir, sub), { recursive: true });
  // once more with the folder in place: its real path is known only now
  refuseInside();
  console.log(`Копия проекта ${ref} → ${dir}`);

  const manifest: Manifest = {
    created_at: new Date().toISOString(),
    finished_at: "",
    project_ref: ref,
    complete: false,
    mismatches: [],
    tables: {},
    ops_tables: {},
    auth: { users: 0, identities: 0 },
    storage: { buckets: 0, objects: 0, bytes: 0, files_saved: 0, skipped: [] },
    not_in_copy: ["сессии входа", "история миграций (схема — из supabase/migrations)"],
  };

  let failed = false;
  const schemas = [
    // public through the API with the service key; ops — the API does not serve it — through SQL
    { schema: "public" as const, entries: manifest.tables, dump: (tbl: string, pk: string[], file: string) => dumpTable(service, tbl, pk, file) },
    { schema: "ops" as const, entries: manifest.ops_tables, dump: (tbl: string, pk: string[], file: string) => dumpSqlTable(ref, token, "ops", tbl, pk, file) },
  ];
  const listed: { schema: "public" | "ops"; tbl: string }[] = [];
  for (const { schema, entries, dump } of schemas) {
    for (const { tbl, pk } of await tablesOf(ref, token, schema)) {
      listed.push({ schema, tbl });
      const name = `${schema}.${tbl}`;
      if (!pk || pk.length === 0) {
        entries[tbl] = { rows: 0, pk: [], db_rows_after: null, error: "нет первичного ключа — не выгружена" };
        failed = true;
        console.error(`  ${name}: нет первичного ключа — не выгружена`);
        continue;
      }
      try {
        const rows = await dump(tbl, pk, join(dir, schema, `${tbl}.jsonl`));
        entries[tbl] = { rows, pk, db_rows_after: null };
        console.log(`  ${name.padEnd(33)} ${rows}`);
      } catch (error) {
        failed = true;
        const message = error instanceof Error ? error.message : String(error);
        entries[tbl] = { rows: 0, pk, db_rows_after: null, error: message };
        console.error(`  ${name}: ${message}`);
      }
    }
  }

  manifest.auth.users = await dumpAuth(ref, token, "users", AUTH_USER_COLUMNS, join(dir, "auth", "users.jsonl"));
  manifest.auth.identities = await dumpAuth(ref, token, "identities", AUTH_IDENTITY_COLUMNS, join(dir, "auth", "identities.jsonl"));
  console.log(`  auth.users ${manifest.auth.users}, auth.identities ${manifest.auth.identities}`);

  const buckets = await sqlRead<Record<string, unknown>>(
    ref,
    token,
    "select id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at from storage.buckets order by id",
  );
  writeFileSync(join(dir, "storage", "buckets.json"), JSON.stringify(buckets, null, 1));
  const objects: { bucket_id: string; name: string; size: number | null; mimetype: string | null; created_at: string; updated_at: string }[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await sqlRead<(typeof objects)[number]>(
      ref,
      token,
      `select bucket_id, name, (metadata->>'size')::bigint as size, metadata->>'mimetype' as mimetype, created_at, updated_at
         from storage.objects order by bucket_id, name, id limit ${PAGE} offset ${offset}`,
    );
    objects.push(...page);
    if (page.length < PAGE) break;
  }
  writeFileSync(join(dir, "storage", "objects.json"), JSON.stringify(objects, null, 1));
  manifest.storage.buckets = buckets.length;
  manifest.storage.objects = objects.length;
  for (const object of objects) {
    const path = safeStoragePath(object.name);
    if (!path) {
      // a file not in the copy: the copy is not complete
      failed = true;
      manifest.storage.skipped.push(`${object.bucket_id}/${object.name}: путь вне папки`);
      continue;
    }
    const { data, error } = await service.storage.from(object.bucket_id).download(object.name);
    if (error || !data) {
      failed = true;
      manifest.storage.skipped.push(`${object.bucket_id}/${object.name}: ${error?.message ?? "пусто"}`);
      continue;
    }
    const bytes = Buffer.from(await data.arrayBuffer());
    const target = join(dir, "storage", object.bucket_id, ...path.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    manifest.storage.files_saved += 1;
    manifest.storage.bytes += bytes.length;
  }
  console.log(`  storage: ${manifest.storage.files_saved} из ${objects.length} файлов, ${manifest.storage.bytes} байт`);

  // the database right after the copy: a live company may add a row meanwhile, so a small
  // difference on an active table is expected; a large one or a gap on a quiet table is not
  const counted = await sqlRead<{ sch: "public" | "ops"; tbl: string; n: number }>(
    ref,
    token,
    listed
      .map(({ schema, tbl }) => `select '${schema}' as sch, ${sqlLiteral(tbl)} as tbl, count(*)::int as n from ${sqlName(schema)}.${sqlName(tbl)}`)
      .join(" union all "),
  );
  for (const { sch, tbl, n } of counted) {
    const entry = (sch === "ops" ? manifest.ops_tables : manifest.tables)[tbl];
    if (!entry) continue;
    entry.db_rows_after = n;
    if (n !== entry.rows) {
      manifest.mismatches.push(`${sch}.${tbl}`);
      console.warn(`  ≠ ${sch}.${tbl}: в копии ${entry.rows}, в базе ${n}`);
    }
  }
  manifest.complete = !failed;
  manifest.finished_at = new Date().toISOString();
  // the manifest is the last file: a copy cut short has none, and nothing takes it for a copy
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
  const total = Object.keys(manifest.tables).length + Object.keys(manifest.ops_tables).length;
  const differ = manifest.mismatches.length;
  console.log(`Готово: ${total} таблиц (public и ops), расхождений с базой ${differ}${failed ? ", ЕСТЬ ОШИБКИ — см. manifest.json" : ""}.`);
  if (differ > 0) console.warn("Копия расходится с базой: пока она снималась, в базу писали. Снимите копию ещё раз, когда в базе тихо.");
  if (failed || differ > 0) process.exitCode = 1;
}

// run as a script: `tsx scripts/db-backup.ts`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // an exit code, never `process.exit`: Node on Windows aborts on the requests' open handles
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
