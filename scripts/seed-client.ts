/**
 * Seed a client company from its questionnaire (docs/SETUP.md §5; D-134).
 *   pnpm seed:client scripts/client.example.json [--dry-run] [--undo]
 *
 * Target = the Supabase project in .env.local (NEXT_PUBLIC_SUPABASE_URL +
 * SUPABASE_SERVICE_ROLE_KEY) — the shared database of all clients: the client is one more
 * company in it, not a new project. A separate instance is a delivery option (D-134): the
 * same script, with .env.local pointed at that client's own project. Until D-134 п. 6 lands,
 * a database that already holds another company still needs SEED_CLIENT_ALLOW_MULTI=1 (the
 * V-02 guard in seed()).
 * Idempotent: an existing auth user (by email) or company (by name) is reused, profiles
 * are upserted, so a failed run is simply re-run. A company without shop items gets the
 * starter shop of 20260917160000_shop.sql. `departments` (name, head_email, parent) and a
 * person's `department` build the structure (D-221): a head becomes a manager in his own
 * department. `--undo` removes exactly what the questionnaire describes (the company's
 * departments, profiles, auth users, the company's shop items, the company) — for a retry
 * from zero.
 * Passwords not given in the file are generated and printed ONCE; nothing is written
 * to disk.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { STARTER_SHOP } from "../lib/company/starter";
import { suggestAliases } from "../lib/people/aliases";
import { CompanySettingsSchema, SettingsPatchSchema } from "../lib/settings";

const ROLES = ["director", "manager", "employee", "shopkeeper"] as const;

const PersonSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.email(),
  password: z.string().min(6).max(72).optional(),
  role: z.enum(ROLES).default("employee"),
  position: z.string().trim().max(120).optional(),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  // accepted so an older questionnaire still reads, but not written: who answers to whom is a
  // department now (D-221), set in the app; profiles.manager_id is read by nobody
  manager_email: z.email().optional(),
  // the name of one of `departments` (D-221); the director and the kiosk are in none
  department: z.string().trim().min(1).max(60).optional(),
});

/** A department of the questionnaire (D-221): its head is one of `employees`, its parent another department. */
const DepartmentSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  head_email: z.email().optional(),
  parent: z.string().trim().min(1).max(60).optional(),
});

const QuestionnaireSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  company_name: z.string().trim().min(2).max(120),
  settings: SettingsPatchSchema.optional(),
  director: PersonSchema.omit({ role: true, manager_email: true, department: true }),
  tv: z.object({ email: z.email(), password: z.string().min(6).max(72).optional() }).optional(),
  departments: z.array(DepartmentSchema).max(200).default([]),
  employees: z.array(PersonSchema).max(500).default([]),
});

type Questionnaire = z.infer<typeof QuestionnaireSchema>;
type Plan = {
  email: string;
  full_name: string;
  role: string;
  position: string | null;
  aliases: string[];
  manager_email?: string;
  password?: string;
  department?: string;
};

/** A department name as the base compares it: `unique (company_id, lower(btrim(name)))`. */
const deptKey = (name: string) => name.trim().toLowerCase();

/**
 * What is wrong with the questionnaire's structure, in the words of save_department (D-221): one name
 * once, a head is one of the people (not the director, not the kiosk) leading one department and
 * sitting in it, a parent is a department of the list and never one below. Empty — all is well.
 */
function departmentProblems(q: Questionnaire): string[] {
  const problems: string[] = [];
  const byKey = new Map<string, (typeof q.departments)[number]>();
  for (const d of q.departments) {
    if (byKey.has(deptKey(d.name))) problems.push(`отдел «${d.name}» повторяется`);
    byKey.set(deptKey(d.name), d);
  }
  const people = new Map(q.employees.map((e) => [e.email.toLowerCase(), e]));
  const heads = new Set<string>();
  for (const d of q.departments) {
    if (d.head_email) {
      const head = people.get(d.head_email.toLowerCase());
      if (!head) problems.push(`отдел «${d.name}»: руководитель ${d.head_email} не среди сотрудников анкеты`);
      else if (head.role !== "employee" && head.role !== "manager") problems.push(`отдел «${d.name}»: ${d.head_email} — не сотрудник и не руководитель`);
      else if (head.department && deptKey(head.department) !== deptKey(d.name)) {
        problems.push(`отдел «${d.name}»: руководитель ${d.head_email} записан в отдел «${head.department}»`);
      }
      if (heads.has(d.head_email.toLowerCase())) problems.push(`${d.head_email} ведёт больше одного отдела`);
      heads.add(d.head_email.toLowerCase());
    }
    if (d.parent) {
      if (!byKey.has(deptKey(d.parent))) problems.push(`отдел «${d.name}»: отдела «${d.parent}» нет в анкете`);
      // walk up: a circle comes back to where it started
      let up: string | undefined = d.parent;
      for (let step = 0; up && step <= q.departments.length; step += 1) {
        if (deptKey(up) === deptKey(d.name)) {
          problems.push(`отдел «${d.name}» оказался под самим собой`);
          break;
        }
        up = byKey.get(deptKey(up))?.parent;
      }
    }
  }
  for (const e of q.employees) {
    if (e.department && !byKey.has(deptKey(e.department))) problems.push(`${e.email}: отдела «${e.department}» нет в анкете`);
  }
  return problems;
}

