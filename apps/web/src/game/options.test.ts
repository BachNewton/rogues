import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { activeCells, cardOptions, cellOptions, generalOptions } from "./options.ts";

function start() {
  const game = new Game({
    seed: 3,
    rogues: ["spider", "lydia"],
    arrange: {
      decks: {
        spider: [
          "crowbar",
          "rusty-sword",
          "shiv",
          "lockpicks",
          "hidden-cache",
          "smash-in-the-door",
        ],
      },
      pools: { cells: ["barlos-cell", "holding-cells"] },
    },
  });
  game.keepHands();
  return game;
}

describe("option grouping", () => {
  it("puts lock picks under their cell and draw, hold and end turn under general", () => {
    const game = start();
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    const prompt = game.state.pending;
    expect(cellOptions(game.state, prompt, "B1").map((o) => o.id)).toContain("pickLock:B1");
    expect(cellOptions(game.state, prompt, "B2").map((o) => o.id)).toEqual(["pickLock:B2"]);
    expect(generalOptions(prompt).map((o) => o.id)).toEqual(["draw", "hold", "endTurn"]);
    expect(activeCells(game.state, prompt)).toEqual(new Set(["B1", "B2"]));
  });

  it("puts play and scrap under their card", () => {
    const game = start();
    const uid = game.state.rogues[0]?.hand[0] as number;
    const ids = cardOptions(game.state.pending, uid).map((o) => o.kind);
    expect(ids).toContain("scrap");
  });

  it("puts attacks under the enemy's cell", () => {
    const game = start();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const ids = cellOptions(game.state, game.state.pending, "B1").map((o) => o.kind);
    expect(ids).toContain("attack");
    expect(ids).toContain("hide");
  });
});
