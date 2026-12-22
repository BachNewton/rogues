/** How an option's odds are worded, and that each kind of option carries its own where it is drawn. */
import type { Option } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { bandData } from "../view/Band.tsx";
import { contextMenuData } from "../view/Menus.tsx";
import { nowData } from "../view/Now.tsx";
import { roomData } from "../view/Room.tsx";
import { viewerOf } from "../view/scene.ts";
import { viewedRogue } from "./describe.ts";
import { oddsOf } from "./odds.ts";

function scene(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

/** The odds on each of the band's cards that has any, by the card's name. */
function onCards(name: string) {
  const s = scene("Band", name);
  const { row } = bandData(s, viewedRogue(s.state, viewerOf(s)));
  if (!row) throw new Error("No row");
  const cards = [...row.inPlay, ...row.hand].filter((c) => c.odds);
  return {
    ability: row.ability?.odds?.text ?? null,
    cards: Object.fromEntries(cards.map((c) => [c.name, c.odds])),
  };
}

describe("a card's odds", () => {
  it("go from what they are to what the boost makes them, at a test", () => {
    const { cards } = onCards("odds-boosts");
    expect(Object.keys(cards).sort()).toEqual(["Good Luck Charm", "Skillful"]);
    expect(cards["Good Luck Charm"]).toMatchObject({ tone: "chance", text: "72% → 83%" });
    expect(cards.Skillful?.text).toBe("72% → 97%");
    expect(cards.Skillful?.label).toBe("Pick a lock: 2d6 + 5 against 8, 97% (now 72%)");
    expect(onCards("odds-falo")).toMatchObject({ ability: "72% → 92%", cards: {} });
  });

  it("say when the card wouldn't change them, or what else it would do", () => {
    const { cards } = onCards("odds-no-change");
    expect(cards["Good Luck Charm"]?.text).toBe("Still 97%");
    expect(cards.Finesse?.text).toBe("97%, +1 lock");
    const ones = onCards("odds-after-roll-double-ones").cards;
    expect(ones["All According to Plan"]).toMatchObject({
      tone: "failure",
      text: "Still fails",
    });
  });

  it("are the roll it starts, on a turn", () => {
    const { cards } = onCards("odds-turn");
    expect(cards.Shiv?.text).toBe("97%");
    expect(cards.Lockpicks?.text).toBe("92%");
  });

  it("are how the roll comes out once it's made, with the damage when that is what changes", () => {
    expect(onCards("odds-after-roll").cards["All According to Plan"]).toMatchObject({
      tone: "success",
      text: "Succeeds",
      damage: null,
    });
    const hail = onCards("odds-after-roll-less").cards;
    expect(hail["Sleight of Hand"]).toMatchObject({
      tone: "failure",
      text: "1 short",
      damage: "2 → 1",
    });
    // Failing by more than 2, it can't be played.
    expect(hail["All According to Plan"]).toBeUndefined();
  });
});

describe("an answer's odds", () => {
  it("are on the room or the enemy that answers", () => {
    expect(roomData(scene("Room", "choice-odds"), "C2").odds?.text).toBe("92%");
    expect(roomData(scene("Room", "choice-odds-here"), "C1").odds?.text).toBe("72%");
    const { pieces } = roomData(scene("Room", "choice-odds-enemies"), "B1");
    expect(pieces.filter((p) => p.kind === "enemy").map((p) => p.odds?.text)).toEqual([
      "97%",
      "97%",
      "58%",
    ]);
  });

  it("are on the button that answers, Pass included, and none is on one that changes nothing", () => {
    const now = (name: string) =>
      nowData(scene("Now", name)).buttons.map((b) => [b.label, b.odds?.text ?? null]);
    expect(now("choice-odds")).toEqual([
      ["Will", "42%"],
      ["Might", "58%"],
      ["Back", null],
    ]);
    expect(now("pass-odds")).toEqual([["Pass", "8%"]]);
    expect(now("after-roll")[0]).toEqual(["Pass", null]);
    expect(now("test")[0]).toEqual(["Roll", null]);
  });
});

describe("an option that asks a choice first", () => {
  it("shows the spread of its answers", () => {
    const room = roomData(scene("Room", "own-action-odds"), "A1");
    expect(room.actions[0]?.odds).toMatchObject({
      text: "42–58%",
      label: "Convince Barlo: 2d6 + 1 against 9, 42% or 2d6 + 2 against 9, 58%",
    });
  });

  it("shows none when an answer rolls nothing", () => {
    const test = runExample(findExample("Now", "test") as never).scene;
    const roll = test.state.pending?.options.find((o) => o.kind === "roll") as Option;
    const rolls = oddsOf({
      kind: "choice",
      message: "",
      answers: [{ option: roll, preview: null }],
    });
    expect(rolls).toBeNull();
  });
});

describe("a room's menu", () => {
  it("has only the odds, as the mark, beside an option that rolls", () => {
    const menu = contextMenuData(scene("ContextMenu", "room"));
    const pick = menu?.options.find((o) => o.option.kind === "pickLock");
    expect(pick?.side).toMatchObject({ text: "", odds: { text: "72%" } });
  });

  it("has what a move costs before the odds of the roll its room asks for", () => {
    const menu = contextMenuData(scene("ContextMenu", "room-move-odds"));
    const move = menu?.options.find((o) => o.option.kind === "move");
    expect(move?.side).toMatchObject({ text: "1 action, then", odds: { text: "58%" } });
  });
});
