import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { addressBucket } from "./server";

describe("addressBucket", () => {
  it("keeps an IPv4 address whole", () => {
    expect(addressBucket("203.0.113.7")).toBe("203.0.113.7");
  });
  it("drops the port of an IPv4 address", () => {
    expect(addressBucket("203.0.113.7:51234")).toBe("203.0.113.7");
  });
  it("reads an IPv4-mapped IPv6 address as IPv4", () => {
    expect(addressBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  it("puts every address of one /64 into one bucket", () => {
    const a = addressBucket("2001:db8:85a3:12::1");
    expect(a).toBe("2001:db8:85a3:12::/64");
    expect(addressBucket("2001:0db8:85a3:0012:ffff:1:2:3")).toBe(a);
    expect(addressBucket("[2001:db8:85a3:12::abcd]:443")).toBe(a);
    expect(addressBucket("2001:db8:85a3:12::1%eth0")).toBe(a);
  });
  it("tells two /64 blocks apart", () => {
    expect(addressBucket("2001:db8:85a3:13::1")).not.toBe(addressBucket("2001:db8:85a3:12::1"));
  });
  it("expands a short form", () => {
    expect(addressBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(addressBucket("::1")).toBe("0:0:0:0::/64");
  });
  it("leaves «unknown» as it is", () => {
    expect(addressBucket("unknown")).toBe("unknown");
  });
});
