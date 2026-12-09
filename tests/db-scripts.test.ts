import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  backupRoot,
  backupStamp,
  isInside,
  keysetFilter,
  projectRef,
  quoteValue,
  realPathOf,
  safeStoragePath,
  sqlKeysetWhere,
  sqlLiteral,
} from "../scripts/db-backup";
import {
  CASCADED,
  companyLookup,
  copyProblem,
  filesToWipe,
  freshBackup,
  KEEP_ROWS,
  manifestProblem,
  parseCleanArgs,
  reservedUnits,
  WIPE_TABLES,
  wipeRefusal,
  type BackupCheck,
} from "../scripts/db-clean";
import { resetRefusal } from "../scripts/db-reset";

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pulse-db-scripts-"));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("db:reset — never on a remote database (D-266)", () => {
  it("refuses whenever a project is linked, and says what to do instead", () => {
    const refusal = resetRefusal([], "qobsbjugromdwfdodwwa");
    expect(refusal).toMatch(/^Отказ/);
    expect(refusal).toContain("qobsbjugromdwfdodwwa");
    expect(refusal).toContain("db:clean --company");
    expect(refusal).toContain("db:backup");
  });

  it("refuses a flag that points at a remote database even with nothing linked", () => {
    for (const flag of ["--linked", "--db-url=postgres://x", "--db-url", "--project-ref=abc"]) {
      expect(resetRefusal([flag], ""), flag).toMatch(/^Отказ/);
    }
  });

  it("lets a local reset through only with nothing linked", () => {
    expect(resetRefusal([], "")).toBeNull();
  });
});

