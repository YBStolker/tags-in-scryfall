export type TagWeight = "VERY_STRONG" | "STRONG" | "MEDIAN" | "WEAK";

export interface TaggerTag {
  id: string;
  name: string;
  slug: string;
  namespace: "card" | "artwork" | string;
  weight: TagWeight | null;
  description: string | null;
}

export interface CardTagsResult {
  functionTags: TaggerTag[];
  artTags: TaggerTag[];
  inheritedFunctionTags: TaggerTag[];
  inheritedArtTags: TaggerTag[];
  stale?: boolean;
}

export type TagErrorCode =
  | "tab"
  | "load"
  | "csrf"
  | "graphql"
  | "parse"
  | "unknown";

export interface TagError {
  code: TagErrorCode;
  message: string;
  status?: number;
}
