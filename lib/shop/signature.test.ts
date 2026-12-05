import { describe, expect, it } from "vitest";

import { requestKey } from "@/lib/request-key";

import { shopSignature } from "./queries";

describe("a shop call keeps its key until it lands (D-255, principle 7)", () => {
  it("one action, one signature; another item, order or status — another", () => {
    expect(shopSignature.order({ id: "i1" })).toBe(shopSignature.order({ id: "i1" }));
    expect(shopSignature.order({ id: "i1" })).not.toBe(shopSignature.order({ id: "i2" }));
    expect(shopSignature.cancel({ id: "o1" })).not.toBe(shopSignature.order({ id: "o1" }));
    expect(shopSignature.status({ order: { id: "o1" }, status: "approved" })).not.toBe(shopSignature.status({ order: { id: "o1" }, status: "delivered" }));
  });

  it("a retry of the same order is asked under the same key", () => {
    const signature = shopSignature.order({ id: "i-retry" });
    expect(requestKey(signature)).toBe(requestKey(signature));
  });
});