describe("db:clean — one company, never all (D-266)", () => {
  const NAME = "Проверка отделов (тест)";

  it("reads --company in both spellings, and the name after --yes exactly as typed", () => {
    expect(parseCleanArgs(["--company", "test-dept"])).toEqual({ company: "test-dept", yes: false, confirm: null, unknown: [] });
    expect(parseCleanArgs(["--company=test-dept", "--yes", NAME])).toEqual({ company: "test-dept", yes: true, confirm: NAME, unknown: [] });
    expect(parseCleanArgs(["--yes=" + NAME, "--company", "test-dept"])).toEqual({ company: "test-dept", yes: true, confirm: NAME, unknown: [] });
    // never trimmed or folded: «дословно» is letter for letter
    expect(parseCleanArgs(["--company", "test-dept", "--yes", ` ${NAME}`]).confirm).toBe(` ${NAME}`);
  });

  it("has no name after a bare --yes, and never takes a flag for one", () => {
    expect(parseCleanArgs(["--company", "test-dept", "--yes"])).toEqual({ company: "test-dept", yes: true, confirm: null, unknown: [] });
    expect(parseCleanArgs(["--yes", "--company", "test-dept"])).toEqual({ company: "test-dept", yes: true, confirm: null, unknown: [] });
    expect(parseCleanArgs(["--company", "test-dept", "--yes", ""]).confirm).toBeNull();
    expect(parseCleanArgs(["--company", "test-dept", "--yes="]).confirm).toBeNull();
  });

  it("has no company when the value is missing, and never takes a flag for one", () => {
    expect(parseCleanArgs([]).company).toBeNull();
    expect(parseCleanArgs(["--yes"]).company).toBeNull();
    expect(parseCleanArgs(["--company"]).company).toBeNull();
    expect(parseCleanArgs(["--company", "--yes"])).toEqual({ company: null, yes: true, confirm: null, unknown: [] });
    expect(parseCleanArgs(["--company="]).company).toBeNull();
  });

  describe("the wipe goes ahead only with the exact name and a fresh copy", () => {
    const fresh: BackupCheck = { ok: true, dir: "x", createdAt: "2026-12-09T08:00:00Z" };
    const none: BackupCheck = { ok: false, reason: "в папке нет ни одной законченной копии (manifest.json)" };
    const args = (confirm: string | null) => ({ company: "test-dept", yes: true, confirm, unknown: [] });

    it("refuses without the name, and tells it how to type it", () => {
      const refusal = wipeRefusal(args(null), NAME, fresh);
      expect(refusal).toMatch(/^Отказ/);
      expect(refusal).toContain(`--yes "${NAME}"`);
      expect(refusal).toContain("Ничего не стёрто");
    });

    it("refuses a wrong name — a slug, another case, another company", () => {
      for (const wrong of ["test-dept", NAME.toUpperCase(), "проверка отделов (тест)", `${NAME} `, "West Arlan Group"]) {
        expect(wipeRefusal(args(wrong), NAME, fresh), wrong).toMatch(/^Отказ: «.*» — не название этой компании/);
      }
    });

    it("refuses without a fresh copy, with the words «сначала pnpm db:backup» and the reason", () => {
      const refusal = wipeRefusal(args(NAME), NAME, none);
      expect(refusal).toMatch(/^Отказ: сначала pnpm db:backup/);
      expect(refusal).toContain("manifest.json");
    });

    it("asks for the name before it looks at the copy", () => {
      expect(wipeRefusal(args(null), NAME, none)).toContain(`--yes "${NAME}"`);
    });

    it("lets the exact name with a fresh copy through", () => {
      expect(wipeRefusal(args(NAME), NAME, fresh)).toBeNull();
    });
  });

  describe("a copy counts when it is finished, whole, of this database, holds the company and is younger than 24 hours", () => {
    const REF = "qobsbjugromdwfdodwwa";
    const NOW = new Date("2026-12-09T12:00:00Z");
    const COMPANY = "d4b37317-4c0d-49c2-bf7e-00e43239d715";
    const OTHER = "11111111-1111-1111-1111-111111111111";
    const manifest = (over: Record<string, unknown> = {}) => ({
      created_at: "2026-12-09T08:00:00.000Z",
      project_ref: REF,
      complete: true,
      mismatches: [],
      tables: { companies: { rows: 2, pk: ["id"] }, tasks: { rows: 1, pk: ["id"] }, visits: { rows: 0, pk: ["id"] } },
      ops_tables: { audit: { rows: 1, pk: ["id"] } },
      auth: { users: 1, identities: 1 },
      ...over,
    });
    /** A copy folder as db:backup leaves it; `drop` leaves a file out, `blank` leaves it empty. */
    const writeCopy = (root: string, folder: string, over: Record<string, unknown> = {}, opts: { companies?: string[]; drop?: string; blank?: string } = {}) => {
      const dir = join(root, folder);
      const files: Record<string, string> = {
        "public/companies.jsonl": (opts.companies ?? [COMPANY, OTHER]).map((id) => JSON.stringify({ id, name: "x" })).join("\n") + "\n",
        "public/tasks.jsonl": '{"id":"t1"}\n',
        "public/visits.jsonl": "",
        "ops/audit.jsonl": '{"id":1}\n',
        "auth/users.jsonl": '{"id":"u1"}\n',
        "auth/identities.jsonl": '{"id":"i1"}\n',
      };
      for (const [file, text] of Object.entries(files)) {
        if (file === opts.drop) continue;
        mkdirSync(join(dir, file.split("/")[0]!), { recursive: true });
        writeFileSync(join(dir, ...file.split("/")), file === opts.blank ? "" : text);
      }
      writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest(over)));
      return dir;
    };

    it("takes a finished copy of this database from the last 24 hours", () => {
      expect(manifestProblem(manifest(), REF, NOW)).toBeNull();
      expect(manifestProblem(manifest({ created_at: "2026-12-08T12:00:01.000Z" }), REF, NOW)).toBeNull();
      expect(manifestProblem(manifest({ mismatches: 0 }), REF, NOW)).toBeNull();
    });

    it("refuses a copy that differed from the database, or says nothing of it", () => {
      expect(manifestProblem(manifest({ mismatches: ["public.ai_logs"] }), REF, NOW)).toMatch(/расходится с базой в 1 табл/);
      expect(manifestProblem(manifest({ mismatches: 3 }), REF, NOW)).toMatch(/нет сверки/);
      const silent: Record<string, unknown> = manifest();
      delete silent.mismatches;
      expect(manifestProblem(silent, REF, NOW)).toMatch(/нет сверки/);
    });

    it("refuses a copy whose files are gone or empty where the manifest counted rows", () => {
      const root = tempDir();
      expect(copyProblem(writeCopy(root, "whole"), manifest(), COMPANY)).toBeNull();
      expect(copyProblem(writeCopy(root, "no-tasks", {}, { drop: "public/tasks.jsonl" }), manifest(), COMPANY)).toMatch(/нет файла public\/tasks\.jsonl/);
      expect(copyProblem(writeCopy(root, "no-ops", {}, { drop: "ops/audit.jsonl" }), manifest(), COMPANY)).toMatch(/нет файла ops\/audit\.jsonl/);
      expect(copyProblem(writeCopy(root, "no-users", {}, { drop: "auth/users.jsonl" }), manifest(), COMPANY)).toMatch(/нет файла auth\/users\.jsonl/);
      expect(copyProblem(writeCopy(root, "blank", {}, { blank: "public/tasks.jsonl" }), manifest(), COMPANY)).toMatch(/public\/tasks\.jsonl пуст, а по manifest\.json в нём 1 строк/);
      // a table with no rows may well have an empty file
      expect(copyProblem(writeCopy(root, "empty-visits", {}, { blank: "public/visits.jsonl" }), manifest(), COMPANY)).toBeNull();
      expect(copyProblem(root, manifest({ tables: {} }), COMPANY)).toMatch(/нет таблиц/);
      expect(copyProblem(writeCopy(root, "odd"), manifest({ tables: { "../../x": { rows: 1 } } }), COMPANY)).toMatch(/странное имя/);
    });

    it("refuses a copy without the company about to be wiped", () => {
      const root = tempDir();
      expect(copyProblem(writeCopy(root, "older", {}, { companies: [OTHER] }), manifest(), COMPANY)).toMatch(/нет этой компании/);
    });

    it("refuses an older copy, another database's, an unfinished one and one of the earlier db:backup", () => {
      expect(manifestProblem(manifest({ created_at: "2026-12-08T11:59:59.000Z" }), REF, NOW)).toMatch(/старше 24 часов/);
      expect(manifestProblem(manifest({ project_ref: "abcdefghijklmnopqrst" }), REF, NOW)).toMatch(/другой базы/);
      expect(manifestProblem(manifest({ complete: false }), REF, NOW)).toMatch(/неполная/);
      const earlier: Record<string, unknown> = manifest();
      delete earlier.complete;
      expect(manifestProblem(earlier, REF, NOW)).toMatch(/прежней версией/);
      expect(manifestProblem(manifest({ created_at: "2026-12-09T13:00:00.000Z" }), REF, NOW)).toMatch(/впереди часов/);
      expect(manifestProblem(manifest({ created_at: "вчера" }), REF, NOW)).toMatch(/нет времени/);
      expect(manifestProblem(null, REF, NOW)).toMatch(/не читается/);
    });

    it("finds the good copy among old ones, ones that differed, ones without files and folders without a manifest", () => {
      const root = tempDir();
      writeCopy(root, "2026-12-08_10-00-00", { created_at: "2026-12-07T10:00:00.000Z" });
      writeCopy(root, "2026-12-09_13-00-00", { created_at: "2026-12-09T08:00:00.000Z" });
      writeCopy(root, "2026-12-09_14-00-00", { created_at: "2026-12-09T09:00:00.000Z", mismatches: ["public.ai_logs"] });
      writeCopy(root, "2026-12-09_15-00-00", { created_at: "2026-12-09T10:00:00.000Z" }, { drop: "public/tasks.jsonl" });
      // newer, but cut short: no manifest — never taken for a copy
      mkdirSync(join(root, "2026-12-09_16-00-00"));
      expect(freshBackup(root, REF, COMPANY, NOW)).toEqual({ ok: true, dir: join(root, "2026-12-09_13-00-00"), createdAt: "2026-12-09T08:00:00.000Z" });
    });

    it("refuses with the reason of the newest copy: files gone, a mismatch, no company", () => {
      const cases: [Record<string, unknown>, { companies?: string[]; drop?: string }, RegExp][] = [
        [{}, { drop: "public/companies.jsonl" }, /нет файла public\/companies\.jsonl/],
        [{ mismatches: ["public.tasks"] }, {}, /расходится с базой/],
        [{}, { companies: [OTHER] }, /нет этой компании/],
      ];
      for (const [over, opts, reason] of cases) {
        const root = tempDir();
        writeCopy(root, "2026-12-09_13-00-00", over, opts);
        const check = freshBackup(root, REF, COMPANY, NOW);
        expect(check.ok, String(reason)).toBe(false);
        expect(!check.ok && check.reason).toMatch(reason);
        // and the wipe says «сначала pnpm db:backup» with that reason
        expect(wipeRefusal({ company: "test-dept", yes: true, confirm: NAME, unknown: [] }, NAME, check)).toMatch(/^Отказ: сначала pnpm db:backup — последняя копия 2026-12-09_13-00-00: /);
      }
    });

    it("refuses with the reason of the newest copy when none is fresh, and when the folder is missing or empty", () => {
      const root = tempDir();
      writeCopy(root, "2026-12-07_10-00-00", { created_at: "2026-12-07T05:00:00.000Z" });
      const stale = freshBackup(root, REF, COMPANY, NOW);
      expect(stale.ok).toBe(false);
      expect(!stale.ok && stale.reason).toMatch(/2026-12-07_10-00-00: копия старше 24 часов/);

      const empty = freshBackup(tempDir(), REF, COMPANY, NOW);
      expect(!empty.ok && empty.reason).toMatch(/нет ни одной законченной копии/);

      const missing = freshBackup(join(root, "нет-такой"), REF, COMPANY, NOW);
      expect(!missing.ok && missing.reason).toMatch(/папки копий .* нет/);
    });
  });

  it("gives back to the stock only what an open order holds, per item", () => {
    const units = reservedUnits([
      { item_id: "a", status: "pending", stock_reserved: true },
      { item_id: "a", status: "approved", stock_reserved: true },
      { item_id: "b", status: "pending", stock_reserved: false },
      { item_id: "b", status: "delivered", stock_reserved: true },
      { item_id: "c", status: "cancelled", stock_reserved: true },
      { item_id: "d", status: "approved", stock_reserved: null },
    ]);
    expect([...units]).toEqual([["a", 2]]);
  });

  it("wipes the orders together with the points that held them, and keeps the boards' points", () => {
    const at = (table: string) => WIPE_TABLES.indexOf(table as (typeof WIPE_TABLES)[number]);
    expect(at("orders")).toBeGreaterThanOrEqual(0);
    expect(at("point_transactions")).toBeGreaterThanOrEqual(0);
    // the whole wall feed of the company, not only the events about tasks
    expect(at("tv_events")).toBeGreaterThanOrEqual(0);
    expect(CASCADED.map((child) => child.table)).not.toContain("tv_events");
    expect(KEEP_ROWS.notes?.column).toBe("board_id");
  });

  it("keeps the files that stay: corpus recordings, boards' voice, shop photos", () => {
    expect(filesToWipe(["c/u/a.webm", "c/u/kept.webm", "c/u/b.m4a"], new Set(["c/u/kept.webm"]))).toEqual(["c/u/a.webm", "c/u/b.m4a"]);
  });

  it("names back what it did not understand instead of guessing", () => {
    expect(parseCleanArgs(["--all", "--company", "x"]).unknown).toEqual(["--all"]);
    expect(parseCleanArgs(["test-dept"]).unknown).toEqual(["test-dept"]);
  });

  it("looks an id up by id and anything else by slug", () => {
    expect(companyLookup("D4B37317-4C0D-49C2-BF7E-00E43239D715")).toEqual({ column: "id", value: "d4b37317-4c0d-49c2-bf7e-00e43239d715" });
    expect(companyLookup("test-dept")).toEqual({ column: "slug", value: "test-dept" });
  });

  it("deletes the children before the points and the points before reports and tasks", () => {
    const at = (table: string) => WIPE_TABLES.indexOf(table as (typeof WIPE_TABLES)[number]);
    expect(at("point_disputes")).toBeLessThan(at("point_transactions"));
    expect(at("ether_events")).toBeLessThan(at("point_transactions"));
    expect(at("point_transactions")).toBeLessThan(at("daily_reports"));
    expect(at("point_transactions")).toBeLessThan(at("tasks"));
    expect(at("task_messages")).toBeLessThan(at("tasks"));
  });

  it("never lists a table without a company of its own among the deleted ones", () => {
    // these are reached only through their parent's company, by the cascade
    for (const child of CASCADED.filter((entry) => !entry.ownCompany)) {
      expect(WIPE_TABLES as readonly string[]).not.toContain(child.table);
      expect(WIPE_TABLES as readonly string[]).toContain(child.parent);
    }
    // people, settings, the login guard, the shop, boards and the speech corpus are never wiped here
    for (const kept of ["companies", "profiles", "departments", "login_attempts", "task_pass_marks", "shop_items", "mind_boards", "voice_kept"]) {
      expect(WIPE_TABLES as readonly string[]).not.toContain(kept);
    }
  });
});

