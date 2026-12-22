import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EXAMPLES, findExample, runExample } from "../../dev/examples.ts";
import { stripData } from "./data.ts";
import { StripOption } from "./StripOption.tsx";

function phases(name: string): string[] {
  const example = findExample("Round", name);
  if (!example) throw new Error(`No example ${name}`);
  return stripData(runExample(example).scene, null).phases.map(
    (p) => `${p.name} (${p.status}): ${p.note}`,
  );
}

describe("the round's phases, for the strip's options", () => {
  it("says what has been done and what to expect during a turn", () => {
    expect(phases("three-turn")).toEqual([
      "Refresh (done): Drew a card, +1 gear",
      "Turns (now): 1 of 3 done",
      "Move (next): 2 will move",
      "Attack (next): 3 will attack",
      "Alarm (next): Rises to 7",
      "Encounters (next): 3 cards",
    ]);
  });

  it("says how far a phase has come while its steps are played", () => {
    expect(phases("three-threat").slice(1, 4)).toEqual([
      "Turns (done): All done",
      "Move (now): 1 moved, 1 to go",
      "Attack (next): 3 will attack",
    ]);
  });

  it("says why nothing happens", () => {
    expect(phases("three-nothing").slice(2, 4)).toEqual([
      "Move (now): No one in reach",
      "Attack (next): No one beside them",
    ]);
  });

  it("begins the first round with the opening hands", () => {
    expect(phases("three-opening").slice(0, 2)).toEqual([
      "Opening hands (now): 2 choosing",
      "Turns (next): 3 rogues",
    ]);
  });

  it("says the same of a party of four", () => {
    expect(phases("four-turn")).toEqual([
      "Refresh (done): Drew a card, +1 gear",
      "Turns (now): 1 of 4 done",
      "Move (next): 2 will move",
      "Attack (next): 3 will attack",
      "Alarm (next): Rises to 7",
      "Encounters (next): 4 cards",
    ]);
    expect(phases("four-threat")[2]).toBe("Move (now): 1 moved, 1 to go");
    expect(phases("four-nothing")[2]).toBe("Move (now): No one in reach");
    expect(phases("four-opening")[0]).toBe("Opening hands (now): 3 choosing");
    expect(phases("four-phase-end")[2]).toBe("Phase end (next): Grasping Shadows");
  });
});

describe("the strip's options", () => {
  it.each(["a", "b", "c"] as const)("option %s draws every example of the round", (variant) => {
    for (const example of EXAMPLES.Round) {
      const { scene } = runExample(example);
      const html = renderToStaticMarkup(
        <StripOption variant={variant} scene={scene} viewed={null} />,
      );
      for (const rogue of scene.state.rogues) {
        expect(html, example.name).toContain(`data-details="rogue:${rogue.id}"`);
        if (rogue.status !== "active") continue;
        expect(html, example.name).toContain(`data-motion="health:${rogue.id}"`);
      }
      expect(html, example.name).toContain("Alarm");
      expect(html, example.name).not.toMatch(/<[^>]*\stitle=|<title\b/);
    }
  });
});
