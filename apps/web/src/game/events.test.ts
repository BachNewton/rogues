import { Game, type GameEvent } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { describeEvent } from "./events.ts";

/** The lines for the events a debug change logs. */
function linesFor(game: Game, act: () => void): (string | null)[] {
  const from = game.state.log.length;
  act();
  return game.state.log.slice(from).map((e) => describeEvent(game.state, e));
}

describe("log lines", () => {
  it("says an enemy appeared, from the move that put it on the map", () => {
    const game = new Game({ seed: 3, rogues: ["spider", "lydia"] });
    game.keepHands();
    const lines = linesFor(game, () =>
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
    );
    expect(lines).toEqual(["Imperial Guard appeared at Cell Block A"]);
  });

  it("says nothing for a card's other moves: the opening deal, draws and discards", () => {
    const game = new Game({ seed: 3, rogues: ["spider", "lydia"] });
    game.keepHands();
    const moves = game.state.log.filter(
      (e): e is Extract<GameEvent, { type: "cardMoved" }> => e.type === "cardMoved",
    );
    expect(moves.length).toBeGreaterThanOrEqual(10);
    expect(moves.map((e) => describeEvent(game.state, e)).every((line) => line === null)).toBe(
      true,
    );
    expect(game.state.log.filter((e) => e.type === "shuffled")).toHaveLength(3);
    expect(describeEvent(game.state, { type: "shuffled", zone: { kind: "encounterDeck" } })).toBe(
      null,
    );
  });
});
