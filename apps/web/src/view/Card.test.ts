/** What using a card costs, as its rules open: the engine's data, in place of the printed words. */
import { allCardDefs, type PlayerCardDef } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { abilityWords, costToUse } from "./Card.tsx";

const usable = allCardDefs().filter(
  (def): def is PlayerCardDef => def.category === "player" && !!def.abilities?.length,
);

describe("what using a card costs", () => {
  it("is said in short, from its ability", () => {
    const costs = Object.fromEntries(usable.map((def) => [def.id, costToUse(def)]));
    expect(costs).toMatchObject({
      crowbar: "Action, Exhaust",
      lockpicks: "Action, 1 use",
      "silent-boots": "Exhaust",
      "good-luck-charm": "1 use, Exhaust",
      // It has no uses to spend.
      "varicks-silver-sword": "Action",
    });
  });

  it("takes the place of the words that say it on every card that has one", () => {
    for (const def of usable) {
      const text = def.text.replace(/^Ranged\. /, "");
      const { cost, does } = abilityWords(text, costToUse(def));
      expect(cost, def.id).toBe(def.id === "barlo" ? "Exhaust, 1 gear" : costToUse(def));
      expect(does, def.id).not.toMatch(/^(As an action|Action|Spend|Exhaust)/);
    }
  });

  it("leaves words that ask for nothing as they are", () => {
    expect(abilityWords("When you move here, you escape.", null)).toEqual({
      cost: null,
      does: "When you move here, you escape.",
    });
  });
});
