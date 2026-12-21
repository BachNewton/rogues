import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { cardMenuOptions, directOption, panelEntries, sheetOption } from "./menuModel.ts";

function start() {
  return new Game({
    seed: 3,
    rogues: ["spider", "lydia"],
    arrange: {
      decks: { spider: ["lockpicks", "crowbar", "rusty-sword", "shiv", "hidden-cache"] },
      pools: { cells: ["barlos-cell", "holding-cells"] },
    },
  });
}

const BOTH = ["spider", "lydia"];

describe("acting on cards", () => {
  it("plays a ready card on click, and leaves its menu to the rest", () => {
    const game = start();
    const uid = game.state.rogues[0]?.hand.find(
      (u) => game.state.cards[u]?.defId === "lockpicks",
    ) as number;
    expect(directOption(game.state, uid)?.id).toBe(`play:${uid}`);
    expect(cardMenuOptions(game.state, uid).map((o) => o.kind)).toEqual(["scrap"]);
  });
});

describe("the now box's buttons", () => {
  it("offers only Roll while a test waits", () => {
    const game = start();
    game.choose("spider", "pickLock:B1");
    expect(game.state.pending?.kind).toBe("test");
    const entries = panelEntries(game.state, "spider", BOTH);
    expect(entries.map((e) => (e.kind === "option" ? e.option.id : e.rogue))).toEqual(["roll"]);
  });

  it("offers a player nothing while a test of a rogue they don't hold waits", () => {
    const game = start();
    game.choose("spider", "pickLock:B1");
    // Lydia's player is offered only Lydia's options: none, during Spider's test.
    const state = game.snapshot();
    if (state.pending)
      state.pending.options = state.pending.options.filter((o) => o.player === "lydia");
    expect(panelEntries(state, "lydia", ["lydia"])).toEqual([]);
  });

  it("offers a player who holds both rogues the other one's hand", () => {
    const game = start();
    game.choose("spider", "pickLock:B1");
    expect(panelEntries(game.state, "lydia", BOTH)).toEqual([
      { kind: "option", option: game.state.pending?.options.find((o) => o.kind === "roll") },
      { kind: "view", rogue: "spider" },
    ]);
  });
});

describe("a rogue's own ability", () => {
  it("is chosen on Falo's sheet, then the card to discard is chosen on the card", () => {
    const game = new Game({ seed: 3, rogues: ["falo", "lydia"] });
    const lock = game.state.pending?.options.find((o) => o.kind === "pickLock");
    if (!lock) throw new Error("no lock to pick");
    game.choose("falo", lock.id);
    const ability = sheetOption(game.state, "falo");
    expect(ability?.id).toBe("rogueAbility:falo");
    if (!ability) return;
    game.choose("falo", ability.id);
    const uid = game.state.rogues[0]?.hand[0] as number;
    expect(directOption(game.state, uid)?.kind).toBe("choice");
    // The card is the answer, so the panel has no button for it.
    expect(panelEntries(game.state, "falo", ["falo", "lydia"])).toEqual([]);
    game.choose("falo", directOption(game.state, uid)?.id as string);
    expect(game.state.pending?.kind).toBe("test");
    expect(sheetOption(game.state, "falo")).toBeNull();
  });
});
