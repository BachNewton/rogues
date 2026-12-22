/** The partners' side of the "now" box: their seats, and what the one the game is on is reading. */
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { readingData, tableData } from "./Table.tsx";

function scene(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

describe("what a partner is reading", () => {
  const reading = (name: string) => {
    const s = scene("Now", name);
    return readingData(s, tableData(s));
  };

  it("is the very enemy they point at, not another of its kind in the room", () => {
    const { enemies } = scene("Now", "partner-enemy").state;
    expect(enemies.map((e) => [e.defId, e.location, e.damage])).toEqual([
      ["imperial-guard", "B1", 1],
      ["imperial-guard", "B1", 0],
    ]);
    expect(reading("partner-enemy")).toMatchObject({
      defId: "imperial-guard",
      name: "Imperial Guard",
    });
    expect(reading("partner-enemy")?.rows.at(-1)).toEqual({ label: "Health", side: "2 of 2" });
  });
});
