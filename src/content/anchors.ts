export const TAGGER_ORIGIN = "https://tagger.scryfall.com";

const TAGGER_CARD_PATH = /^\/card\/([^/]+)\/([^/]+)(?:\/back)?\/?$/;

export function getTaggerCardKey(
  urlLike: string | URL,
): { set: string; number: string } | null {
  try {
    const url = typeof urlLike === "string" ? new URL(urlLike) : urlLike;
    if (url.origin !== TAGGER_ORIGIN) return null;

    const match = TAGGER_CARD_PATH.exec(url.pathname);
    if (!match) return null;

    const [, set, number] = match;
    if (!set || !number) return null;
    return { set: decodeURIComponent(set), number: decodeURIComponent(number) };
  } catch {
    return null;
  }
}

export function buildTaggerCardUrl(set: string, number: string): string {
  return `${TAGGER_ORIGIN}/card/${encodeURIComponent(set)}/${encodeURIComponent(number)}`;
}

export function findPrints(root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>("div.prints");
}

export function findTaggerLink(
  root: ParentNode = document,
): HTMLAnchorElement | null {
  const links = root.querySelectorAll<HTMLAnchorElement>(
    '.toolbox-links a[href], a[title="Tag card"][href]',
  );

  for (const link of links) {
    try {
      const url = new URL(link.href);
      if (url.origin !== TAGGER_ORIGIN) continue;
      if (getTaggerCardKey(url) === null) continue;
      return link;
    } catch {
      // Ignore malformed hrefs and keep looking.
    }
  }

  return null;
}

export function linkMatchesCard(
  link: HTMLAnchorElement,
  set: string,
  number: string,
): boolean {
  const key = getTaggerCardKey(link.href);
  return key?.set === set && key.number === number;
}

export function resolveTaggerCardUrl(
  set: string,
  number: string,
  root: ParentNode = document,
): string {
  const link = findTaggerLink(root);
  if (link && linkMatchesCard(link, set, number)) return link.href;
  return buildTaggerCardUrl(set, number);
}
