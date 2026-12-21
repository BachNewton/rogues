/**
 * Plays whole games across many seeds, with random choices and with a bot that
 * heads for the exit. This drives every card, location and enemy through the
 * real rules, and checks that games always finish and never lose or duplicate a
 * card.
 */
import { describe, expect, it } from "vitest";
import { cardStates } from "./cardStates.ts";
import { distancesFrom, getLocation } from "./engine/state.ts";
import { Game } from "./game.ts";
import { nextRandom } from "./random.ts";
import { cardZones, randomOption } from "./testing.ts";
import type { Option, Prompt } from "./types.ts";

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
/** The rogues each batch of games is played with, in seat order. */
const TEAMS: [string, string][] = [
  ["spider", "lydia"],
  ["zara", "falo"],
];
const MAX_STEPS = 20_000;

function randomSource(seed: number): () => number {
  let state = seed * 7919;
  return () => {
    const [value, next] = nextRandom(state);
    state = next;
    return value;
  };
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
      const zones = cardZones(game.state);
      for (const card of game.state.cards) {
        const where = zones.get(card.uid) ?? [];
        if (where.length !== 1) {
          throw new Error(
            `seed ${seed}: card ${card.uid} (${card.defId}) is in ${where.join(", ") || "no zone"}`,
          );
        }
      }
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
  return game;
}

describe.each(TEAMS)("random full games: %s + %s", (...rogues) => {
  it.each(SEEDS)("seed %i plays to the end", (seed) => {
    const game = playRandomGame(seed, rogues);
    expect(game.over).toBe(true);
    const result = game.state.result;
    expect(result).not.toBeNull();
    expect((result?.escaped.length ?? 0) + (result?.dead.length ?? 0)).toBe(2);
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
    expect(results.some((g) => (g.state.result?.escaped.length ?? 0) > 0)).toBe(true);
  });
});

/**
 * A simple bot: plays every reaction and boost, rolls once it has none left, says
 * yes to every question, attacks enemies in its way, picks the locks between it
 * and the exit, and moves toward it.
 */
function exitBotChoice(game: Game, prompt: Prompt): Option {
  const options = prompt.options;
  const first = (pred: (o: Option) => boolean) => options.find(pred);
  if (prompt.kind !== "action") {
    return (
      first((o) => o.kind !== "pass" && o.kind !== "roll" && o.value !== "no") ??
      first((o) => o.kind === "roll") ??
      (options[0] as Option)
    );
  }
  const state = game.state;
  const toExit = distancesFrom(state, "A4");
  const dist = (cell: string | undefined) => (cell ? (toExit.get(cell) ?? 99) : 99);
  const rogue = state.rogues.find((r) => r.id === prompt.players[0]);
  const here = rogue?.location ?? "";
  const closer = (o: Option) => dist(o.cell) < dist(here);
  return (
    first((o) => o.kind === "move" && closer(o)) ??
    first((o) => o.kind === "pickLock" && o.cell === here) ??
    first((o) => o.kind === "pickLock" && closer(o)) ??
    first((o) => o.kind === "attack") ??
    first(
      (o) => o.kind === "play" && (o.actionCost ?? 0) > 0 && getLocation(state, here).locks === 0,
    ) ??
    first((o) => o.kind === "draw") ??
    (options.find((o) => o.kind === "endTurn") as Option)
  );
}

function playToExit(seed: number, rogues: string[]): Game {
  const game = new Game({ seed, rogues });
  for (let step = 0; step < MAX_STEPS && !game.over; step++) {
    const prompt = game.state.pending;
    if (!prompt) break;
    const option = exitBotChoice(game, prompt);
    game.choose(option.player, option.id);
  }
  return game;
}
