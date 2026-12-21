import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { roundData } from "../view/Round.tsx";
import { phaseEndNote, refreshNote } from "./round.ts";

function round(name: string) {
  const example = findExample("Round", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  return { state: scene.state, data: roundData(scene, null) };
}

describe("what a finished step of the round did", () => {
  it("says what Refresh gave every rogue", () => {
    const { state, data } = round("start");
    expect(refreshNote(state)).toBe("Drew a card, +1 gear");
    expect(data.refresh).toEqual({ status: "done", note: "Drew a card, +1 gear" });
  });

  it("says nothing for a step still to come", () => {
    const { data } = round("start");
    expect(data.phaseEnd).toEqual({ status: "next", note: null });
  });

  it("says the end of the player phase passed with nothing, once it has", () => {
    const { state, data } = round("threat-attack");
    expect(phaseEndNote(state)).toBe("Nothing to resolve");
    expect(data.phaseEnd).toEqual({ status: "done", note: "Nothing to resolve" });
  });
});

describe("the round strip", () => {
  it("lights the acting rogue's step, and the threat phase's step once it's reached", () => {
    const turn = round("second-turn").data;
    expect(turn.rogues.map((r) => r.turn)).toEqual(["done", "acting"]);
    expect(turn.threat.status).toBe("next");

    const threat = round("threat-attack").data;
    expect(threat.rogues.map((r) => r.turn)).toEqual(["done", "done"]);
    expect(threat.threat.status).toBe("now");
    expect(threat.threat.enemies).toBe("1 enemy, 1 will attack");
    expect(threat.threat.steps.find((s) => s.status === "now")?.label).toBe("Attack");
  });
});