describe("db:backup — pages by the primary key", () => {
  it("quotes every value, so a time or a path stays one literal", () => {
    expect(quoteValue("2026-12-09T10:00:00.5+00:00")).toBe('"2026-12-09T10:00:00.5+00:00"');
    expect(quoteValue(42)).toBe('"42"');
    expect(quoteValue('a"b\\c')).toBe('"a\\"b\\\\c"');
  });

  it("one column: the rows after the last key", () => {
    expect(keysetFilter(["id"], { id: "0b1f" })).toBe('id.gt."0b1f"');
  });

  it("two columns: after the first, or the same first and after the second", () => {
    expect(keysetFilter(["task_id", "user_id"], { task_id: "t1", user_id: "u9" })).toBe('task_id.gt."t1",and(task_id.eq."t1",user_id.gt."u9")');
  });

  it("three columns follow the same rule", () => {
    expect(keysetFilter(["a", "b", "c"], { a: 1, b: 2, c: 3 })).toBe('a.gt."1",and(a.eq."1",b.gt."2"),and(a.eq."1",b.eq."2",c.gt."3")');
  });

  it("the ops schema pages in SQL: a row comparison over quoted literals", () => {
    expect(sqlKeysetWhere(["id"], null)).toBe("");
    expect(sqlKeysetWhere(["id"], { id: 42 })).toBe(`where ("id") > ('42')`);
    expect(sqlKeysetWhere(["company_id", "user_id"], { company_id: "c1", user_id: "u'9" })).toBe(`where ("company_id", "user_id") > ('c1', 'u''9')`);
    expect(sqlLiteral("a'b")).toBe("'a''b'");
  });

  it("names the folder by the Aqtobe clock, sortable and safe for a file system", () => {
    // 19:05:09 UTC = 00:05:09 next day in Aqtobe (UTC+5)
    expect(backupStamp(new Date("2026-12-09T19:05:09Z"))).toBe("2026-12-10_00-05-09");
  });

  it("refuses an object path that could climb out of the copy", () => {
    expect(safeStoragePath("c1/u1/a.webm")).toBe("c1/u1/a.webm");
    for (const bad of ["../x", "c1/../../x", "/abs", "c1//x", "c1/C:x", "c1\\x", "c1/."]) expect(safeStoragePath(bad), bad).toBeNull();
  });

  it("names the project by its address", () => {
    expect(projectRef("https://qobsbjugromdwfdodwwa.supabase.co")).toBe("qobsbjugromdwfdodwwa");
    expect(projectRef("http://127.0.0.1:54321")).toBe("127.0.0.1:54321");
  });

  it("puts the copies beside the repository unless BACKUP_DIR says otherwise", () => {
    const repo = join(tmpdir(), "Pulse");
    expect(backupRoot({}, repo)).toBe(join(tmpdir(), "Pulse-backups"));
    expect(backupRoot({ BACKUP_DIR: join(tmpdir(), "copies") }, repo)).toBe(join(tmpdir(), "copies"));
  });
});

