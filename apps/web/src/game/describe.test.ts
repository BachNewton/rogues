import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { canView, type Viewer, viewedRogue } from "./describe.ts";

/** A game on Spider's turn, past the start-of-round window. */
function spidersTurn(): Game {
  const game = new Game({ seed: 3, rogues: ["spider", "lydia"] });
  game.keepHands();
  while (game.state.pending?.kind !== "action") {
    const pass = game.state.pending?.options.find((o) => o.kind === "pass");
    if (!pass) throw new Error("expected a window to pass");
    game.choose(pass.player, pass.id);
  }
  return game;
}

/** Spider's turn, with Spider testing to pick a lock. */
function spidersTest(): Game {
  const game = spidersTurn();
  game.choose("spider", "pickLock:B1");
  if (game.state.pending?.kind !== "test") throw new Error("expected a test");
  return game;
}

function viewer(held: string[], rest: Partial<Viewer> = {}): Viewer {
  return { held, picked: null, last: null, ...rest };
}

describe("the rogue on screen", () => {
  it("is the active rogue for a player who holds every rogue", () => {
    const { state } = spidersTurn();
    expect(viewedRogue(state, viewer(["spider", "lydia"]))?.id).toBe("spider");
    expect(viewedRogue(state, viewer(["spider", "lydia"], { last: "lydia" }))?.id).toBe("spider");
  });

  it("is always a rogue the player holds, whoever's turn it is", () => {
    const { state } = spidersTurn();
    expect(viewedRogue(state, viewer(["lydia"]))?.id).toBe("lydia");
    expect(viewedRogue(state, viewer(["lydia"], { picked: "spider" }))?.id).toBe("lydia");
    expect(viewedRogue(state, viewer(["lydia"], { last: "spider" }))?.id).toBe("lydia");
  });

  it("is the one a test asks, of those the player holds", () => {
    const { state } = spidersTest();
    expect(viewedRogue(state, viewer(["spider", "lydia"], { last: "lydia" }))?.id).toBe("spider");
    expect(viewedRogue(state, viewer(["lydia"]))?.id).toBe("lydia");
  });

  it("stays on the one shown last while nothing asks or acts for the player", () => {
    const game = new Game({ seed: 3, rogues: ["spider", "lydia", "zara", "falo"] });
    game.keepHands();
    while (game.state.pending?.kind !== "action") {
      const pass = game.state.pending?.options.find((o) => o.kind === "pass");
      if (!pass) throw new Error("expected a window to pass");
      game.choose(pass.player, pass.id);
    }
    // Spider acts; the player holds the two after Lydia.
    const held = ["zara", "falo"];
    expect(viewedRogue(game.state, viewer(held, { last: "falo" }))?.id).toBe("falo");
    expect(viewedRogue(game.state, viewer(held))?.id).toBe("zara");
  });

  it("is one the player picked, of those they hold, while nothing else is asked", () => {
    const turn = spidersTurn().state;
    const both = ["spider", "lydia"];
    expect(viewedRogue(turn, viewer(both, { picked: "lydia" }))?.id).toBe("lydia");
    expect(canView(turn, both, "lydia")).toBe(true);
    expect(canView(turn, ["spider"], "lydia")).toBe(false);
    // A test asks only its tester: no other rogue can come on screen until it's answered.
    const test = spidersTest().state;
    expect(canView(test, both, "lydia")).toBe(false);
    expect(viewedRogue(test, viewer(both, { picked: "lydia" }))?.id).toBe("spider");
  });

  it("follows the game for a player who holds no rogue", () => {
    expect(viewedRogue(spidersTurn().state, viewer([]))?.id).toBe("spider");
    expect(viewedRogue(spidersTurn().state, viewer([], { picked: "lydia" }))?.id).toBe("spider");
    expect(viewedRogue(spidersTest().state, viewer([], { last: "lydia" }))?.id).toBe("spider");
  });
});
