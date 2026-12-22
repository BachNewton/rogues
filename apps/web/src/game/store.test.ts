import { backOut, type Command, Game, type GameState, type RogueId } from "@rogues/engine";
import { afterEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { type GameLink, setGameLink, showCommand, showGame, useGame } from "./store.ts";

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

  it("is over once the dice are thrown: while they land, and after, nothing is held and Back does nothing", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-held", link);
    const roll = useGame.getState().state.pending?.options.find((o) => o.kind === "roll");
    if (!roll) throw new Error("No roll");
    useGame.getState().choose(roll);
    const n = game.commands.length;
    const landing = useGame.getState();
    expect(landing.step?.events.map((e) => e.type)).toEqual(["rolled"]);
    // What was held is spent with the dice, once: the steps after have none of it.
    const kinds = () =>
      useGame.getState().transition?.plan.beats.flatMap((b) => b.motions.map((m) => m.kind)) ?? [];
    expect(kinds()).toEqual(["card", "tally", "tally", "dice", "outcome"]);
    for (;;) {
      expect(useGame.getState().held).toBeNull();
      useGame.getState().backOut();
      expect(useGame.getState().game.commands).toHaveLength(n);
      if (!useGame.getState().step) break;
      useGame.getState().advance();
      expect(kinds()).not.toContain("tally");
    }
    expect(link.cuts).toEqual([]);
  });

  it("undo still drops one command", () => {
    const link = fakeLink(["spider", "lydia"]);
    const game = play("test-boosted", link);
    const n = game.commands.length;
    useGame.getState().undo();
    expect(link.cuts).toEqual([{ keep: n - 1, n }]);
  });
});

describe("what a player has yet to see, when the game is rebuilt from the room's log", () => {
  /** A command of a partner's arriving from the room. */
  function arrive(command: Command): void {
    const { game } = useGame.getState();
    const from = game.state.log.length;
    game.record = true;
    game.submit(command);
    showCommand(game, from);
  }
  const choose = (option: string): Command => ({ type: "choose", player: "spider", option });

  /** Lydia's player still reading what Spider revealed: a guard, in the room he walked into. */
  function reading(): void {
    const example = findExample("Now", "step-reveal-guard");
    if (!example) throw new Error("No example step-reveal-guard");
    const { step: _step, ...rest } = example;
    const { game } = runExample({ ...rest, steps: rest.steps.slice(0, -1) });
    const move = runExample({ ...rest }).game.commands.at(-1);
    if (!move) throw new Error("No move");
    setGameLink(fakeLink(["lydia"]));
    showGame(game, null);
    arrive(move);
    expect(useGame.getState().step).toMatchObject({ hold: true });
  }
  /** Rebuilt from a log of these commands, as a client does when the room's differs from its own. */
  function rebuild(commands: readonly Command[]): void {
    showGame(Game.replay(useGame.getState().game.setup, commands), null);
  }
  const attack = () => {
    const option = useGame.getState().game.state.pending?.options.find((o) => o.kind === "attack");
    if (!option) throw new Error("No attack");
    return choose(option.id);
  };

  it("stays when a partner backs out: the reveal is still theirs to read, then the turn as it was", () => {
    reading();
    const { step, transition } = useGame.getState();
    arrive(attack());
    const { game } = useGame.getState();
    expect(game.state.pending?.kind).toBe("test");
    rebuild(game.commands.slice(0, -(backOut(game)?.commands ?? 0)));
    // The same step, not shown over again.
    expect(useGame.getState().step).toBe(step);
    expect(useGame.getState().transition).toBe(transition);
    useGame.getState().advance();
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.pending?.kind).toBe("action");
    expect(useGame.getState().held).toBeNull();
  });

  it("stays when the partner attacks again: what the roll asks waits behind it", () => {
    reading();
    const again = attack();
    arrive(again);
    const { game } = useGame.getState();
    rebuild(game.commands.slice(0, -1));
    arrive(again);
    arrive(choose("roll"));
    expect(useGame.getState().step?.events.some((e) => e.type === "revealed")).toBe(true);
  });

  it("keeps a roll still landing, once and not over again, when the partner backs out of what they chose next", () => {
    reading();
    useGame.getState().advance();
    arrive(attack());
    arrive(choose("roll"));
    const { step, transition } = useGame.getState();
    expect(step?.events.map((e) => e.type)).toEqual(["rolled"]);
    arrive(attack());
    const { game } = useGame.getState();
    expect(game.state.pending?.kind).toBe("test");
    rebuild(game.commands.slice(0, -(backOut(game)?.commands ?? 0)));
    expect(useGame.getState().step).toBe(step);
    expect(useGame.getState().transition).toBe(transition);
    const seen: string[] = [];
    while (useGame.getState().step) {
      seen.push(...(useGame.getState().step?.events.map((e) => e.type) ?? []));
      useGame.getState().advance();
    }
    expect(seen.filter((type) => type === "rolled")).toHaveLength(1);
    expect(useGame.getState().state.pending?.kind).toBe("action");
    expect(useGame.getState().held).toBeNull();
  });

  it("stays when a lost connection comes back, with what was missed shown as it stands behind it", () => {
    reading();
    const { step, game } = useGame.getState();
    rebuild([...game.commands, attack()]);
    expect(useGame.getState().step).toBe(step);
    useGame.getState().advance();
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.pending?.kind).toBe("test");
    expect(useGame.getState().transition).toBeNull();
  });

  it("goes when what it tells of was undone", () => {
    reading();
    const { game } = useGame.getState();
    rebuild(game.commands.slice(0, -1));
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.log).toHaveLength(useGame.getState().game.state.log.length);
  });

  it("goes with a new game", () => {
    reading();
    const { setup } = useGame.getState().game;
    showGame(new Game({ ...setup, seed: setup.seed + 1 }), null);
    expect(useGame.getState().step).toBeNull();
  });
});
