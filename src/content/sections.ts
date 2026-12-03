function isSectionOpen(section: HTMLElement): boolean {
  return (
    section
      .querySelector(".tis-section-toggle")
      ?.getAttribute("aria-expanded") === "true"
  );
}

export function syncInheritedVisibility(
  artSection: HTMLElement,
  inheritedArtSection: HTMLElement,
  functionSection: HTMLElement,
  inheritedFunctionSection: HTMLElement,
): void {
  inheritedArtSection.hidden = !isSectionOpen(artSection);
  inheritedFunctionSection.hidden = !isSectionOpen(functionSection);
}
