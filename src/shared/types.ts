export type TagWeight = "VERY_STRONG" | "STRONG" | "MEDIAN" | "WEAK";

export interface TaggerTag {
  id: string;
  name: string;
  slug: string;
  namespace: "card" | "artwork" | string;
  type: "ORACLE_CARD_TAG" | "ILLUSTRATION_TAG" | "PRINTING_TAG" | string;
  weight: TagWeight | null;
  annotation: string | null;
  description: string | null;
}

export interface CardTagsResult {
  set: string;
  number: string;
  cardName: string | null;
  functionTags: TaggerTag[];
  artTags: TaggerTag[];
  inheritedFunctionTags: TaggerTag[];
  inheritedArtTags: TaggerTag[];
  dataSource: "graphql" | "cache";
  stale?: boolean;
  fetchedAt: number;
}

export type TagErrorCode =
  | "tab"
  | "load"
  | "csrf"
  | "graphql"
  | "parse"
  | "network"
  | "unknown";

export interface TagError {
  code: TagErrorCode;
  message: string;
  status?: number;
}
