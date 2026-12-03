// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vitest";

import {
  buildTaggerCardUrl,
  findPrints,
  findTaggerLink,
  getTaggerCardKey,
  linkMatchesCard,
  resolveTaggerCardUrl,
} from "./anchors";

function renderFixture(taggerHref: string | null): void {
  document.body.innerHTML = `
    <div class="inner-flex">
      <div class="card-text"></div>
      <div class="prints">
        <div class="prints-current"></div>
      </div>
    </div>
    <div class="toolbox">
      <ul class="toolbox-links">
        ${
          taggerHref
            ? `<li><a title="Tag card" href="${taggerHref}">Open on Scryfall Tagger</a></li>`
            : ""
        }
      </ul>
    </div>
  `;
}

beforeEach(() => {
  renderFixture("https://tagger.scryfall.com/card/woe/1");
});

describe("findPrints", () => {
  it("finds the printings block", () => {
    expect(findPrints()?.className).toBe("prints");
  });

  it("returns null when the printings block is absent", () => {
    document.body.innerHTML = "<main></main>";
    expect(findPrints()).toBeNull();
  });
});

describe("findTaggerLink", () => {
  it("finds the toolbox Tagger link", () => {
    const link = findTaggerLink();
    expect(link?.getAttribute("title")).toBe("Tag card");
    expect(link?.href).toBe("https://tagger.scryfall.com/card/woe/1");
  });

  it("ignores links to other origins", () => {
    renderFixture("https://example.com/card/woe/1");
    expect(findTaggerLink()).toBeNull();
  });

  it("ignores non-card Tagger links", () => {
    renderFixture("https://tagger.scryfall.com/tags/card/evasion");
    expect(findTaggerLink()).toBeNull();
  });

  it("returns null when the toolbox has no Tagger link", () => {
    renderFixture(null);
    expect(findTaggerLink()).toBeNull();
  });
});

describe("getTaggerCardKey", () => {
  it("extracts set and number", () => {
    expect(
      getTaggerCardKey("https://tagger.scryfall.com/card/woe/1"),
    ).toEqual({ set: "woe", number: "1" });
  });

  it("accepts the /back face URL", () => {
    expect(
      getTaggerCardKey("https://tagger.scryfall.com/card/mid/2/back"),
    ).toEqual({ set: "mid", number: "2" });
  });

  it("rejects other hosts and paths", () => {
    expect(getTaggerCardKey("https://example.com/card/woe/1")).toBeNull();
    expect(getTaggerCardKey("https://tagger.scryfall.com/tags/card/evasion"))
      .toBeNull();
  });
});

describe("resolveTaggerCardUrl", () => {
  it("uses the page link when it matches the card", () => {
    const link = findTaggerLink();
    if (!link) throw new Error("Expected a Tagger link");
    expect(linkMatchesCard(link, "woe", "1")).toBe(true);
    expect(resolveTaggerCardUrl("woe", "1")).toBe(
      "https://tagger.scryfall.com/card/woe/1",
    );
  });

  it("falls back to the constructed URL when the link does not match", () => {
    expect(resolveTaggerCardUrl("mid", "2")).toBe(
      "https://tagger.scryfall.com/card/mid/2",
    );
  });

  it("falls back when there is no link", () => {
    renderFixture(null);
    expect(resolveTaggerCardUrl("woe", "1")).toBe(
      buildTaggerCardUrl("woe", "1"),
    );
  });

  it("encodes set and number", () => {
    expect(buildTaggerCardUrl("a b", "1/2")).toBe(
      "https://tagger.scryfall.com/card/a%20b/1%2F2",
    );
  });
});
