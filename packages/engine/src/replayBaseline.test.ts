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
  endTurn,
  exitBotChoice,
  fingerprint,
  newGame,
  optionIds,
  passWindows,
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

/** The searches the bots rarely reach, played by hand. */
describe("replay baseline: searches", () => {
  const defIds = (game: Game, pile: number[]) => pile.map((uid) => game.state.cards[uid]?.defId);

  it("Barracks takes its guards from the encounter deck and the discard pile", () => {
    const game = newGame({
      encounters: [
        "heightened-security",
        "heightened-security",
        "raise-the-alarm",
        "raise-the-alarm",
        "raise-the-alarm",
      ],
    });
    const states: string[] = [];
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    // The rogues kill both guards, so two of the three are in the discard pile.
    for (let step = 0; step < 40 && game.state.enemies.length > 0; step++) {
      passWindows(game);
      const player = game.state.activeRogue as string;
      const attack = optionIds(game, player).find((id) => id.startsWith("attack:"));
      if (!attack) {
        endTurn(game);
        continue;
      }
      game.debug({ op: "forceDice", values: [6, 6] });
      game.choose(player, attack);
      passWindows(game);
      states.push(stateFingerprint(game.state));
    }
    const guards = (pile: number[]) =>
      defIds(game, pile).filter((id) => id === "imperial-guard").length;
    expect(guards(game.state.encounterDeck)).toBe(1);
    expect(guards(game.state.encounterDiscard)).toBe(2);

    // Whoever is up may have spent their last action on the second guard.
    if (optionIds(game).length === 1) endTurn(game);
    const player = game.state.activeRogue as string;
    game.debug({ op: "placeRogue", rogue: player, cell: "D4" });
    game.debug({ op: "reveal", cell: "D4" });
    game.choose(player, "move:E4");
    states.push(stateFingerprint(game.state));
    expect(game.state.enemies.map((e) => [e.defId, e.location])).toEqual([
      ["imperial-guard", "E4"],
      ["imperial-guard", "E4"],
    ]);
    expect(guards(game.state.encounterDeck)).toBe(0);
    expect(guards(game.state.encounterDiscard)).toBe(1);
    expect({ commands: game.commands.length, states }).toMatchSnapshot();
  });

  it("Holding Cells' deal takes an item from the deck and shuffles it", () => {
    const game = newGame();
    const states: string[] = [];
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.debug({ op: "reveal", cell: "C1" });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "location:deal");
    passWindows(game);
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
