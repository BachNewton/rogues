/**
 * Plays whole games across many seeds, with random choices and with a bot that
 * heads for the exit. This drives every card, location and enemy through the
 * real rules, and checks that games always finish, that every card is always in
 * exactly one zone, and that the logged moves account for where every card is.
 */
import { describe, expect, it } from "vitest";
import { cardStates } from "./cardStates.ts";
import { Game } from "./game.ts";
import { checkMoves, exitBotChoice, misplacedCard, randomOption, randomSource } from "./testing.ts";

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
/** The rogues each batch of games is played with, in seat order: a game has one to four. */
const TEAMS: string[][] = [
  ["falo"],
  ["spider", "lydia"],
  ["zara", "falo"],
  ["lydia", "zara", "spider"],
  ["zara", "spider", "falo", "lydia"],
];
const MAX_STEPS = 20_000;
/** The last seed the exit bot plays to find a game where a rogue escapes. */
const MAX_EXIT_SEED = 300;

/** Every card is in exactly one zone, and the moves logged so far lead there. */
function checkCards(game: Game, seed: number): void {
  const problem = misplacedCard(game.state) ?? checkMoves(game.state);
  if (problem) throw new Error(`seed ${seed}: ${problem}`);
}

function playRandomGame(seed: number, rogues: string[]): Game {
  const game = new Game({ seed, rogues });
  const random = randomSource(seed);
  for (let step = 0; step < MAX_STEPS && !game.over; step++) {
    const prompt = game.state.pending;
    if (!prompt) break;
    const option = randomOption(prompt, random);
    game.choose(option.player, option.id);

    if (step % 25 === 0) {
      checkCards(game, seed);
      for (const rogue of game.state.rogues) {
        expect(rogue.health).toBeLessThanOrEqual(rogue.maxHealth);
        expect(rogue.gear).toBeGreaterThanOrEqual(0);
      }
      for (const location of game.state.locations) expect(location.locks).toBeGreaterThanOrEqual(0);
    }

    if (step % 5 === 0) {
      for (const rogue of game.state.rogues) {
        for (const card of cardStates(game.state, rogue.id)) {
          if (!card.plain || !card.detail) {
            throw new Error(
              `seed ${seed}: card ${card.uid} has no wording: ${JSON.stringify(card)}`,
            );
          }
          if (card.status === "blocked" && card.reason.kind === "conditionNotMet") {
            if (card.plain === "Can't be played right now") {
              throw new Error(`seed ${seed}: card ${card.uid} fell back to the generic reason`);
            }
          }
        }
      }
    }
  }
  checkCards(game, seed);
  return game;
}

describe.each(TEAMS.map((team) => [team.join(" + "), team] as const))(
  "full games: %s",
  (_, rogues) => {
    it.each(SEEDS)("seed %i plays to the end", (seed) => {
      const game = playRandomGame(seed, rogues);
      expect(game.over).toBe(true);
      const result = game.state.result;
      expect(result).not.toBeNull();
      expect((result?.escaped.length ?? 0) + (result?.dead.length ?? 0)).toBe(rogues.length);
    });

    it("replays a full game exactly from its commands", () => {
      const game = playRandomGame(4242, rogues);
      const replayed = Game.replay(game.setup, game.commands);
      expect(replayed.snapshot()).toEqual(game.snapshot());
    });

    it("a bot heading for the exit can escape", () => {
      const results = SEEDS.map((seed) => playToExit(seed, rogues));
      for (const game of results) expect(game.over).toBe(true);
      // Not a balance measure: this bot walks into Varick at the Front Office and
      // usually dies there. It only shows the exit is reachable through real play.
      // Alone, a rogue escapes in only a few games in a hundred, so past SEEDS
      // the bot plays on until one escapes.
      const escaped = (game: Game) => (game.state.result?.escaped.length ?? 0) > 0;
      let any = results.some(escaped);
      for (let seed = SEEDS.length + 1; !any && seed <= MAX_EXIT_SEED; seed++) {
        any = escaped(playToExit(seed, rogues));
      }
      expect(any).toBe(true);
    });
  },
);

function playToExit(seed: number, rogues: string[]): Game {
  const game = new Game({ seed, rogues });
  for (let step = 0; step < MAX_STEPS && !game.over; step++) {
    const prompt = game.state.pending;
    if (!prompt) break;
    const option = exitBotChoice(game, prompt);
    game.choose(option.player, option.id);
  }
  checkCards(game, seed);
  return game;
}
