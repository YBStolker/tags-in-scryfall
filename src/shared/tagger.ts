import type { CardTagsResult, TagWeight, TaggerTag } from "./types";

export const CARD_TAGS_QUERY = `
  query CardTags($set: String!, $number: String!, $back: Boolean = false) {
    card: cardBySet(set: $set, number: $number, back: $back) {
      name
      set
      collectorNumber
      taggings {
        weight
        annotation
        tag {
          id
          name
          slug
          namespace
          type
          description
          ancestorTags {
            id
            name
            slug
            namespace
            type
            description
          }
        }
      }
    }
  }
`;

interface GraphQLTag {
  id: string;
  name: string;
  slug: string;
  namespace: string;
  type: string;
  description: string | null;
  ancestorTags?: GraphQLTag[];
}

interface GraphQLTagging {
  weight: TagWeight | string;
  annotation: string | null;
  tag: GraphQLTag;
}

export interface GraphQLPayload {
  data?: {
    card?: {
      name: string;
      taggings?: GraphQLTagging[];
    } | null;
  };
  errors?: { message?: string }[];
}

const WEIGHT_ORDER: Record<string, number> = {
  VERY_STRONG: 0,
  STRONG: 1,
  MEDIAN: 2,
  WEAK: 3,
};

function isWeight(value: string): value is TagWeight {
  return value in WEIGHT_ORDER;
}

function toTag(tag: GraphQLTag, weight: TagWeight | null): TaggerTag {
  return {
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    namespace: tag.namespace,
    type: tag.type,
    weight,
    annotation: null,
    description: tag.description,
  };
}

function byName(a: TaggerTag, b: TaggerTag): number {
  return a.name.localeCompare(b.name);
}

function byWeightThenName(a: TaggerTag, b: TaggerTag): number {
  const weightDiff =
    (a.weight ? WEIGHT_ORDER[a.weight] ?? 9 : 9) -
    (b.weight ? WEIGHT_ORDER[b.weight] ?? 9 : 9);
  return weightDiff || byName(a, b);
}

function splitByNamespace(tags: TaggerTag[]): {
  art: TaggerTag[];
  function: TaggerTag[];
} {
  return {
    art: tags.filter((tag) => tag.namespace === "artwork").sort(byName),
    function: tags.filter((tag) => tag.namespace === "card").sort(byName),
  };
}

export function normalizeCardTags(
  payload: GraphQLPayload,
  set: string,
  number: string,
  fetchedAt = Date.now(),
): CardTagsResult {
  const card = payload.data?.card ?? null;
  if (!card) {
    return {
      set,
      number,
      cardName: null,
      functionTags: [],
      artTags: [],
      inheritedFunctionTags: [],
      inheritedArtTags: [],
      dataSource: "graphql",
      fetchedAt,
    };
  }

  const directById = new Map<string, TaggerTag>();
  for (const tagging of card.taggings ?? []) {
    const tag = tagging.tag;
    if (!tag || directById.has(tag.id)) continue;
    const weight = isWeight(tagging.weight) ? tagging.weight : "MEDIAN";
    const normalized = toTag(tag, weight);
    normalized.annotation = tagging.annotation;
    directById.set(tag.id, normalized);
  }

  const directTags = [...directById.values()];
  const directIds = new Set(directTags.map((tag) => tag.id));

  const inheritedById = new Map<string, TaggerTag>();
  for (const tagging of card.taggings ?? []) {
    for (const ancestor of tagging.tag?.ancestorTags ?? []) {
      if (directIds.has(ancestor.id) || inheritedById.has(ancestor.id)) continue;
      inheritedById.set(ancestor.id, toTag(ancestor, null));
    }
  }

  const direct = splitByNamespace(directTags);
  const inherited = splitByNamespace([...inheritedById.values()]);

  return {
    set,
    number,
    cardName: card.name,
    functionTags: direct.function.sort(byWeightThenName),
    artTags: direct.art.sort(byWeightThenName),
    inheritedFunctionTags: inherited.function,
    inheritedArtTags: inherited.art,
    dataSource: "graphql",
    fetchedAt,
  };
}
