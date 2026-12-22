import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  bandRing,
  cardMenuOptions,
  directOption,
  dropZonesFor,
  panelEntries,
  sameCursor,
  sheetOption,
} from "./menuModel.ts";

function start() {
  const game = new Game({
    seed: 3,
    rogues: ["spider", "lydia"],
    arrange: {
      decks: { spider: ["lockpicks", "crowbar", "rusty-sword", "shiv", "hidden-cache"] },
      pools: { cells: ["barlos-cell", "holding-cells"] },
    },
  });
  game.keepHands();
  return game;
}

const BOTH = ["spider", "lydia"];

describe("acting on cards", () => {
  it("plays a ready card on click, and leaves its menu nothing more to offer", () => {
    const game = start();
    const uid = game.state.rogues[0]?.hand.find(
      (u) => game.state.cards[u]?.defId === "lockpicks",
    ) as number;
    expect(directOption(game.state, uid)?.id).toBe(`play:${uid}`);
    expect(cardMenuOptions(game.state, uid)).toEqual([]);
  });
});

describe("dragging a card", () => {
  const card = (game: Game, rogue: number, defId: string) =>
    game.state.rogues[rogue]?.hand.find((u) => game.state.cards[u]?.defId === defId) as number;

  it("takes a ready item into play, or onto the discard pile to scrap it", () => {
    const game = start();
    expect(dropZonesFor(game.state, card(game, 0, "lockpicks"))).toEqual(["table", "discard"]);
  });

  it("can still scrap a card that can't be played", () => {
    const game = start();
    game.debug({ op: "setGear", rogue: "spider", value: 0 });
    expect(dropZonesFor(game.state, card(game, 0, "lockpicks"))).toEqual(["discard"]);
  });

  it("has nowhere to take a card off its rogue's turn", () => {
    const game = start();
    const uid = game.state.rogues[1]?.hand[0] as number;
    expect(dropZonesFor(game.state, uid)).toEqual([]);
  });
});

describe("the band, for the cursor", () => {
  it("runs left to right as it's drawn: discard pile, cards in play, hand, deck, Look", () => {
    const game = start();
    const spider = game.state.rogues[0] ?? null;
    const uid = spider?.hand.find((u) => game.state.cards[u]?.defId === "lockpicks") as number;
    game.choose("spider", `play:${uid}`);
    const now = game.state.rogues[0] ?? null;
    const ring = bandRing(game.state, now, true);
    expect(ring.map((c) => c.zone)).toEqual([
      "pile",
      "table",
      ...(now?.hand ?? []).map(() => "hand"),
      "pile",
      "look",
    ]);
    expect(ring[0]).toEqual({ zone: "pile", pile: "discard" });
    expect(ring.at(-2)).toEqual({ zone: "pile", pile: "deck" });
  });

  it("has no Look tab for a deck that isn't the player's to look through", () => {
    const game = start();
    const ring = bandRing(game.state, game.state.rogues[0] ?? null, false);
    expect(ring.some((c) => c.zone === "look")).toBe(false);
  });

  it("tells two cursors on the same thing from two on different things", () => {
    expect(sameCursor({ zone: "hand", index: 1 }, { zone: "hand", index: 1 })).toBe(true);
    expect(sameCursor({ zone: "hand", index: 1 }, { zone: "table", index: 1 })).toBe(false);
    expect(sameCursor({ zone: "pile", pile: "deck" }, { zone: "pile", pile: "discard" })).toBe(
      false,
    );
    expect(sameCursor({ zone: "look" }, { zone: "look" })).toBe(true);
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
    game.keepHands();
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
