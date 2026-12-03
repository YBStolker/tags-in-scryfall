import { describe, expect, it } from "vitest";

import fixture from "./fixtures/card-tags.json";
import {
  normalizeCardTags,
  type GraphQLPayload,
} from "./tagger";

const payload = fixture as unknown as GraphQLPayload;

describe("normalizeCardTags", () => {
  it("groups direct tags and sorts by weight then name", () => {
    const result = normalizeCardTags(payload, "tst", "1", 123);

    expect(result.cardName).toBe("Fixture Card");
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
    expect(result.fetchedAt).toBe(123);
  });

  it("keeps direct annotations and weight", () => {
    const result = normalizeCardTags(payload, "tst", "1");
    const rose = result.artTags.find((tag) => tag.slug === "rose");

    expect(rose?.annotation).toBe("a rose");
    expect(rose?.weight).toBe("MEDIAN");
  });

  it("derives inherited tags, excluding direct tags and duplicates", () => {
    const result = normalizeCardTags(payload, "tst", "1");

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
    const result = normalizeCardTags({ data: { card: null } }, "tst", "2");

    expect(result.cardName).toBeNull();
    expect(result.artTags).toEqual([]);
    expect(result.functionTags).toEqual([]);
    expect(result.inheritedArtTags).toEqual([]);
    expect(result.inheritedFunctionTags).toEqual([]);
  });

  it("falls back to MEDIAN for an unknown weight", () => {
    const result = normalizeCardTags(
      {
        data: {
          card: {
            name: "Odd",
            taggings: [
              {
                weight: "???",
                annotation: null,
                tag: {
                  id: "x",
                  name: "odd",
                  slug: "odd",
                  namespace: "card",
                  type: "ORACLE_CARD_TAG",
                  description: null,
                  ancestorTags: [],
                },
              },
            ],
          },
        },
      },
      "tst",
      "3",
    );

    expect(result.functionTags[0]?.weight).toBe("MEDIAN");
  });
});
