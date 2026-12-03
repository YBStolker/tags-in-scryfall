export interface QueryTag {
  slug: string;
  namespace: string;
}

export function buildSearchQuery(tags: QueryTag[], defaultQuery = ""): string {
  const seen = new Set<string>();
  const tokens: string[] = [];

  for (const tag of tags) {
    if (!tag.slug) continue;
    const prefix = tag.namespace === "artwork" ? "art" : "otag";
    const token = `${prefix}:${tag.slug}`;
    if (seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
  }

  return [defaultQuery.trim(), tokens.join(" ")]
    .filter((part) => part.length > 0)
    .join(" ");
}
