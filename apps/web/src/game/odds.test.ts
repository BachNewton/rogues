/** How an option's roll and its odds are worded, and that odds are shown nowhere but in the "now" box. */
import type { Option } from "@rogues/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { BandView, bandData } from "../view/Band.tsx";
import { nowData } from "../view/Now.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { viewerOf } from "../view/scene.ts";
import { viewedRogue } from "./describe.ts";
import { oddsOf, rollOf } from "./odds.ts";

function scene(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

/** An option of an example's prompt, with its preview. */
function preview(component: string, name: string, match: (o: Option) => boolean) {
  const s = scene(component, name);
  const option = s.state.pending?.options.find(match);
  if (!option) throw new Error(`No such option in ${name}`);
  return { option, preview: s.previews(option) };
}

describe("an option's odds, in words", () => {
  const card = (example: string, defId: string) => {
    const s = scene("Band", example);
    const isCard = (o: Option) =>
      o.kind !== "scrap" && o.card !== undefined && s.state.cards[o.card]?.defId === defId;
    return oddsOf(preview("Band", example, isCard).preview);
  };

  it("go from what they are to what a boost makes them", () => {
    expect(card("odds-boosts", "good-luck-charm")).toMatchObject({ text: "72% → 83%" });
    expect(card("odds-boosts", "skillful")?.label).toBe(
      "Pick a lock: 2d6 + 5 against 8, 97% (now 72%)",
    );
  });

  it("say when nothing changes, or what does instead", () => {
    expect(card("odds-no-change", "good-luck-charm")?.text).toBe("Still 97%");
    expect(card("odds-no-change", "finesse")?.text).toBe("97%, +1 lock");
    expect(card("odds-after-roll-double-ones", "all-according-to-plan")?.text).toBe("Still fails");
  });

  it("are how a roll already made would come out", () => {
    expect(card("odds-after-roll", "all-according-to-plan")).toMatchObject({ text: "Succeeds" });
    expect(card("odds-after-roll-less", "sleight-of-hand")).toMatchObject({
      text: "Fails",
      damage: "2 → 1",
    });
  });
});

describe("outside the now box", () => {
  it("no odds show: on a room, an enemy, a room's own action, a card or a basic action", () => {
    const rooms = ["choice-odds", "choice-odds-here", "choice-odds-enemies", "own-action-odds"];
    const html = [
      ...rooms.map((name) => {
        const s = scene("Room", name);
        const cell = findExample("Room", name)?.cell ?? "";
        const drawn = renderToStaticMarkup(createElement(Room, { room: roomData(s, cell) }));
        // Its name for screen readers says the roll; nothing drawn does.
        return drawn.replace(/aria-label="[^"]*"/g, "");
      }),
      ...["odds-boosts", "odds-turn", "odds-falo", "odds-after-roll", "full-turn"].map((name) => {
        const s = scene("Band", name);
        const band = bandData(s, viewedRogue(s.state, viewerOf(s)));
        return renderToStaticMarkup(createElement(BandView, { band }));
      }),
    ];
    for (const drawn of html) {
      expect(drawn).not.toContain("r-odds-mark");
      expect(drawn).not.toMatch(/\d%[^;"]*</);
    }
  });

  it("a room or an enemy that answers says its roll to a screen reader", () => {
    expect(roomData(scene("Room", "choice-odds"), "C2").roll).toMatch(/against 8, 92%$/);
    const { pieces } = roomData(scene("Room", "choice-odds-enemies"), "B1");
    const rolls = pieces.filter((p) => p.kind === "enemy").map((p) => p.roll?.slice(-3));
    expect(rolls).toEqual(["97%", "97%", "83%"]);
  });
});

describe("the now box's own buttons", () => {
  it("have the odds of what they answer, Pass included, and none for one that changes nothing", () => {
    const now = (name: string) =>
      nowData(scene("Now", name))?.buttons.map((b) => [b.label, b.odds?.text ?? null]);
    expect(now("choice-odds")).toEqual([
      ["Will", "42%"],
      ["Might", "58%"],
      ["Back", null],
    ]);
    expect(now("pass-odds")).toEqual([["Pass", "8%"]]);
    expect(now("after-roll")?.[0]).toEqual(["Pass", null]);
    expect(now("test")?.[0]).toEqual(["Roll", null]);
  });
});

describe("what an option rolls", () => {
  const rolls = (component: string, name: string, match: (o: Option) => boolean) =>
    rollOf(preview(component, name, match).preview);

  it("is the dice and the stat they add, by name", () => {
    expect(rolls("Band", "full-turn", (o) => o.kind === "pickLock")).toBe("2d6 + Dexterity");
    expect(rolls("Band", "full-turn", (o) => o.kind === "attack")).toBe("2d6 + Might");
    expect(rolls("Band", "full-turn", (o) => o.kind === "sneak")).toBe("2d6 + Agility");
  });

  it("names both stats of a choice between them, and adds an item's bonus", () => {
    expect(rolls("Room", "own-action-odds", (o) => o.kind === "locationAction")).toBe(
      "2d6 + Will or Might",
    );
    expect(rolls("Now", "propose-card", (o) => o.label.startsWith("Lockpicks"))).toBe(
      "2d6 + Dexterity + 2",
    );
  });

  it("is nothing when an answer of what it asks first rolls nothing", () => {
    const { option, preview: test } = preview("Band", "ready", (o) => o.kind === "pickLock");
    const answers = [
      { option, preview: test },
      { option, preview: null },
    ];
    expect(rollOf({ kind: "choice", message: "", answers })).toBeNull();
    expect(oddsOf({ kind: "choice", message: "", answers })).toBeNull();
  });
});
