import type { GetCardTagsResponse } from "../shared/messages";
import { buildSearchQuery } from "../shared/query";
import {
  createSettingsStore,
  DEFAULT_SETTINGS,
  normalizeSettings,
  SETTINGS_KEY,
  type Settings,
} from "../shared/settings";
import type { CardTagsResult, TaggerTag } from "../shared/types";
import { parseScryfallCardPath, type ScryfallCardPath } from "../shared/url";
import { findPrints } from "./anchors";
import {
  createPanelStateStore,
  type PanelUiState,
} from "./panel-state";
import { syncInheritedVisibility } from "./sections";

const PANEL_ID = "tis-panel";
const stateStore = createPanelStateStore();
const settingsStore = createSettingsStore();

let uiState: PanelUiState = {
  panelOpen: false,
  artOpen: false,
  functionOpen: false,
};
let settings: Settings = DEFAULT_SETTINGS;
let lastHref: string | null = null;
let generation = 0;
let scheduled = false;

function persistState(next: Partial<PanelUiState>): void {
  uiState = { ...uiState, ...next };
  void stateStore.save(uiState);
}

function scheduleSync(): void {
  if (scheduled) return;
  scheduled = true;
  window.setTimeout(() => {
    scheduled = false;
    syncPanelWithLocation();
  }, 50);
}

function syncPanelWithLocation(): void {
  const href = location.href;
  if (href === lastHref && document.getElementById(PANEL_ID)) return;

  lastHref = href;
  generation += 1;

  const card = parseScryfallCardPath(location.pathname);
  if (!card) {
    document.getElementById(PANEL_ID)?.remove();
    return;
  }

  mountPanel(card, generation);
}

