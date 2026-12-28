/** What details cards say, from examples run through the engine. */
import { roundOutlook } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { detailsData } from "./Details.tsx";
import { detailsKey } from "./detailsKey.ts";
import { roomCardData } from "./Menus.tsx";
import { partyData } from "./Party.tsx";
import { roomData } from "./Room.tsx";
import type { Scene } from "./scene.ts";

function sceneOf(name: string): Scene {
  const example = findExample("Details", name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

describe("a rogue's card", () => {
  it("says they are hidden, however they came to be", () => {
    for (const [example, rogue, hidden] of [
      ["hurt-hidden", "spider", true],
      ["hidden-by-card", "falo", true],
      ["hidden-by-card", "spider", false],
    ] as const) {
      expect(detailsData(sceneOf(example), detailsKey.rogue(rogue)), example).toMatchObject({
        rogue: { hidden },
      });
    }
  });
});

describe("an enemy's card", () => {
  it("says whom it sees, what it does next and what its keywords mean", () => {
    const scene = sceneOf("enemy-hunts-either");
    const piece = roomData(scene, "B2").pieces.find((p) => p.kind === "enemy");
    const data = detailsData(scene, detailsKey.piece("B2", piece?.key ?? ""));
    const facts = data?.kind === "card" ? data.facts : null;
    expect(facts?.sees).toEqual(["Spider", "Lydia"]);
    // The room it is said to go to is the one its token's arrow points to, whoever that is.
    const [to, whom] =
      piece?.kind === "enemy" && piece.moves === "up"
        ? ["Empty Hall", "Lydia"]
        : ["Cell Block A", "Spider"];
    expect(facts?.forecast).toBe(`Moves to ${to} and attacks ${whom}.`);
    expect(piece).toMatchObject({ attacks: true, forecast: facts?.forecast });
    expect(facts?.keywords.map((k) => k.name)).toEqual(["Hunter", "Retaliate"]);
  });

  it("says a guard is a Hunter once the Front Office is revealed", () => {
    const scene = sceneOf("guard-hunts");
    const piece = roomData(scene, "D4").pieces.find((p) => p.kind === "enemy");
    expect(detailsData(scene, detailsKey.piece("D4", piece?.key ?? ""))).toMatchObject({
      facts: {
        keywords: [{ name: "Hunter" }],
        forecast: "Moves to Sudden Portcullis, toward Spider.",
      },
    });
  });

  it("has the marks on its token agree with it and with the round strip: a move, an attack, or both", () => {
    for (const [example, cell, marks] of [
      ["enemy-moves", "B2", { moves: "left", attacks: true }],
      ["enemy-hunts", "C2", { moves: "up", attacks: false }],
      ["enemy-attacks", "B1", { moves: null, attacks: true }],
      ["enemy-still", "B2", { moves: null, attacks: false }],
    ] as const) {
      const scene = sceneOf(example);
      const piece = roomData(scene, cell).pieces.find((p) => p.kind === "enemy");
      expect(piece, example).toMatchObject(marks);
      const { move, attack } = roundOutlook(scene.state);
      const tokens = scene.state.locations
        .flatMap((l) => roomData(scene, l.cell).pieces)
        .filter((p) => p.kind === "enemy");
      expect([move.count, attack.count], example).toEqual([
        tokens.filter((p) => p.moves !== null).length,
        tokens.filter((p) => p.attacks).length,
      ]);
    }
  });

  it("says that a card keeps it where it is, whomever it sees", () => {
    const scene = sceneOf("enemy-kept");
    const piece = roomData(scene, "B1").pieces.find((p) => p.kind === "enemy");
    expect(detailsData(scene, detailsKey.piece("B1", piece?.key ?? ""))).toMatchObject({
      facts: { sees: ["Spider"], forecast: "Stays: Lure keeps it here until the round ends." },
    });
    expect(piece).toMatchObject({ moves: null, attacks: false });
  });

  it("leaves a hidden rogue out of whom it sees and attacks", () => {
    const scene = sceneOf("enemy-attacks");
    const piece = roomData(scene, "B1").pieces.find((p) => p.kind === "enemy");
    expect(detailsData(scene, detailsKey.piece("B1", piece?.key ?? ""))).toMatchObject({
      facts: { sees: ["Spider"], forecast: "Stays and attacks Spider." },
    });
  });
});

describe("what is true for now", () => {
  it("is on a rogue's card and marks: a free move, or a card keeping them there", () => {
    for (const [name, kind, text] of [
      ["rogue-free-move", "freeMove", "Their next move this turn costs no action."],
      ["rogue-kept", "kept", "Lure keeps Lydia in Cell Block A until the round ends."],
    ] as const) {
      const scene = sceneOf(name);
      expect(detailsData(scene, detailsKey.rogue("lydia")), name).toMatchObject({
        rogue: { notes: [{ kind, text }] },
      });
      expect(partyData(scene, null).map((m) => m.notes.length)).toEqual([1, 0]);
    }
  });

  it("is on the room pieces can't leave, which shows the card and whom it keeps", () => {
    const scene = sceneOf("room-kept");
    const [note] = roomData(scene, "B1").notes;
    expect(roomData(scene, "B2").notes).toEqual([]);
    expect(detailsData(scene, detailsKey.kept("B1", note?.by ?? { card: -1 }))).toMatchObject({
      kind: "card",
      defId: "lure",
      note: "Lydia and enemies can't leave this room until the round ends.",
    });
  });

  it("is in the menus of that room and of the one next door they can't move to", () => {
    const scene = sceneOf("room-kept");
    expect(roomCardData(scene, "B1")).toMatchObject({
      notes: [{ name: "Lure" }],
      cantMove: null,
    });
    expect(roomCardData(scene, "B2")).toMatchObject({
      notes: [],
      cantMove: "Lure keeps Lydia in Cell Block A until the round ends.",
    });
  });

  it("explains a player card's keywords, and only on a card that has some", () => {
    const scene = sceneOf("healthy");
    const keywords = (defId: string) => {
      const data = detailsData(scene, detailsKey.def(defId));
      return data?.kind === "card" ? data.keywords?.map((k) => k.name) : null;
    };
    expect(keywords("hand-crossbow")).toEqual(["Ranged"]);
    expect(keywords("sonoscope")).toEqual(["Unseen"]);
    expect(keywords("shiv")).toEqual([]);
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
