// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vitest";

import { syncInheritedVisibility } from "./sections";

beforeEach(() => {
  document.body.replaceChildren();
});

function section(id: string, open: boolean): HTMLElement {
  const element = document.createElement("section");
  element.dataset.tisSection = id;

  const toggle = document.createElement("button");
  toggle.className = "tis-section-toggle";
  toggle.setAttribute("aria-expanded", String(open));

  element.append(toggle);
  document.body.append(element);
  return element;
}

function setOpen(element: HTMLElement, open: boolean): void {
  element
    .querySelector(".tis-section-toggle")
    ?.setAttribute("aria-expanded", String(open));
}

describe("syncInheritedVisibility", () => {
  it("hides both inherited sections while their parents are collapsed", () => {
    const art = section("art", false);
    const inheritedArt = section("inherited-art", false);
    const fn = section("function", false);
    const inheritedFn = section("inherited-function", false);

    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);

    expect(inheritedArt.hidden).toBe(true);
    expect(inheritedFn.hidden).toBe(true);
  });

  it("reveals each inherited section with its own parent", () => {
    const art = section("art", false);
    const inheritedArt = section("inherited-art", false);
    const fn = section("function", false);
    const inheritedFn = section("inherited-function", false);

    setOpen(art, true);
    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);
    expect(inheritedArt.hidden).toBe(false);
    expect(inheritedFn.hidden).toBe(true);

    setOpen(fn, true);
    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);
    expect(inheritedArt.hidden).toBe(false);
    expect(inheritedFn.hidden).toBe(false);
  });

  it("hides an inherited section again when its parent collapses", () => {
    const art = section("art", true);
    const inheritedArt = section("inherited-art", false);
    const fn = section("function", true);
    const inheritedFn = section("inherited-function", false);

    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);
    expect(inheritedArt.hidden).toBe(false);
    expect(inheritedFn.hidden).toBe(false);

    setOpen(art, false);
    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);
    expect(inheritedArt.hidden).toBe(true);
    expect(inheritedFn.hidden).toBe(false);
  });

  it("does not rely solely on the inherited section's own open state", () => {
    const art = section("art", false);
    const inheritedArt = section("inherited-art", true);
    const fn = section("function", false);
    const inheritedFn = section("inherited-function", true);

    syncInheritedVisibility(art, inheritedArt, fn, inheritedFn);

    expect(inheritedArt.hidden).toBe(true);
    expect(inheritedFn.hidden).toBe(true);
  });
});
