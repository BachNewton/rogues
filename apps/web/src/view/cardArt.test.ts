import { allCardDefs, allLocationDefs } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { unbreakableWords } from "./Card.tsx";
import { cardIcon, locationArt } from "./cardArt.ts";

describe("card art", () => {
  it("has an icon for every card", () => {
    const missing = allCardDefs()
      .filter((d) => cardIcon(d.id) === null)
      .map((d) => d.id);
    expect(missing).toEqual([]);
  });

  it("has art for every location, front and back", () => {
    const missing = allLocationDefs()
      .filter((d) => locationArt(d.id) === null)
      .map((d) => d.id);
    expect(missing).toEqual([]);
  });
});

describe("card names", () => {
  it("can break every long word in a card name, so a name wraps rather than being cut off", () => {
    const long = allCardDefs().flatMap((d) => unbreakableWords(d.name));
    expect(long).toEqual([]);
  });
});
