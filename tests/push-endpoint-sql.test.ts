import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ENDPOINT_PATTERN, isPushEndpoint } from "@/lib/push/endpoint";

const MIGRATION = join(process.cwd(), "supabase/migrations/20261204130000_audit_fixes.sql");

describe("the push address rule is one rule in the code and in the database (D-255)", () => {
  it("the CHECK and the cleanup of the migration use the pattern of lib/push/endpoint.ts", () => {
    const sql = readFileSync(MIGRATION, "utf8");
    const patterns = [...sql.matchAll(/endpoint\s+!?~\*\s+'([^']+)'/g)].map((match) => match[1]);
    expect(patterns).toHaveLength(2);
    for (const pattern of patterns) expect(pattern).toBe(ENDPOINT_PATTERN.source.replaceAll(String.raw`\/`, "/"));
    expect(ENDPOINT_PATTERN.flags).toContain("i");
  });

  it("a written-out default port, a query right after the host and an underscore are refused in both", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com:443/fcm/send/x",
      "https://fcm.googleapis.com?x=1",
      "https://a_b.push.apple.com/x",
    ]) {
      expect(ENDPOINT_PATTERN.test(endpoint)).toBe(false);
      expect(isPushEndpoint(endpoint)).toBe(false);
    }
  });

  it("the services' own addresses pass both", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://api.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(ENDPOINT_PATTERN.test(endpoint)).toBe(true);
      expect(isPushEndpoint(endpoint)).toBe(true);
    }
  });
});
