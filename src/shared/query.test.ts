import { describe, expect, it } from "vitest";

import { buildSearchQuery } from "./query";

describe("buildSearchQuery", () => {
  it("uses art and otag prefixes in input order", () => {
    expect(
      buildSearchQuery([
        { slug: "antler", namespace: "artwork" },
        { slug: "rose", namespace: "artwork" },
        { slug: "evasion", namespace: "card" },
      ]),
    ).toBe("art:antler art:rose otag:evasion");
  });

  it("deduplicates tokens", () => {
    expect(
      buildSearchQuery([
        { slug: "rose", namespace: "artwork" },
        { slug: "rose", namespace: "artwork" },
      ]),
    ).toBe("art:rose");
  });

  it("handles empty input", () => {
    expect(buildSearchQuery([])).toBe("");
  });

  it("prefixes and trims the default query", () => {
    expect(
      buildSearchQuery([{ slug: "evasion", namespace: "card" }], "  f:commander  "),
    ).toBe("f:commander otag:evasion");
  });

  it("omits an empty default query", () => {
    expect(
      buildSearchQuery([{ slug: "evasion", namespace: "card" }], "   "),
    ).toBe("otag:evasion");
  });
});
