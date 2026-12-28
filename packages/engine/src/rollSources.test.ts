/**
 * Every number in a roll names where it came from: the tester's own stat, or
 * the card or ability that added it. Every player card and every rogue's
 * ability is used every way it can be on every kind of test, and whole games
 * are played for the tests rooms and encounter cards make.
 */
import { describe, expect, it } from "vitest";
import { allCardDefs, allRogueDefs } from "./content/registry.ts";
import { Game } from "./game.ts";
import { resolvedTestTerms, type TestTerm, testStatus } from "./preview.ts";
import { answer, exitBotChoice, newGame, randomOption, randomSource } from "./testing.ts";
import type { GameState, Option, SkillTest } from "./types.ts";

const STATS = ["Might", "Dexterity", "Agility", "Will"];

const ABILITIES = new Map(allRogueDefs().map((r) => [`${r.name}'s ability`, r.id]));

/** Checks that each term names its source, and returns the ids of the cards and rogues behind them. */
function sourcesOf(state: GameState, terms: readonly TestTerm[], at: string): string[] {
  return terms.flatMap((term, i) => {
    const said = `${at}: ${JSON.stringify(term)}`;
    if (term.kind === "stat") expect(STATS, said).toContain(term.label);
    if (i === 0) {
      expect(term, said).toMatchObject({ kind: "stat" });
      return [];
    }
    const name = term.kind === "stat" ? term.lentBy : term.label;
    if (term.card === undefined) {
      const rogue = ABILITIES.get(name ?? "");
      expect(rogue, said).toBeDefined();
      return [rogue as string];
    }
    const def = allCardDefs().find((d) => d.id === state.cards[term.card as number]?.defId);
    expect(name, said).toBe(def?.name);
    return [def?.id as string];
  });
}

/** A Spell with a test of its own, for the cards that only help one. */
const SPELL = "blood-lance";

/** The test the game is asking about, if any. */
function testAsked(state: GameState): SkillTest | null {
  const trigger = state.pending?.trigger;
  return trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
}

/** Checks every test the game has resolved: its terms name their sources, and with the dice come to its total. */
function checkResolved(state: GameState, at: string): string[] {
  return state.log.flatMap((e) => {
    if (e.type !== "testResolved") return [];
    const terms = resolvedTestTerms(state, e.test, e.result);
    const [a, b] = e.result.dice;
    expect(
      terms.reduce((sum, t) => sum + t.value, a + b),
      at,
    ).toBe(e.result.total);
    return sourcesOf(state, terms, at);
  });
}

/**
 * Uses a card (or, with none, only the rogue's ability) on its own, then makes
 * a basic test, taking every chance to use it on the way. Returns what added
 * to a test.
 */
function sourcesUsing(rogue: string, defId: string | null, enemies: string[], basic: string) {
  const partner = rogue === "spider" ? "lydia" : "spider";
  const game = newGame({ rogues: [rogue, partner] });
  const at = `${rogue}, ${defId ?? "no card"}, ${basic} beside ${enemies.join(" and ") || "nobody"}`;
  const found: string[] = [];
  const give = () => {
    if (defId) game.debug({ op: "giveCard", rogue, defId });
    game.debug({ op: "setGear", rogue, value: 20 });
  };
  const isCard = (o: Option, id: string | null) =>
    o.kind !== "scrap" && o.card !== undefined && game.state.cards[o.card]?.defId === id;
  const ours = (o: Option) => o.kind === "rogueAbility" || isCard(o, defId);
  /** Answers until the rogue can act again, using the card or the ability wherever it is offered. */
  const settle = () => {
    for (let i = 0; i < 60 && game.state.pending?.kind !== "action"; i++) {
      const prompt = game.state.pending;
      if (!prompt) return;
      const test = testAsked(game.state);
      if (test) found.push(...sourcesOf(game.state, testStatus(game.state, test).terms, at));
      const { options } = prompt;
      // A total of 5 on the dice: a basic lock pick falls short by one, which is when a card can save it.
      if (prompt.kind === "test") game.debug({ op: "forceDice", values: [2, 3] });
      const next =
        options.find(ours) ??
        options.find((o) => o.kind === "roll" || o.kind === "pass") ??
        options[0];
      if (next) answer(game, next);
    }
  };
  const act = (wanted: (o: Option) => boolean) => {
    const { pending, activeRogue } = game.state;
    const option =
      activeRogue === rogue && pending?.kind === "action" ? pending.options.find(wanted) : null;
    if (option) answer(game, option);
    settle();
  };
  for (const enemy of enemies) game.debug({ op: "spawnEnemy", defId: enemy, cell: "B1" });
  give();
  act(ours);
  act((o) => o.kind === "ability" && ours(o));
  give();
  if (basic === "spell") game.debug({ op: "giveCard", rogue, defId: SPELL });
  act((o) => (basic === "spell" ? isCard(o, SPELL) : o.kind === basic));
  return [...found, ...checkResolved(game.state, at)];
}

/** What a card or an ability that adds to a roll says: "+2" of anything but damage, or "adding your Might". */
const ADDS = /\+\d(?! damage)|adding your/;

const BASIC = ["pickLock", "attack", "sneak", "spell"];
const BESIDE = [[], ["imperial-guard"], ["shadow-servitor"]];

function everyWay(rogue: string, defId: string | null): string[] {
  const all = BESIDE.flatMap((enemies) =>
    BASIC.flatMap((basic) => sourcesUsing(rogue, defId, enemies, basic)),
  );
  return [...new Set(all)].sort();
}

describe("every number in a roll names its source", () => {
  it("whichever card adds to it, and every card that says it adds to a roll is tried", () => {
    const cards = allCardDefs().filter((d) => d.category === "player");
    const adding = cards.filter((d) => everyWay("spider", d.id).includes(d.id));
    expect(adding.map((d) => d.id)).toEqual(
      cards.filter((d) => ADDS.test(d.text)).map((d) => d.id),
    );
    expect(adding.map((d) => d.id)).toEqual(expect.arrayContaining(["masterstroke", "crowbar"]));
  });

  it("whichever rogue's ability adds to it, and every one that says so is tried", () => {
    const rogues = allRogueDefs();
    const adding = rogues.filter((r) => everyWay(r.id, null).includes(r.id));
    expect(adding.map((r) => r.id)).toEqual(
      rogues.filter((r) => ADDS.test(r.ability)).map((r) => r.id),
    );
    expect(adding.map((r) => r.id)).toContain("falo");
  });

  it("in whole games, the tests of rooms and encounter cards included", () => {
    for (const bot of ["random", "exit"] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        const game = new Game({ seed, rogues: ["falo", "zara", "whisper"] });
        const random = randomSource(seed);
        for (let i = 0; i < 5000 && game.state.pending; i++) {
          const prompt = game.state.pending;
          if (bot === "random") answer(game, randomOption(prompt, random), random);
          else answer(game, exitBotChoice(game, prompt));
        }
        checkResolved(game.state, `${bot} bot, seed ${seed}`);
      }
    }
  });
});
