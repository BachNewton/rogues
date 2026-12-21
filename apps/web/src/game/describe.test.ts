import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { viewedRogue } from "./describe.ts";

/** A game on Spider's turn, past the start-of-round window. */
function spidersTurn(): Game {
  const game = new Game({ seed: 3, rogues: ["spider", "lydia"] });
  while (game.state.pending?.kind !== "action") {
    const pass = game.state.pending?.options.find((o) => o.kind === "pass");
    if (!pass) throw new Error("expected a window to pass");
    game.choose(pass.player, pass.id);
  }
  return game;
}

describe("the rogue on screen", () => {
  it("is the active rogue in a local game", () => {
    expect(viewedRogue(spidersTurn().state, null)?.id).toBe("spider");
  });

  it("is always the seat's rogue online, whoever's turn it is", () => {
    const { state } = spidersTurn();
    expect(viewedRogue(state, null, "lydia")?.id).toBe("lydia");
    expect(viewedRogue(state, "spider", "lydia")?.id).toBe("lydia");
  });

  it("follows the game for a player who is watching", () => {
    expect(viewedRogue(spidersTurn().state, null, null)?.id).toBe("spider");
  });
});
