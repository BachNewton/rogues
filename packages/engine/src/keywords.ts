/** The keywords on a player's cards, and what each means: for a UI to say beside the card. An enemy's are in `sight.ts`. */
import type { CardDef } from "./defs.ts";
import type { Keyword } from "./sight.ts";

export function cardKeywords(def: CardDef): Keyword[] {
  if (def.category !== "player") return [];
  return [
    ...(def.ranged
      ? [{ name: "Ranged", text: "It can attack enemies at connected locations." }]
      : []),
    ...(def.onlyUnseen
      ? [
          {
            name: "Unseen",
            text: "Hidden, or with no enemy at your location or a connected one.",
          },
        ]
      : []),
  ];
}
