// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vitest";

import { findPrints } from "./anchors";

beforeEach(() => {
  document.body.innerHTML = `
    <div class="inner-flex">
      <div class="card-text"></div>
      <div class="prints">
        <div class="prints-current"></div>
      </div>
    </div>
  `;
});

describe("findPrints", () => {
  it("finds the printings block", () => {
    expect(findPrints()?.className).toBe("prints");
  });

  it("returns null when the printings block is absent", () => {
    document.body.innerHTML = "<main></main>";
    expect(findPrints()).toBeNull();
  });
});
