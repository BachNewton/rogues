import { backOut, Game, type GameState, type RogueId } from "@rogues/engine";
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

/** Puts one of the "now" box's example games in the store, played through `link`. */
function play(name: string, link: GameLink): Game {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const { game } = runExample(example);
  setGameLink(link);
  showGame(game, null);
  return game;
}

afterEach(() => setGameLink(null));

describe("backing out of an action still being built up to, in the store", () => {
  it("drops the choice that started the test and the boost since, and tells the room to cut its log", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    expect(useGame.getState().held).toMatchObject({ rogue: "spider" });
    useGame.getState().backOut();
    expect(link.cuts).toEqual([{ keep: n - 2, n }]);
    expect(useGame.getState().game.commands).toHaveLength(n - 2);
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("is only for a player holding the testing rogue: a teammate can't back out of it", () => {
    const link = fakeLink(["lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    expect(useGame.getState().held).toMatchObject({ rogue: "spider" });
    useGame.getState().backOut();
    expect(link.cuts).toEqual([]);
    expect(useGame.getState().game.commands).toHaveLength(n);
  });

  it("gives back what was held in motion, not as a cut, and holds nothing after", () => {
    play("test-held", fakeLink(["spider"]));
    const { transition } = useGame.getState();
    useGame.getState().backOut();
    const after = useGame.getState();
    expect(after.held).toBeNull();
    expect(after.transition?.n).not.toBe(transition?.n);
    expect(after.transition?.plan.beats[0]?.motions.map((m) => m.kind)).toEqual([
      "card",
      "tally",
      "tally",
    ]);
  });

  it("shows a partner the same: what the action holds, and all of it coming back", () => {
    const game = play("test-held", fakeLink(["lydia"]));
    expect(useGame.getState().held).toMatchObject({ rogue: "spider", actions: 1, gear: 1 });
    // The room cut its log, and this client rebuilt its game from what is left.
    const out = backOut(game);
    const rebuilt = Game.replay(game.setup, game.commands.slice(0, -(out?.commands ?? 0)));
    showGame(rebuilt, null);
    expect(useGame.getState().held).toBeNull();
    expect(useGame.getState().transition?.plan.beats[0]?.motions[0]?.kind).toBe("card");
  });

  it("undo still drops one command", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    useGame.getState().undo();
    expect(link.cuts).toEqual([{ keep: n - 1, n }]);
  });
});
