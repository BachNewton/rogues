/** What using a card costs, as its rules open: the engine's data, in place of the printed words. */
import { allCardDefs, getLocationDef, type PlayerCardDef } from "@rogues/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardFace, costToUse, RoomFace } from "./Card.tsx";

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
      barlo: "Exhaust, 1 gear",
      // It has no uses to spend.
      "varicks-silver-sword": "Action",
    });
  });

  /** The rules a full card draws, as text. */
  const rules = (html: string) =>
    (html.split('class="r-face-rules">')[1] ?? "").replace(/<[^>]+>/g, "\n");

  it("takes the place of the words that say it on every card that has one", () => {
    for (const def of usable) {
      const [first, second] = rules(
        renderToStaticMarkup(createElement(CardFace, { defId: def.id, size: "full" })),
      )
        .split("\n")
        .filter(Boolean);
      expect(first, def.id).toBe(`${costToUse(def)}: `);
      expect(second, def.id).toMatch(/^[A-Z]/);
      expect(second, def.id).not.toMatch(/^(As an action|Action|Spend|Exhaust)/);
    }
  });

  it("is an action for a room's own, and nothing for a room with none", () => {
    const room = (id: string) =>
      rules(
        renderToStaticMarkup(createElement(RoomFace, { def: getLocationDef(id), size: "full" })),
      );
    expect(room("cell-block-a")).toMatch(/^\s*Action: \nDraw a card and gain 1 gear\./);
    expect(room("escape")).toMatch(/^\s*When you move here, you escape/);
  });
});
