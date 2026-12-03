export interface ScryfallCardPath {
  set: string;
  number: string;
}

export function parseScryfallCardPath(pathname: string): ScryfallCardPath | null {
  const match = /^\/card\/([^/]+)\/([^/]+)/.exec(pathname);
  if (!match) return null;

  const [, rawSet, rawNumber] = match;
  if (!rawSet || !rawNumber || rawSet === "random") return null;

  return {
    set: decodeURIComponent(rawSet),
    number: decodeURIComponent(rawNumber),
  };
}
