import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { FrameView } from "../view/Party.tsx";
import { roundData } from "../view/Round.tsx";
import { openingNote, phaseEndNote, refreshNote } from "./round.ts";

function round(name: string) {
  const example = findExample("Round", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  return { state: scene.state, data: roundData(scene, null) };
}

describe("what a finished step of the round did", () => {
  it("says what Refresh gave every rogue", () => {
    const { state, data } = round("round-two");
    expect(refreshNote(state)).toBe("Drew a card, +1 gear");
    expect(data.refresh).toEqual({
      name: "Refresh",
      status: "done",
      note: "Drew a card, +1 gear",
    });
  });

  it("begins round 1 with the opening hands in Refresh's place, and says how they went", () => {
    const choosing = round("opening");
    expect(openingNote(choosing.state)).toBe("2 choosing");
    expect(choosing.data.refresh).toEqual({
      name: "Opening hands",
      status: "now",
      note: "2 choosing",
    });
    expect(choosing.data.rogues.map((r) => r.opening)).toEqual(["choosing", "choosing"]);

    const one = round("opening-one-ready");
    expect(one.data.refresh.note).toBe("1 choosing");
    expect(one.data.rogues.map((r) => r.opening)).toEqual(["ready", "choosing"]);

    const kept = round("start");
    expect(kept.data.refresh).toEqual({
      name: "Opening hands",
      status: "done",
      note: "Hands kept",
    });
    expect(kept.data.rogues.map((r) => r.opening)).toEqual([null, null]);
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

  it("marks a rogue who held their turn as still to come, in their own seat", () => {
    const { data } = round("held");
    expect(data.rogues.map((r) => `${r.id} ${r.turn}`)).toEqual([
      "spider held",
      "lydia acting",
      "zara waiting",
      "falo waiting",
    ]);
    const frame = (i: number) => {
      const m = data.rogues[i];
      if (!m) throw new Error("No frame");
      return renderToStaticMarkup(createElement(FrameView, { m }));
    };
    expect(frame(0)).toContain('data-step="next"');
    expect(frame(0)).toContain("r-frame-held");
    expect(frame(0)).toContain("Spider: held their turn, still to act");
    expect(frame(2)).not.toContain("r-frame-held");
  });
});