function mountPanel(card: ScryfallCardPath, currentGeneration: number): void {
  document.getElementById(PANEL_ID)?.remove();

  const panel = document.createElement("section");
  panel.id = PANEL_ID;
  panel.className = "tis-panel";
  panel.dataset.tisState = "loading";
  panel.dataset.tisSet = card.set;
  panel.dataset.tisNumber = card.number;
  panel.dataset.tisGeneration = String(currentGeneration);
  panel.setAttribute("aria-labelledby", "tis-title");

  const header = document.createElement("button");
  header.type = "button";
  header.className = "tis-header";
  header.setAttribute("aria-expanded", String(uiState.panelOpen));
  header.setAttribute("aria-controls", "tis-body");

  const headerText = document.createElement("span");
  headerText.className = "tis-header-text";

  const title = document.createElement("span");
  title.id = "tis-title";
  title.className = "tis-title";
  title.textContent = "Tagger tags";

  const cardLabel = document.createElement("span");
  cardLabel.className = "tis-card";
  cardLabel.textContent = `${card.set} / ${card.number}`;

  const chevron = document.createElement("span");
  chevron.className = "tis-chevron";
  chevron.setAttribute("aria-hidden", "true");

  headerText.append(title, cardLabel);
  header.append(headerText, chevron);

  const body = document.createElement("div");
  body.id = "tis-body";
  body.className = "tis-body";
  body.hidden = !uiState.panelOpen;

  const notice = document.createElement("p");
  notice.className = "tis-notice";
  notice.hidden = true;
  notice.setAttribute("role", "status");

  const sections = document.createElement("div");
  sections.className = "tis-sections";

  const actions = document.createElement("div");
  actions.className = "tis-actions";

  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "tis-action tis-copy";
  copy.textContent = "Copy";
  copy.disabled = true;

  const search = document.createElement("button");
  search.type = "button";
  search.className = "tis-action tis-search";
  search.textContent = "Search";
  search.disabled = true;

  const selected = document.createElement("span");
  selected.className = "tis-selected";
  selected.setAttribute("role", "status");
  selected.textContent = "0 selected";

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "tis-action tis-refresh";
  refresh.textContent = "Refresh";

  actions.append(copy, search, selected, refresh);
  body.append(notice, sections, actions);
  panel.append(header, body);

  const prints = findPrints();
  if (prints) {
    prints.insertBefore(panel, prints.firstElementChild);
  } else {
    panel.classList.add("tis-panel--floating");
    document.body.append(panel);
  }

  function updateActions(): void {
    const checked = panel.querySelectorAll<HTMLInputElement>(
      ".tis-chip input:checked",
    );
    const count = checked.length;

    copy.disabled = count === 0;
    search.disabled = count === 0;
    selected.textContent = `${count} selected`;
  }

  function currentQuery(action: "copy" | "search"): string {
    const tags = [
      ...panel.querySelectorAll<HTMLInputElement>(".tis-chip input:checked"),
    ].map((input) => ({
      slug: input.dataset.slug ?? "",
      namespace: input.dataset.namespace ?? "",
    }));
    const useDefault =
      action === "copy"
        ? settings.useDefaultQueryForCopy
        : settings.useDefaultQueryForSearch;
    return buildSearchQuery(tags, useDefault ? settings.defaultQuery : "");
  }

  function clearResultAttributes(): void {
    delete panel.dataset.tisSource;
    delete panel.dataset.tisDirect;
    delete panel.dataset.tisInherited;
  }

  function setLoading(): void {
    panel.dataset.tisState = "loading";
    clearResultAttributes();
    sections.replaceChildren();
    updateActions();
    refresh.disabled = true;
    refresh.textContent = "Refresh";
    notice.hidden = false;
    notice.textContent = "Loading tags…";
  }

  function setError(message: string): void {
    panel.dataset.tisState = "error";
    clearResultAttributes();
    sections.replaceChildren();
    updateActions();
    refresh.disabled = false;
    refresh.textContent = "Retry";
    notice.hidden = false;
    notice.textContent = `Could not load tags: ${message}`;
  }

  function setResult(result: CardTagsResult): void {
    panel.dataset.tisState = result.stale ? "stale" : "ready";
    panel.dataset.tisDirect = String(
      result.artTags.length + result.functionTags.length,
    );
    panel.dataset.tisInherited = String(
      result.inheritedArtTags.length + result.inheritedFunctionTags.length,
    );

    refresh.disabled = false;
    refresh.textContent = "Refresh";
    sections.replaceChildren();

    const total =
      result.artTags.length +
      result.functionTags.length +
      result.inheritedArtTags.length +
      result.inheritedFunctionTags.length;

    if (result.stale) {
      notice.hidden = false;
      notice.textContent = "Showing cached tags — refresh to retry.";
    } else if (total === 0) {
      notice.hidden = false;
      notice.textContent = "No tags found for this card.";
    } else {
      notice.hidden = true;
      notice.textContent = "";
    }

    const artSection = createSection(
      "Art tags",
      result.artTags,
      "art",
      uiState.artOpen,
      (open) => {
        persistState({ artOpen: open });
        syncInheritedVisibility(
          artSection,
          inheritedArtSection,
          functionSection,
          inheritedFunctionSection,
        );
      },
    );
    const inheritedArtSection = createSection(
      "Inherited art tags",
      result.inheritedArtTags,
      "inherited-art",
      false,
      null,
    );
    const functionSection = createSection(
      "Function tags",
      result.functionTags,
      "function",
      uiState.functionOpen,
      (open) => {
        persistState({ functionOpen: open });
        syncInheritedVisibility(
          artSection,
          inheritedArtSection,
          functionSection,
          inheritedFunctionSection,
        );
      },
    );
    const inheritedFunctionSection = createSection(
      "Inherited function tags",
      result.inheritedFunctionTags,
      "inherited-function",
      false,
      null,
    );

    sections.append(
      artSection,
      inheritedArtSection,
      functionSection,
      inheritedFunctionSection,
    );
    syncInheritedVisibility(
      artSection,
      inheritedArtSection,
      functionSection,
      inheritedFunctionSection,
    );

    updateActions();
  }

  function createSection(
    label: string,
    tags: TaggerTag[],
    id: string,
    open: boolean,
    onToggle: ((open: boolean) => void) | null,
  ): HTMLElement {
    const section = document.createElement("section");
    section.className = "tis-section";
    section.dataset.tisSection = id;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tis-section-toggle";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-controls", `tis-${id}-body`);

    const labelEl = document.createElement("span");
    labelEl.textContent = `${label} (${tags.length})`;

    const chevron = document.createElement("span");
    chevron.className = "tis-chevron";
    chevron.setAttribute("aria-hidden", "true");
    toggle.append(labelEl, chevron);

    const sectionBody = document.createElement("div");
    sectionBody.id = `tis-${id}-body`;
    sectionBody.className = "tis-section-body";
    sectionBody.hidden = !open;

    if (tags.length === 0) {
      const empty = document.createElement("p");
      empty.className = "tis-empty";
      empty.textContent = "No tags";
      sectionBody.append(empty);
    } else {
      const list = document.createElement("div");
      list.className = "tis-tags";

      for (const tag of tags) {
        const chip = document.createElement("label");
        chip.className = "tis-chip";
        chip.title = tag.description?.trim() || "<no description>";

        const input = document.createElement("input");
        input.type = "checkbox";
        input.dataset.slug = tag.slug;
        input.dataset.namespace = tag.namespace;
        input.addEventListener("change", updateActions);

        const check = document.createElement("span");
        check.className = "tis-chip-check";
        check.setAttribute("aria-hidden", "true");

        const text = document.createElement("span");
        text.className = "tis-chip-label";
        text.textContent = tag.slug;

        chip.append(input, check, text);
        list.append(chip);
      }

      sectionBody.append(list);
    }

    toggle.addEventListener("click", () => {
      const nextOpen = sectionBody.hidden;
      sectionBody.hidden = !nextOpen;
      toggle.setAttribute("aria-expanded", String(nextOpen));
      onToggle?.(nextOpen);
    });

    section.append(toggle, sectionBody);
    return section;
  }

  function requestTags(force: boolean): void {
    if (currentGeneration !== generation || !panel.isConnected) return;

    setLoading();

    chrome.runtime.sendMessage(
      { type: "GET_CARD_TAGS", set: card.set, number: card.number, force },
      (response: GetCardTagsResponse) => {
        if (currentGeneration !== generation || !panel.isConnected) return;

        if (chrome.runtime.lastError) {
          setError(chrome.runtime.lastError.message ?? "background unavailable");
          return;
        }
        if (!response?.ok) {
          setError(response?.error?.message ?? "unknown error");
          return;
        }
        setResult(response.result);
      },
    );
  }

  header.addEventListener("click", () => {
    const nextOpen = body.hidden;
    body.hidden = !nextOpen;
    header.setAttribute("aria-expanded", String(nextOpen));
    persistState({ panelOpen: nextOpen });
  });

  copy.addEventListener("click", () => {
    const query = currentQuery("copy");
    if (!query) return;

    void copyText(query)
      .then(() => {
        copy.textContent = "Copied";
        window.setTimeout(() => {
          copy.textContent = "Copy";
        }, 1200);
      })
      .catch(() => {
        notice.hidden = false;
        notice.textContent = "Could not copy to the clipboard.";
      });
  });

  search.addEventListener("click", () => {
    const query = currentQuery("search");
    if (!query) return;
    location.assign(
      `https://scryfall.com/search?q=${encodeURIComponent(query)}`,
    );
  });

  refresh.addEventListener("click", () => requestTags(true));

  requestTags(false);
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through to the legacy path.
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();

  if (!copied) throw new Error("Clipboard write failed");
}

function watchLocation(): void {
  for (const eventName of [
    "pageshow",
    "popstate",
    "hashchange",
    "turbo:load",
    "turbo:render",
    "pjax:end",
  ]) {
    window.addEventListener(eventName, scheduleSync);
  }

  const navigation = (
    window as Window & { navigation?: EventTarget }
  ).navigation;
  navigation?.addEventListener("navigate", scheduleSync);

  const title = document.querySelector("title");
  if (title) {
    new MutationObserver(scheduleSync).observe(title, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  // Scryfall mostly does full navigations, but this catches client-side
  // transitions that do not fire any of the events above.
  window.setInterval(scheduleSync, 1000);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[SETTINGS_KEY]) return;
  settings = normalizeSettings(changes[SETTINGS_KEY].newValue);
});

async function start(): Promise<void> {
  try {
    [uiState, settings] = await Promise.all([
      stateStore.load(),
      settingsStore.load(),
    ]);
  } catch {
    // Keep collapsed defaults.
  }
  syncPanelWithLocation();
  watchLocation();
}

void start();
