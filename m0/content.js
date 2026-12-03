/* M0 spike: report Tagger anchors and render the background fetch result. */

(() => {
  const match = location.pathname.match(/^\/card\/([^/]+)\/([^/]+)/);
  if (!match || match[1] === "random") return;

  const set = decodeURIComponent(match[1]);
  const number = decodeURIComponent(match[2]);

  const prints = document.querySelector("div.prints");
  const taggerLink =
    document.querySelector(
      '.toolbox-links a[href^="https://tagger.scryfall.com/card/"]'
    ) || document.querySelector('a[title="Tag card"]');

  const panel = document.createElement("section");
  panel.id = "m0-panel";
  panel.className = "m0-panel";
  panel.dataset.m0Status = "loading";
  panel.innerHTML = `
    <h2 class="m0-title">M0 spike — Tags in Scryfall</h2>
    <p class="m0-status">Loading…</p>
    <dl class="m0-facts"></dl>
    <div class="m0-tags"></div>
    <details class="m0-raw">
      <summary>Raw result</summary>
      <pre></pre>
    </details>
  `;

  if (prints) {
    // .prints is a flex column in the card layout; becoming its first child
    // renders the panel above the printings content without disturbing layout.
    prints.insertBefore(panel, prints.firstElementChild);
    panel.dataset.m0Placement = "prints-top";
  } else {
    panel.classList.add("m0-panel--floating");
    panel.dataset.m0Placement = "floating";
    document.body.append(panel);
  }

  const statusEl = panel.querySelector(".m0-status");
  const factsEl = panel.querySelector(".m0-facts");
  const tagsEl = panel.querySelector(".m0-tags");
  const rawEl = panel.querySelector("pre");

  function renderTagGroups(groups) {
    tagsEl.replaceChildren();
    for (const [label, names] of groups) {
      const group = document.createElement("section");
      group.className = "m0-tag-group";

      const heading = document.createElement("h3");
      heading.textContent = `${label} (${names.length})`;

      const list = document.createElement("ul");
      if (names.length === 0) {
        const item = document.createElement("li");
        item.textContent = "—";
        list.append(item);
      } else {
        for (const name of names) {
          const item = document.createElement("li");
          item.textContent = name;
          list.append(item);
        }
      }

      group.append(heading, list);
      tagsEl.append(group);
    }
  }

  function fact(label, value) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = String(value);
    factsEl.append(dt, dd);
  }

  function renderAnchors() {
    fact("Page", location.pathname);
    fact("Set / number", `${set} / ${number}`);
    fact(".prints", prints ? "found" : "MISSING");
    fact("Placement", panel.dataset.m0Placement || "—");
    fact("Tagger link", taggerLink?.href || "MISSING");
    fact("Tagger link parent", taggerLink?.parentElement?.className || "—");
  }

  renderAnchors();

  chrome.runtime.sendMessage(
    { type: "M0_FETCH_TAGS", set, number, taggerUrl: taggerLink?.href },
    (result) => {
      if (chrome.runtime.lastError) {
        panel.dataset.m0Status = "error";
        statusEl.textContent = `Extension error: ${chrome.runtime.lastError.message}`;
        rawEl.textContent = "";
        return;
      }

      if (!result) {
        panel.dataset.m0Status = "error";
        statusEl.textContent = "No response from background service worker.";
        return;
      }

      const ok = result.ok === true;
      panel.dataset.m0Status = ok ? "ok" : "error";
      panel.dataset.m0DirectTotal = String(result.directTotal ?? "");
      panel.dataset.m0InheritedTotal = String(result.inheritedTotal ?? "");
      document.documentElement.dataset.m0Status = panel.dataset.m0Status;

      statusEl.textContent = ok
        ? `OK — HTTP ${result.httpStatus}, ${result.elapsedMs} ms`
        : `FAILED — stage: ${result.stage || "unknown"}`;

      if (ok) {
        fact("Card", result.cardName || "—");
        fact("Transport", result.transport || "—");
        if (result.directStage) {
          fact(
            "Direct attempt",
            `failed at ${result.directStage}${result.directHttpStatus ? ` (HTTP ${result.directHttpStatus})` : ""}`
          );
        }
        fact("Tagger page HTTP", result.taggerPageStatus ?? "—");
        fact("Token", result.tokenFound ? "found" : "not found");
        fact("Retried on 422", result.retriedOn422 ? "yes" : "no");
        fact(
          "Direct tags",
          `${result.directTotal} (art ${result.directCounts.artwork}, function ${result.directCounts.card})`
        );
        fact(
          "Inherited tags",
          `${result.inheritedTotal} (art ${result.inheritedCounts.artwork}, function ${result.inheritedCounts.card})`
        );
        renderTagGroups([
          ["Art tags", result.directTags.artwork],
          ["Function tags", result.directTags.card],
          ["Inherited Art tags", result.inheritedTags.artwork],
          ["Inherited Function tags", result.inheritedTags.card],
        ]);
      } else {
        tagsEl.replaceChildren();
        fact("Stage", result.stage || "unknown");
        fact("Transport", result.transport || "—");
        if (result.directStage) {
          fact(
            "Direct attempt",
            `failed at ${result.directStage}${result.directHttpStatus ? ` (HTTP ${result.directHttpStatus})` : ""}`
          );
        }
        fact("Tagger page HTTP", result.taggerPageStatus ?? "—");
        fact("GraphQL HTTP", result.httpStatus ?? "—");
        fact("Token", result.tokenFound ? "found" : "not found");
        fact("Retried on 422", result.retriedOn422 ? "yes" : "no");
        if (result.graphqlErrors) {
          fact(
            "GraphQL errors",
            result.graphqlErrors.map((e) => e.message).join(" | ")
          );
        }
        if (result.bodySnippet) fact("Body", result.bodySnippet);
        if (result.error) fact("Error", result.error);
      }

      rawEl.textContent = JSON.stringify(result, null, 2);
      console.log("[M0 result]", result);
    }
  );
})();
