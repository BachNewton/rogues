import { backOut, type Command, Game, type GameState, type RogueId } from "@rogues/engine";
import type { Place } from "@rogues/server/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { stepKind } from "./steps.ts";
import {
  type GameLink,
  moveOnTo,
  setGameLink,
  showCommand,
  showGame,
  showGameAt,
  useGame,
} from "./store.ts";

/** A room's link that records what it was told, holding `seats`. */
function fakeLink(
  seats: RogueId[],
): GameLink & { cuts: { keep: number; n: number }[]; places: Place[] } {
  const cuts: { keep: number; n: number }[] = [];
  const places: Place[] = [];
  return {
    cuts,
    places,
    ready: () => true,
    movedOn: (place) => places.push(place),
    sent() {},
    undone(game: Game, was: Game) {
      cuts.push({ keep: game.commands.length, n: was.commands.length });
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

/** A command of someone else's arriving from the room. */
function arrive(command: Command): void {
  const { game } = useGame.getState();
  const from = game.state.log.length;
  game.record = true;
  game.submit(command);
  showCommand(game, from);
}
const choose = (player: RogueId, option: string): Command => ({ type: "choose", player, option });

/** The "now" box's example as it stands before its last command, through `link`; that command is returned. */
function beforeLast(name: string, link: GameLink): Command {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const { step: _step, ...rest } = example;
  const last = runExample(rest).game.commands.at(-1);
  if (!last) throw new Error("No command");
  const { game } = runExample({ ...rest, steps: rest.steps.slice(0, -1) });
  setGameLink(link);
  showGame(game, null);
  return last;
}

/** What is on screen: the step's kind, or the prompt's when there is none. */
const showing = () => {
  const { step, state } = useGame.getState();
  return step ? stepKind(step.events) : state.pending?.kind;
};

describe("the place every player in a room shares", () => {
  /** The last turn of a round ending, as seen by a player holding `seats`: Spider draws first, then Lydia. */
  function round(seats: RogueId[]) {
    const link = fakeLink(seats);
    arrive(beforeLast("step-encounter", link));
    expect(showing()).toBe("noMove");
    return link;
  }
  /** Runs the clock through every step that passes, and long past. */
  const passTime = () => vi.advanceTimersByTime(600_000);

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("goes on by itself to the first step that waits, on every screen, and no clock moves it past", () => {
    for (const seats of [["spider"], ["lydia"], []]) {
      round(seats);
      passTime();
      expect(showing()).toBe("encounter");
      expect(useGame.getState().step).toMatchObject({ hold: true, leader: "spider" });
    }
  });

  it("is moved by its leader's press, which the room is told of", () => {
    const link = round(["spider"]);
    passTime();
    const { n } = useGame.getState().step ?? {};
    useGame.getState().acknowledge();
    expect(useGame.getState().step?.n).not.toBe(n);
    // Past the enemies' two phases, the Alarm and the first encounter.
    const command = useGame.getState().game.commands.length - 1;
    expect(link.places).toEqual([{ n: command, step: 4 }]);
    // The next is Lydia's to lead: Spider's player can do nothing about it.
    passTime();
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "lydia" });
    useGame.getState().acknowledge();
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "lydia" });
    expect(link.places).toHaveLength(1);
  });

  it("isn't moved by anyone's press while it passes on a timer, so none can land on what comes next", () => {
    const link = round(["spider", "lydia"]);
    for (let each = useGame.getState().step; each && !each.hold; each = useGame.getState().step) {
      useGame.getState().acknowledge();
      expect(useGame.getState().step).toBe(each);
      useGame.getState().advance();
    }
    // One that comes just too late, as the step that waits appears, only settles its motion.
    const waiting = useGame.getState().step;
    expect(waiting?.hold).toBe(true);
    useGame.getState().acknowledge();
    expect(useGame.getState().step).toBe(waiting);
    expect(link.places).toEqual([]);
  });

  it("isn't moved by anyone else's press", () => {
    const link = round(["lydia"]);
    passTime();
    const waiting = useGame.getState().step;
    useGame.getState().acknowledge();
    expect(useGame.getState().step).toBe(waiting);
    expect(link.places).toEqual([]);
  });

  it("moves with the leader's press as it arrives, from wherever this screen had got to, and never back", () => {
    round(["lydia"]);
    const command = useGame.getState().game.commands.length - 1;
    // Still at the first step: the leader has been through more than this screen has.
    moveOnTo({ n: command, step: 4 });
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "lydia" });
    const { step } = useGame.getState();
    moveOnTo({ n: command, step: 2 });
    moveOnTo({ n: command - 1, step: 9 });
    expect(useGame.getState().step).toBe(step);
  });

  it("goes past all of it with the next command, which could only be made from there", () => {
    round(["lydia"]);
    arrive(choose("spider", "draw"));
    expect(showing()).toBe("action");
    expect(useGame.getState().state.log).toHaveLength(useGame.getState().game.state.log.length);
  });

  it("is where a game is shown when a player joins, or comes back: at the step still waiting, or as it stands", () => {
    round(["lydia"]);
    const { game } = useGame.getState();
    const command = game.commands.length - 1;
    const rebuilt = () => Game.replay(game.setup, game.commands);
    // Nobody has moved on yet: what passed by itself isn't gone through again.
    showGameAt(rebuilt(), { n: command, step: 0 });
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "spider" });
    showGameAt(rebuilt(), { n: command, step: 4 });
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "lydia" });
    showGameAt(rebuilt(), { n: command, step: 5 });
    expect(showing()).toBe("action");
    showGameAt(rebuilt(), { n: command + 1, step: 0 });
    expect(showing()).toBe("action");
  });
});

