/**
 * Replays stay exact across engine changes. A spread of seeded games, played by
 * the bots, is fingerprinted at fixed command counts: the whole state but its
 * event log, so the cards' places, the RNG, the pending prompt and its option
 * ids. The fingerprints are a stored snapshot. A change to how the RNG is
 * consumed, to an option id or to a prompt changes them, which means command
 * logs recorded before the change (saves, online rooms, bug reports) no longer
 * rebuild the same game.
 *
 * Only a deliberate rule or content change may update the snapshot
 * (`vitest run -u`).
 */
import { describe, expect, it } from "vitest";
import { Game } from "./game.ts";
import {
  answer,
  exitBotChoice,
  fingerprint,
  newGame,
  pending,
  randomOption,
  randomSource,
  stateFingerprint,
} from "./testing.ts";

const TEAMS: string[][] = [
  ["spider", "lydia"],
  ["zara", "falo"],
  ["falo", "spider", "zara"],
  ["lydia", "zara", "falo", "spider"],
  ["zara"],
  ["whisper", "grav"],
];
const SEEDS = [3, 11, 19, 27, 42, 58, 77, 101];
const BOTS = ["random", "exit"] as const;
const EVERY = 20;
const MAX_STEPS = 20_000;

interface Played {
  commands: number;
  over: boolean;
  /** The command list's fingerprint: every choice the bot made, in order. */
  choices: string;
  /** The state's fingerprint after every `EVERY` commands. */
  states: string[];
  final: string;
}

function play(bot: (typeof BOTS)[number], rogues: string[], seed: number): Played {
  const game = new Game({ seed, rogues });
  const random = randomSource(seed);
  const states: string[] = [];
  for (let step = 0; step < MAX_STEPS && !game.over; step++) {
    const prompt = game.state.pending;
    if (!prompt) break;
    if (bot === "random") answer(game, randomOption(prompt, random), random);
    else answer(game, exitBotChoice(game, prompt));
    if (game.commands.length % EVERY === 0) states.push(stateFingerprint(game.state));
  }
  return {
    commands: game.commands.length,
    over: game.over,
    choices: fingerprint(game.commands),
    states,
    final: stateFingerprint(game.state),
  };
}

describe.each(BOTS)("replay baseline: %s bot", (bot) => {
  it.each(TEAMS.map((team) => [team.join(" + "), team] as const))("%s", (_name, team) => {
    const games = Object.fromEntries(SEEDS.map((seed) => [`seed ${seed}`, play(bot, team, seed)]));
    expect(games).toMatchSnapshot();
  });
});

describe("replay baseline: debug commands", () => {
  it("every debug change that moves a card", () => {
    const game = newGame();
    const states: string[] = [];
    const debug = (change: Parameters<Game["debug"]>[0]) => {
      game.debug(change);
      states.push(stateFingerprint(game.state));
    };
    // From the deck, then a card the deck has no more of: a new copy.
    debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    debug({ op: "discardCard", rogue: "spider", defId: "crowbar" });
    debug({ op: "discardCard", rogue: "lydia", defId: "lure" });
    debug({ op: "discardCard", rogue: "lydia", defId: "lure" });
    debug({ op: "discardCard", rogue: "lydia", defId: "lure" });
    // Back from the discard pile.
    debug({ op: "giveCard", rogue: "spider", defId: "crowbar" });
    debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    debug({ op: "spawnEnemy", defId: "varick", cell: "A2" });
    for (let i = 0; i < 8; i++) debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A2" });
    // Play on from there, so what the debug changes left behind is used.
    const random = randomSource(5);
    for (let step = 0; step < 400 && !game.over; step++) {
      const prompt = game.state.pending;
      if (!prompt) break;
      answer(game, randomOption(prompt, random), random);
      if (step % EVERY === 0) states.push(stateFingerprint(game.state));
    }
    expect({
      commands: game.commands.length,
      states,
      final: stateFingerprint(game.state),
    }).toMatchSnapshot();
  });
});

/** The search the bots rarely reach, played by hand. */
describe("replay baseline: searches", () => {
  it("Holding Cells takes an item from the deck and shuffles it", () => {
    const game = newGame();
    const states: string[] = [];
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.debug({ op: "reveal", cell: "C1" });
    game.choose("spider", "location:take");
    states.push(stateFingerprint(game.state));
    const take = pending(game).options.find((o) => o.label.startsWith("Take "));
    if (!take) throw new Error("no item to take");
    const deck = game.state.rogues[0]?.deck.length ?? 0;
    game.choose("spider", take.id);
    states.push(stateFingerprint(game.state));
    expect(game.state.rogues[0]?.deck).toHaveLength(deck - 1);
    expect(game.state.rogues[0]?.hand).toContain(Number(take.value));
    expect({ commands: game.commands.length, states }).toMatchSnapshot();
  });
});

/** The guards rooms bring in from outside the encounter deck, by hand: the bots seldom get as far as the Barracks. */
describe("replay baseline: set-aside guards", () => {
  it("a Patrol Route brings in one, and the Barracks two", () => {
    const game = newGame();
    const states: string[] = [];
    const guards = () =>
      game.state.enemies.filter((e) => e.defId === "imperial-guard").map((e) => e.location);
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D2" });
    game.debug({ op: "setLocks", cell: "D2", locks: 0 });
    game.choose("spider", "move:C2");
    states.push(stateFingerprint(game.state));
    expect(guards()).toEqual(["C2"]);
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.debug({ op: "reveal", cell: "D4" });
    game.choose("spider", "move:E4");
    states.push(stateFingerprint(game.state));
    expect(guards()).toEqual(["C2", "E4", "E4"]);
    expect({ commands: game.commands.length, states }).toMatchSnapshot();
  });
});
