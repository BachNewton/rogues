import type { Game, GameState, RogueId } from "@rogues/engine";
import { afterEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { type GameLink, setGameLink, showGame, useGame } from "./store.ts";

/** A room's link that records what it was told, holding `seats`. */
function fakeLink(seats: RogueId[]): GameLink & { cuts: { keep: number; n: number }[] } {
  const cuts: { keep: number; n: number }[] = [];
  return {
    cuts,
    ready: () => true,
    sent() {},
    undone(game: Game, n: number) {
      cuts.push({ keep: game.commands.length, n });
    },
    replaced() {},
    leave() {},
    seats: (state: GameState) => state.rogues.map((r) => r.id).filter((id) => seats.includes(id)),
  };
}

/** Puts a Resolution panel example's game in the store, played through `link`. */
function play(name: string, link: GameLink): Game {
  const example = findExample("ResolutionPanel", name);
  if (!example) throw new Error(`No example ${name}`);
  const { game } = runExample(example);
  setGameLink(link);
  showGame(game, null);
  return game;
}

afterEach(() => setGameLink(null));

describe("backing out of a test, in the store", () => {
  it("drops the choice that started the test and the boost since, and tells the room to cut its log", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    expect(useGame.getState().canBackOut).toBe(true);
    useGame.getState().backOut();
    expect(link.cuts).toEqual([{ keep: n - 2, n }]);
    expect(useGame.getState().game.commands).toHaveLength(n - 2);
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("is only for a player holding the testing rogue: a teammate can't back out of it", () => {
    const link = fakeLink(["lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    expect(useGame.getState().canBackOut).toBe(false);
    useGame.getState().backOut();
    expect(link.cuts).toEqual([]);
    expect(useGame.getState().game.commands).toHaveLength(n);
  });

  it("undo still drops one command", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    useGame.getState().undo();
    expect(link.cuts).toEqual([{ keep: n - 1, n }]);
  });
});
