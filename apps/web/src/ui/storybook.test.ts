import { getScenario } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { pageIndex, STORYBOOK, scenarioName } from "./storybook.ts";

describe("the storybook", () => {
  it("has a page for each scenario to play, with its objectives, and then the next one's place", () => {
    expect(STORYBOOK.map((p) => [p.id, p.playable])).toEqual([
      ["jailbreak", true],
      ["warrens", true],
      ["next", false],
    ]);
    for (const { id, playable, objectives } of STORYBOOK) {
      if (!playable) continue;
      expect(objectives.map((o) => o.id)).toEqual(getScenario(id).objectives.map((o) => o.id));
      expect(objectives.length, id).toBeGreaterThan(0);
    }
  });

  it("opens at its first page for a scenario it doesn't have", () => {
    expect(pageIndex("warrens")).toBe(1);
    expect(pageIndex("gone")).toBe(0);
    expect(scenarioName("warrens")).toBe("The Warrens");
  });
});
