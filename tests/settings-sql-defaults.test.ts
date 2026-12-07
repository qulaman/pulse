import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CompanySettingsSchema, parseCompanySettings } from "@/lib/settings";

import { MIGRATIONS_DIR, readSchemaIndex } from "../scripts/schema-index";

/**
 * `update_company_settings` lets a company without the developers' tools go back to a paid field's
 * default and refuses any other new value (20261204130000_audit_fixes.sql, block 8). It reads an
 * absent key as that default, so its list must say what lib/settings.ts says: a default changed on
 * one side only turns every save of the section into «Нет доступа».
 */

const lf = (text: string) => text.split("\r\n").join("\n");

/** The body of the definition in force (supabase/SCHEMA.md points at it). */
function definitionInForce(name: string): { file: string; body: string } {
  const fn = readSchemaIndex().functions.get(name);
  const def = fn?.defs.at(-1);
  if (!fn || !def || fn.dropped) throw new Error(`${name}: no definition in force`);
  const lines = lf(readFileSync(join(MIGRATIONS_DIR, def.file), "utf8")).split("\n");
  return { file: def.file, body: lines.slice(def.line - 1, def.line - 1 + def.lines).join("\n") };
}

/** `('{stt,provider}'::text[], '"openai"'::jsonb)` rows of the gate's list. */
function gateDefaults(body: string): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const m of body.matchAll(/\('\{([a-z_,]+)\}'::text\[\],\s*'([^']*)'::jsonb\)/g)) {
    out.set(m[1], JSON.parse(m[2]));
  }
  return out;
}

describe("update_company_settings — the paid fields' defaults (D-255)", () => {
  const { file, body } = definitionInForce("update_company_settings");
  const sql = gateDefaults(body);
  const app = parseCompanySettings({});

  it("lists exactly the paid fields", () => {
    expect([...sql.keys()].sort(), file).toEqual(
      ["parser,escalate", "parser,escalation_model", "parser,model", "stt,fallback", "stt,provider"],
    );
  });

  it("holds the defaults lib/settings.ts gives an empty settings row", () => {
    const fromApp: Record<string, unknown> = {
      "stt,provider": app.stt.provider,
      "stt,fallback": app.stt.fallback,
      "parser,model": app.parser.model,
      "parser,escalation_model": app.parser.escalation_model,
      "parser,escalate": app.parser.escalate,
    };
    for (const [path, value] of sql) expect(value, `${file}: ${path}`).toEqual(fromApp[path]);
  });
});

/**
 * `company_settings_problems` refuses a top-level key the app does not read (20261207110000_guards_in_sql.sql,
 * block 5). Its list must name exactly the keys of `CompanySettingsSchema`: a key added to the schema
 * alone makes every save that carries it fail with `invalid_settings`.
 */
describe("company_settings_problems — the top-level keys (D-263)", () => {
  const { file, body } = definitionInForce("company_settings_problems");

  it("names exactly the keys of CompanySettingsSchema", () => {
    const list = body.match(/where k not in \(([^)]*)\)/);
    expect(list, `${file}: the key list was not found`).not.toBeNull();
    const sql = [...(list?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(sql, file).toEqual(Object.keys(CompanySettingsSchema.shape).sort());
  });
});
