import { describe, expect, it } from "vitest";

import { parseScryfallCardPath } from "./url";

describe("parseScryfallCardPath", () => {
  it("parses a plain card path", () => {
    expect(parseScryfallCardPath("/card/woe/1")).toEqual({
      set: "woe",
      number: "1",
    });
  });

  it("parses a slugged path", () => {
    expect(
      parseScryfallCardPath("/card/woe/1/archon-of-the-wild-rose"),
    ).toEqual({ set: "woe", number: "1" });
  });

  it("parses a localized path", () => {
    expect(
      parseScryfallCardPath(
        "/card/woe/1/es/arconte-de-las-rosas-salvajes-(archon-of-the-wild-rose)",
      ),
    ).toEqual({ set: "woe", number: "1" });
  });

  it("ignores non-card and random paths", () => {
    expect(parseScryfallCardPath("/search")).toBeNull();
    expect(parseScryfallCardPath("/card/random")).toBeNull();
  });
});
