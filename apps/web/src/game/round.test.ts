import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EXAMPLES, findExample, runExample } from "../dev/examples.ts";
import { detailsData } from "../view/Details.tsx";
import { detailsKey } from "../view/detailsKey.ts";
import { FrameView } from "../view/Party.tsx";
import { roundData } from "../view/Round.tsx";
import { phaseEndNote, refreshNote } from "./round.ts";

function round(name: string) {
  const example = findExample("Round", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  return { state: scene.state, data: roundData(scene, null) };
}

/** The phases as the strip says them. */
const said = (name: string) =>
  round(name).data.phases.map((p) => `${p.name} (${p.status}): ${p.note}`);

describe("the round's phases", () => {
  it("say what has been done and what to expect during a turn", () => {
    expect(said("three-turn")).toEqual([
      "Refresh (done): Drew a card, +1 gear",
      "Turns (now): 1 of 3 done",
      "Move (next): 2 will move",
      "Attack (next): 3 will attack",
      "Alarm (next): Rises to 7",
      "Draw threats (next): 3 cards",
    ]);
    expect(said("four-turn").slice(1, 2)).toEqual(["Turns (now): 1 of 4 done"]);
  });

  it("say how far a phase has come while its steps are played", () => {
    expect(said("three-threat").slice(1, 4)).toEqual([
      "Turns (done): All done",
      "Move (now): 1 moved, 1 to go",
      "Attack (next): 3 will attack",
    ]);
  });

  it("say why nothing happens", () => {
    expect(said("three-nothing").slice(2, 4)).toEqual([
      "Move (now): No one in reach",
      "Attack (next): No one beside them",
    ]);
  });

  it("begin round 1 with the opening hands in Refresh's place, and say how they went", () => {
    expect(said("opening").slice(0, 2)).toEqual([
      "Opening hands (now): 2 choosing",
      "Turns (next): 2 rogues",
    ]);
    expect(round("opening").data.party.map((r) => r.opening)).toEqual(["choosing", "choosing"]);
    expect(said("opening-one-ready")[0]).toBe("Opening hands (now): 1 choosing");
    expect(round("opening-one-ready").data.party.map((r) => r.opening)).toEqual([
      "ready",
      "choosing",
    ]);
    expect(said("start")[0]).toBe("Opening hands (done): Hands kept");
    expect(round("start").data.party.map((r) => r.opening)).toEqual([null, null]);
  });

  it("count what there is to count, and nothing else", () => {
    const counts = (name: string) =>
      round(name).data.phases.flatMap((p) => (p.count ? [`${p.name} ${p.count}`] : []));
    expect(counts("three-turn")).toEqual(["Turns 1/3", "Move 2", "Attack 3", "Draw threats 3"]);
    expect(counts("three-threat")).toEqual(["Move 1/2", "Attack 3", "Draw threats 3"]);
    // No one in reach, and no one beside them.
    expect(counts("three-nothing")).toEqual(["Draw threats 3"]);
    expect(counts("opening")).toEqual(["Draw threats 2"]);
  });

  it("have the end of the player phase only when a card on the map has to do with it", () => {
    expect(said("four-phase-end")[2]).toBe("Phase end (next): Grasping Shadows");
    expect(said("four-turn").some((s) => s.startsWith("Phase end"))).toBe(false);
    expect(said("threat-attack").some((s) => s.startsWith("Phase end"))).toBe(false);
    const { state } = round("round-two");
    expect(refreshNote(state)).toBe("Drew a card, +1 gear");
    expect(phaseEndNote(state)).toBeNull();
  });
});

describe("the round strip", () => {
  it("lights the acting rogue's frame, and the threat phase's step once it's reached", () => {
    const turn = round("second-turn").data;
    expect(turn.party.map((r) => r.turn)).toEqual(["done", "acting"]);
    const threat = round("threat-attack").data;
    expect(threat.party.map((r) => r.turn)).toEqual(["done", "done"]);
    expect(threat.phases.filter((p) => p.status === "now").map((p) => p.name)).toEqual(["Attack"]);
  });

  it("has exactly one phase happening now, and a card for each, in every example", () => {
    for (const example of EXAMPLES.Round) {
      const { scene } = runExample(example);
      const { phases } = roundData(scene, null);
      expect(phases.filter((p) => p.status === "now").length, example.name).toBe(1);
      for (const { id } of phases) {
        const card = detailsData(scene, detailsKey.phase(id));
        expect(card, `${example.name}: ${id}`).toMatchObject({ kind: "phase", phase: { id } });
      }
    }
  });

  it("marks a rogue who held their turn as still to come, in their own seat", () => {
    const { data } = round("held");
    expect(data.party.map((r) => `${r.id} ${r.turn}`)).toEqual([
      "spider held",
      "lydia acting",
      "zara waiting",
      "falo waiting",
    ]);
    const frame = (i: number) => {
      const m = data.party[i];
      if (!m) throw new Error("No frame");
      return renderToStaticMarkup(createElement(FrameView, { m }));
    };
    expect(frame(0)).toContain('data-step="next"');
    expect(frame(0)).toContain("r-frame-held");
    expect(frame(0)).toContain("Spider: held their turn, still to act");
    expect(frame(2)).not.toContain("r-frame-held");
  });
});
