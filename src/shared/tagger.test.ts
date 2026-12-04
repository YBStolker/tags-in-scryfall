import { describe, expect, it } from "vitest";

import fixture from "./fixtures/card-tags.json";
import {
  normalizeCardTags,
  type GraphQLPayload,
} from "./tagger";

const payload = fixture as unknown as GraphQLPayload;

describe("normalizeCardTags", () => {
  it("groups direct tags and sorts by weight then name", () => {
    const result = normalizeCardTags(payload);

    expect(result.artTags.map((tag) => tag.name)).toEqual([
      "flower",
      "rose",
      "antler",
    ]);
    expect(result.functionTags.map((tag) => tag.name)).toEqual([
      "synergy-aura",
      "evasion",
      "gives flying",
    ]);
  });

  it("keeps direct tag weight", () => {
    const result = normalizeCardTags(payload);
    const rose = result.artTags.find((tag) => tag.slug === "rose");

    expect(rose?.weight).toBe("MEDIAN");
  });

  it("derives inherited tags, excluding direct tags and duplicates", () => {
    const result = normalizeCardTags(payload);

    expect(result.inheritedArtTags.map((tag) => tag.name)).toEqual(["plant"]);
    expect(result.inheritedFunctionTags.map((tag) => tag.name)).toEqual([
      "aura",
      "gives evasion",
    ]);
    expect(
      result.inheritedFunctionTags.every((tag) => tag.weight === null),
    ).toBe(true);
  });

  it("returns an empty result when the card is not in Tagger", () => {
    const result = normalizeCardTags({ data: { card: null } });

    expect(result.artTags).toEqual([]);
    expect(result.functionTags).toEqual([]);
    expect(result.inheritedArtTags).toEqual([]);
    expect(result.inheritedFunctionTags).toEqual([]);
  });

  it("falls back to MEDIAN for an unknown weight", () => {
    const result = normalizeCardTags({
      data: {
        card: {
          taggings: [
            {
              weight: "???",
              tag: {
                id: "x",
                name: "odd",
                slug: "odd",
                namespace: "card",
                description: null,
                ancestorTags: [],
              },
            },
          ],
        },
      },
    });

    expect(result.functionTags[0]?.weight).toBe("MEDIAN");
  });
});
