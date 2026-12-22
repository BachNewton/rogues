/** What a rogue's and an enemy's details cards say of who sees whom, from examples run through the engine. */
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