describe("db:backup — never into the repository", () => {
  it("sees the repository in any letter case", () => {
    const repo = join(tempDir(), "Pulse");
    mkdirSync(repo);
    expect(isInside(join(repo, "copy"), repo)).toBe(true);
    expect(isInside(join(repo.toUpperCase(), "copy"), repo)).toBe(true);
    expect(isInside(join(repo.toLowerCase(), "x", "y"), repo.toUpperCase())).toBe(true);
    expect(isInside(repo, repo)).toBe(true);
  });

  it("lets a sibling through, even one whose name starts the same", () => {
    const base = tempDir();
    const repo = join(base, "Pulse");
    mkdirSync(repo);
    expect(isInside(join(base, "Pulse-backups", "2026-12-09_12-00-00"), repo)).toBe(false);
    expect(isInside(join(base, "..pulse"), repo)).toBe(false);
  });

  it("sees the repository through a link or junction to it", () => {
    const base = tempDir();
    const repo = join(base, "Pulse");
    mkdirSync(repo);
    const link = join(base, "outside-looking");
    // a junction on Windows needs no rights; elsewhere the type is ignored and a symlink is made
    symlinkSync(repo, link, "junction");
    expect(isInside(join(link, "copy", "2026"), repo)).toBe(true);
    expect(realPathOf(join(link, "copy"))).toBe(join(realPathOf(repo), "copy"));
  });

  it("resolves the part that exists and appends the rest", () => {
    const fake = (path: string) => {
      if (path.toLowerCase() === join(tmpdir(), "a").toLowerCase()) return join(tmpdir(), "real-a");
      throw new Error("ENOENT");
    };
    expect(realPathOf(join(tmpdir(), "a", "b", "c"), fake)).toBe(join(tmpdir(), "real-a", "b", "c"));
    expect(isInside(join(tmpdir(), "a", "b"), join(tmpdir(), "real-a"), fake)).toBe(true);
  });
});