function parseArgs(argv: string[]) {
  const file = argv.find((a) => !a.startsWith("--"));
  return { file, dryRun: argv.includes("--dry-run"), undo: argv.includes("--undo") };
}

function password(): string {
  // 12 chars from an unambiguous alphabet: said aloud once, then changed in the app.
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(12);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

/** People in questionnaire order; aliases suggested against everyone before them (D-54). */
function plan(q: Questionnaire): Plan[] {
  const people: Plan[] = [];
  const seen: { full_name: string; aliases: string[] }[] = [];
  const add = (p: Omit<Plan, "aliases"> & { aliases?: string[] }) => {
    const suggestion = suggestAliases(p.full_name, seen);
    const aliases = p.aliases?.length ? p.aliases : suggestion.mine;
    for (const other of suggestion.forOthers) {
      const row = people.find((x) => x.full_name === other.full_name);
      if (row && !row.aliases.includes(other.alias)) row.aliases.push(other.alias);
    }
    const row = { ...p, aliases };
    people.push(row);
    seen.push({ full_name: p.full_name, aliases });
  };
  add({ ...q.director, role: "director", position: q.director.position ?? "Директор" });
  // a head leads from inside, as a manager — what save_department makes of him (D-221)
  const headOf = new Map(q.departments.flatMap((d) => (d.head_email ? [[d.head_email.toLowerCase(), d.name] as const] : [])));
  for (const e of q.employees) {
    const heads = headOf.get(e.email.toLowerCase());
    add({ ...e, position: e.position ?? null, role: heads ? "manager" : e.role, department: heads ?? e.department });
  }
  if (q.tv) people.push({ email: q.tv.email, full_name: "TV Kiosk", role: "tv", position: null, aliases: [], password: q.tv.password });
  return people;
}

async function findUserId(supabase: SupabaseClient, email: string): Promise<string | null> {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  return null;
}

async function seed(supabase: SupabaseClient, q: Questionnaire, people: Plan[], dryRun: boolean): Promise<void> {
  const settings = CompanySettingsSchema.parse(q.settings ?? {});

  // One instance = one company (V-02): reuse by name, refuse a second one.
  const companies = await supabase.from("companies").select("id, name");
  if (companies.error) throw new Error(`companies read failed: ${companies.error.message}`);
  const existing = companies.data?.find((c) => c.name === q.company_name);
  const foreign = companies.data?.filter((c) => c.name !== q.company_name) ?? [];
  if (foreign.length && !process.env.SEED_CLIENT_ALLOW_MULTI) {
    throw new Error(
      `в инстансе уже есть другая компания (${foreign.map((c) => c.name).join(", ")}) — изолированный инстанс на клиента (V-02). ` +
        `Для пробного прогона на dev: SEED_CLIENT_ALLOW_MULTI=1`,
    );
  }
  console.log(`компания: ${existing ? `есть (${existing.id})` : "создать"} — «${q.company_name}»`);
  console.log(`люди: ${people.length} (директор, ${q.employees.length} сотрудников${q.tv ? ", киоск" : ""})`);
  for (const p of people) {
    console.log(
      `  ${p.role.padEnd(10)} ${p.full_name.padEnd(28)} ${p.email.padEnd(30)} алиасы: ${p.aliases.join(", ") || "—"}` +
        (p.department ? `  отдел: ${p.department}` : ""),
    );
  }
  if (q.departments.length) {
    console.log(`отделы: ${q.departments.length}`);
    for (const d of q.departments) {
      console.log(`  ${d.name.padEnd(28)} руководитель: ${d.head_email ?? "—"}${d.parent ? `  внутри «${d.parent}»` : ""}`);
    }
  }
  let shopEmpty = true;
  if (existing) {
    const shop = await supabase.from("shop_items").select("id", { count: "exact", head: true }).eq("company_id", existing.id);
    if (shop.error) throw new Error(`shop_items read failed: ${shop.error.message}`);
    shopEmpty = (shop.count ?? 0) === 0;
  }
  console.log(shopEmpty ? `витрина: ${STARTER_SHOP.length} товара (будут созданы)` : "витрина: уже есть, не трогаю");
  if (dryRun) return;

  // the slug is the company's address in a sign-in link, `/c/<slug>` (D-135)
  let companyId = existing?.id;
  if (!companyId) {
    const inserted = await supabase.from("companies").insert({ name: q.company_name, settings, slug: q.slug }).select("id").single();
    if (inserted.error) throw new Error(`company insert failed: ${inserted.error.message}`);
    companyId = inserted.data.id;
  } else {
    const updated = await supabase.from("companies").update({ settings, slug: q.slug }).eq("id", companyId);
    if (updated.error) throw new Error(`company settings update failed: ${updated.error.message}`);
  }
  if (shopEmpty) {
    const shop = await supabase.from("shop_items").insert(STARTER_SHOP.map((item) => ({ ...item, company_id: companyId })));
    if (shop.error) throw new Error(`starter shop insert failed: ${shop.error.message}`);
    console.log(`витрина: ${STARTER_SHOP.length} товара созданы`);
  }

  const ids = new Map<string, string>();
  const generated: { email: string; password: string }[] = [];
  for (const p of people) {
    let id = await findUserId(supabase, p.email);
    if (!id) {
      const pwd = p.password ?? password();
      const created = await supabase.auth.admin.createUser({
        email: p.email,
        password: pwd,
        email_confirm: true,
        user_metadata: { full_name: p.full_name },
      });
      if (created.error || !created.data.user) throw new Error(`createUser ${p.email} failed: ${created.error?.message}`);
      id = created.data.user.id;
      if (!p.password) generated.push({ email: p.email, password: pwd });
    }
    ids.set(p.email, id);
  }

  for (const p of people) {
    const upserted = await supabase.from("profiles").upsert(
      {
        id: ids.get(p.email)!,
        company_id: companyId,
        full_name: p.full_name,
        role: p.role as (typeof ROLES)[number] | "tv",
        position: p.position,
        aliases: p.aliases,
        availability: "active",
        is_active: true,
      },
      { onConflict: "id" },
    );
    if (upserted.error) throw new Error(`profile ${p.email} failed: ${upserted.error.message}`);
  }

  await seedDepartments(supabase, companyId, q, people, ids);

  console.log(`\nготово: company ${companyId}, профилей ${people.length}`);
  if (generated.length) {
    console.log("сгенерированные пароли — передать лично, в приложении их сменят (больше нигде не сохранены):");
    for (const g of generated) console.log(`  ${g.email}  ${g.password}`);
  }
}

/**
 * The questionnaire's departments (D-221), written straight under the service role (save_department
 * wants a signed-in director). Found by name, so a re-run finds them: a missing one is created, every
 * one takes the head and the parent the questionnaire gives; then each person of the questionnaire is
 * in the department it names, or in none. Departments made in the app and not named here stay as
 * they are. A questionnaire without departments touches nothing.
 */
async function seedDepartments(
  supabase: SupabaseClient,
  companyId: string,
  q: Questionnaire,
  people: Plan[],
  ids: Map<string, string>,
): Promise<void> {
  if (q.departments.length === 0) return;
  const existing = await supabase.from("departments").select("id, name").eq("company_id", companyId);
  if (existing.error) throw new Error(`departments read failed: ${existing.error.message}`);
  const found = new Map((existing.data ?? []).map((d) => [deptKey(d.name), d.id]));
  for (const d of q.departments) {
    if (found.has(deptKey(d.name))) continue;
    const inserted = await supabase.from("departments").insert({ company_id: companyId, name: d.name }).select("id").single();
    if (inserted.error) throw new Error(`department «${d.name}» insert failed: ${inserted.error.message}`);
    found.set(deptKey(d.name), inserted.data.id);
  }
  const mine = q.departments.map((d) => found.get(deptKey(d.name))!);
  // one person leads one department (departments_head_key): the heads are let go first, so a head
  // moved from one department of the list to another never meets himself
  const released = await supabase.from("departments").update({ head_id: null }).in("id", mine);
  if (released.error) throw new Error(`departments heads release failed: ${released.error.message}`);
  const idOf = new Map([...ids].map(([email, id]) => [email.toLowerCase(), id]));
  for (const d of q.departments) {
    const updated = await supabase
      .from("departments")
      .update({
        head_id: d.head_email ? (idOf.get(d.head_email.toLowerCase()) ?? null) : null,
        parent_id: d.parent ? (found.get(deptKey(d.parent)) ?? null) : null,
      })
      .eq("id", found.get(deptKey(d.name))!);
    if (updated.error) throw new Error(`department «${d.name}» update failed: ${updated.error.message}`);
  }
  // the people, grouped by the department they are in; the director and the kiosk are in none
  const groups = new Map<string | null, string[]>();
  for (const p of people) {
    if (p.role === "director" || p.role === "tv") continue;
    const dept = p.department ? (found.get(deptKey(p.department)) ?? null) : null;
    groups.set(dept, [...(groups.get(dept) ?? []), ids.get(p.email)!]);
  }
  for (const [dept, members] of groups) {
    const placed = await supabase.from("profiles").update({ department_id: dept }).in("id", members);
    if (placed.error) throw new Error(`profiles department update failed: ${placed.error.message}`);
  }
  console.log(`отделы: ${q.departments.length} записаны`);
}

async function undo(supabase: SupabaseClient, q: Questionnaire, people: Plan[]): Promise<void> {
  const found = await supabase.from("companies").select("id").eq("name", q.company_name);
  if (found.error) throw new Error(`companies read failed: ${found.error.message}`);
  const companyIds = (found.data ?? []).map((c) => c.id);
  // departments.company_id has no cascade either (D-221). They go before the people, as in
  // ops_purge_company: a department and its head point at each other, both links `on delete set
  // null`, so the people simply leave their departments; tasks of a department would keep theirs
  if (companyIds.length) {
    const departments = await supabase.from("departments").delete().in("company_id", companyIds);
    if (departments.error) throw new Error(`departments delete failed: ${departments.error.message}`);
  }
  for (const p of people) {
    const id = await findUserId(supabase, p.email);
    if (!id) continue;
    const profile = await supabase.from("profiles").delete().eq("id", id);
    if (profile.error) throw new Error(`profile delete ${p.email} failed: ${profile.error.message}`);
    const user = await supabase.auth.admin.deleteUser(id);
    if (user.error) throw new Error(`deleteUser ${p.email} failed: ${user.error.message}`);
    console.log(`удалён ${p.email}`);
  }
  // shop_items.company_id has no cascade: the company's items go first
  if (companyIds.length) {
    const shop = await supabase.from("shop_items").delete().in("company_id", companyIds);
    if (shop.error) throw new Error(`shop_items delete failed: ${shop.error.message}`);
  }
  const company = await supabase.from("companies").delete().eq("name", q.company_name);
  if (company.error) throw new Error(`company delete failed: ${company.error.message}`);
  console.log(`удалена компания «${q.company_name}»`);
}

async function main(): Promise<void> {
  const { file, dryRun, undo: doUndo } = parseArgs(process.argv.slice(2));
  if (!file) {
    console.error("использование: pnpm seed:client <анкета.json> [--dry-run] [--undo]");
    process.exit(2);
  }
  const envFile = resolve(".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error(
      "NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY не заданы — .env.local должен смотреть на общую базу клиентов " +
        "(или на проект отдельного инстанса, если клиенту поставляется свой)",
    );
    process.exit(2);
  }

  const parsed = QuestionnaireSchema.safeParse(JSON.parse(readFileSync(resolve(file), "utf8")));
  if (!parsed.success) {
    console.error("анкета не прошла проверку:");
    for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".") || "(корень)"}: ${issue.message}`);
    process.exit(2);
  }
  const q = parsed.data;
  const emails = new Set<string>();
  for (const p of [q.director, ...q.employees, ...(q.tv ? [q.tv] : [])]) {
    if (emails.has(p.email.toLowerCase())) {
      console.error(`почта повторяется: ${p.email}`);
      process.exit(2);
    }
    emails.add(p.email.toLowerCase());
  }
  for (const e of q.employees) {
    if (e.manager_email && !emails.has(e.manager_email.toLowerCase())) {
      console.error(`${e.email}: руководитель ${e.manager_email} не в анкете`);
      process.exit(2);
    }
  }
  const structure = departmentProblems(q);
  if (structure.length) {
    console.error("структура не прошла проверку:");
    for (const problem of structure) console.error(`  ${problem}`);
    process.exit(2);
  }

  console.log(`инстанс: ${url}${dryRun ? "  (dry-run: ничего не пишу)" : ""}`);
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const people = plan(q);
  if (doUndo) await undo(supabase, q, people);
  else await seed(supabase, q, people, dryRun);
}

// exitCode, not exit(): on Windows an immediate exit trips libuv while the HTTP keep-alive closes.
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
