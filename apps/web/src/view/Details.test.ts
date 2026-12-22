/** What details cards say, from examples run through the engine. */
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { detailsData } from "./Details.tsx";
import { detailsKey } from "./detailsKey.ts";
import { roomData } from "./Room.tsx";
import type { Scene } from "./scene.ts";

function sceneOf(name: string): Scene {
  const example = findExample("Details", name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

function hiddenLine(scene: Scene, rogue: string): string | null {
  const data = detailsData(scene, detailsKey.rogue(rogue));
  return data?.kind === "rogue" ? data.rogue.hiddenFrom : null;
}

describe("a rogue's card", () => {
  it("names the enemies they are hidden from when others there see them", () => {
    const scene = sceneOf("hidden-from-one");
    expect(hiddenLine(scene, "falo")).toBe("Imperial Guard");
    expect(hiddenLine(scene, "spider")).toBeNull();
  });

  it("says nothing when they are hidden from everyone there", () => {
    expect(hiddenLine(sceneOf("hurt-hidden"), "spider")).toBeNull();
  });

  it("counts enemies of one name when only some of them can't see the rogue", () => {
    const scene = structuredClone({ ...sceneOf("hidden-from-one"), previews: null });
    // The official becomes a second guard, who sees Falo.
    for (const e of scene.state.enemies) e.defId = "imperial-guard";
    expect(hiddenLine({ ...scene, previews: () => null }, "falo")).toBe("1 of 2 Imperial Guards");
  });
});

describe("an enemy's card", () => {
  it("says whom it sees, what it does next and what its keywords mean", () => {
    const scene = sceneOf("enemy-hunts-either");
    const piece = roomData(scene, "B2").pieces.find((p) => p.enemy !== null);
    const data = detailsData(scene, detailsKey.piece("B2", piece?.key ?? ""));
    const facts = data?.kind === "card" ? data.facts : null;
    expect(facts?.sees).toEqual(["Spider", "Lydia"]);
    expect(facts?.move).toMatch(/picked at random/);
    expect(facts?.keywords.map((k) => k.name)).toEqual(["Hunter", "Retaliate"]);
  });
});

describe("the card of a thing that is no card", () => {
  const of = (name: string) => {
    const key = findExample("Details", name)?.details;
    const scene = sceneOf(name);
    return detailsData(scene, key?.(scene.state) ?? "");
  };

  it("says how many cards a partner holds", () => {
    expect(of("pile")).toMatchObject({ who: { name: "Lydia" }, what: "hand", count: 5 });
  });

  it("is an objective in full, and a button's name and key", () => {
    expect(of("objective-lost")).toMatchObject({
      objective: { name: "Value of Life", standing: "lost" },
    });
    expect(of("button")).toEqual({ kind: "button", name: "Open the log", hint: "L" });
  });
});

describe("what a mark means", () => {
  it("is in words on the card of the thing it's on", () => {
    const held = detailsData(sceneOf("rogue-held"), detailsKey.rogue("spider"));
    expect(held).toMatchObject({
      rogue: {
        turn: { text: "Held their turn: still to act this round" },
        playedBy: "Sam and Alex",
      },
    });
    const scene = sceneOf("card-in-play");
    const item = scene.state.rogues[0]?.inPlay[0];
    expect(detailsData(scene, detailsKey.card(item?.uid ?? ""))).toMatchObject({
      note: expect.stringMatching(/^4 of 4 uses left/),
    });
  });
});