describe("what rests, in the store", () => {
  it("is there at once on every screen, and the mover's player can act: Sudden Portcullis", () => {
    for (const seats of [["spider"], ["lydia"]]) {
      arrive(beforeLast("rest-reveal-locks", fakeLink(seats)));
      expect(showing()).toBe("action");
      expect(useGame.getState().rest).not.toBeNull();
      expect(useGame.getState().state.pending?.options.length).toBe(
        seats.includes("spider") ? useGame.getState().game.state.pending?.options.length : 0,
      );
    }
  });

  it("isn't an ally's result just before my turn, which passes by itself: Sprained Ankle", () => {
    arrive(beforeLast("result-before-turn", fakeLink(["lydia"])));
    expect(showing()).toBe("roll");
    useGame.getState().advance();
    expect(showing()).toBe("result");
    expect(useGame.getState().step).toMatchObject({ hold: false });
    useGame.getState().advance();
    expect(showing()).toBe("action");
    expect(useGame.getState().state.activeRogue).toBe("lydia");
    expect(useGame.getState().rest).toBeNull();
  });

  it("is still there after a debug change, an undo of what came next, and a game rebuilt", () => {
    arrive(beforeLast("rest-reveal-locks", fakeLink(["spider"])));
    const rests = () => useGame.getState().rest?.events.map((e) => e.type);
    const told = rests();
    useGame.getState().debug({ op: "setGear", rogue: "spider", value: 9 });
    expect(rests()).toEqual(told);
    useGame.getState().undo();
    expect(rests()).toEqual(told);
    const { game } = useGame.getState();
    showGameAt(Game.replay(game.setup, game.commands), { n: game.commands.length, step: 0 });
    expect(rests()).toEqual(told);
  });
});

describe("the opening hands, each player's own", () => {
  /** An opening whose cards to replace Spider's player has marked. */
  function replaces(seats: RogueId[]) {
    const link = fakeLink(seats);
    arrive(beforeLast("step-hand-replaced", link));
    return link;
  }

  it("rests a new hand for a player with no other to settle, and says nothing of it to the others", () => {
    replaces(["spider"]);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().rest).toMatchObject({ leader: "spider" });
    replaces(["lydia"]);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().rest).toBeNull();
    expect(showing()).toBe("mulligan");
  });

  it("waits for a player with another hand to settle, which moves nobody else", () => {
    const link = replaces(["spider", "lydia"]);
    expect(showing()).toBe("handReplaced");
    useGame.getState().advance();
    expect(showing()).toBe("mulligan");
    expect(link.places).toEqual([]);
  });

  it("stays while another player settles theirs", () => {
    replaces(["spider"]);
    const { rest } = useGame.getState();
    arrive(choose("lydia", "replace"));
    expect(showing()).toBe("action");
    expect(useGame.getState().rest).toBe(rest);
  });
});
