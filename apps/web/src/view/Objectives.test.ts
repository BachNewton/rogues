import { getScenario } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { cardIcon } from "./cardArt.ts";
import { gameOverData } from "./GameOver.tsx";
import { objectivesData } from "./Objectives.tsx";

function shown(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene.state;
}

describe("the objectives on screen", () => {
  it("each have a glyph of their own, in the scenario's order", () => {
    const { all } = objectivesData(shown("Objectives", "fresh"));
    expect(all.map((o) => o.id)).toEqual(getScenario("jailbreak").objectives.map((o) => o.id));
    expect(new Set(all.map((o) => o.glyph)).size).toBe(all.length);
    expect(all.map((o) => o.glyph)).not.toContain("objective");
  });

  it("show the enemy's own icon for one about an enemy", () => {
    const { all } = objectivesData(shown("Objectives", "warrens"));
    expect(all.map((o) => o.enemy ?? o.glyph)).toEqual([
      "harlowe",
      "kella",
      "seva",
      "mavic",
      "laris",
      "life",
    ]);
    for (const { enemy } of all) if (enemy) expect(cardIcon(enemy), enemy).not.toBeNull();
  });

  it("list XP found along the way once there is some", () => {
    expect(objectivesData(shown("Objectives", "fresh")).found).toBeNull();
    const late = objectivesData(shown("Objectives", "late"));
    expect(late.found?.xp).toBe(1);
    expect(late.xp).toBe(4);
  });

  it("add up at game over to the result's XP", () => {
    const state = shown("GameOver", "mixed");
    expect(gameOverData(state)?.objectives.xp).toBe(state.result?.xp);
  });
});
