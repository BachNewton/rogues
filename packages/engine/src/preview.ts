/**
 * What a UI shows of the numbers behind a decision: where a test stands and
 * its odds, a room's Defense, where a rogue is in the round. Lives in the
 * engine so the client never re-implements a rule. What each option would do
 * to a roll is `optionPreview.ts`.
 */
import { evaluate, testTotal } from "./engine/skillTest.ts";
import {
  cardName,
  defOf,
  getLocation,
  getRogue,
  locationDefense,
  rogueDef,
} from "./engine/state.ts";
import type {
  GameState,
  InPlayCard,
  RogueId,
  RogueTurn,
  RoundBonus,
  SkillTest,
  Stat,
  TestResult,
  Uid,
} from "./types.ts";

export { nextRogue } from "./engine/state.ts";

/** Chance that 2d6 + modifier meets the target, with double 1s failing and double 6s succeeding. */
export function successChance(modifier: number, target: number): number {
  let wins = 0;
  for (let a = 1; a <= 6; a++) {
    for (let b = 1; b <= 6; b++) {
      if (a === 1 && b === 1) continue;
      if ((a === 6 && b === 6) || a + b + modifier >= target) wins++;
    }
  }
  return wins / 36;
}

/**
 * How a roll came out, in a few words: how far past its target it got, or how
 * far short it stopped. Double 1s and double 6s decide it whatever it adds up to.
 */
export function rollVerdict({ dice, margin }: TestResult, target: number): string {
  if (dice[0] === 1 && dice[1] === 1) return "Double 1s always fail";
  if (dice[0] === 6 && dice[1] === 6) return "Double 6s always succeed";
  if (margin < 0) return `${-margin} short of ${target}`;
  return margin === 0 ? `Made ${target} exactly` : `Made ${target} with ${margin} to spare`;
}

/** A location's Defense as the rules use it. */
export function defenseAt(state: GameState, cell: string): number {
  return locationDefense(getLocation(state, cell));
}

/**
 * Where a rogue stands in the round's turns (`RogueTurn`), or "out" of the game
 * (dead or escaped). Before the turns start everyone is waiting; once the
 * player phase is over, everyone is done.
 */
export type TurnState = RogueTurn | "out";

export function turnState(state: GameState, rogue: RogueId): TurnState {
  const { status, turn } = getRogue(state, rogue);
  return status === "active" ? turn : "out";
}

/** The injuries in front of a rogue (Sprained Ankle), in the order they came into play. */
export function injuriesOf(state: GameState, rogue: RogueId): InPlayCard[] {
  return getRogue(state, rogue).inPlay.filter((card) => {
    const def = defOf(state, card.uid);
    return def.category === "danger" && def.injury !== undefined;
  });
}

/** One number a test adds to its dice, named for where it came from. */
export interface TestTerm {
  /** The tester's stat, something added to this test, or something added to every test this round. */
  kind: "stat" | "boost" | "round";
  /** "Dexterity", or the name of the card or ability that gave it: "Masterstroke", "Falo's ability". */
  label: string;
  value: number;
  /** For a stat. */
  stat?: Stat;
  /** For a stat a card adds to the attempt: that card's name (Crowbar, for its Might). */
  lentBy?: string;
  /** The card it came from; unset for the test's own stat and for a rogue's ability. */
  card?: Uid;
  /** For a boost added once the dice were down. */
  afterRoll?: true;
}

/** Where a test in progress stands, as the rules count it. */
export interface TestStatus {
  target: number;
  /** Everything added to the dice, in order: stats, then boosts, then the round's bonuses. */
  terms: TestTerm[];
  /** The sum of the terms. */
  modifier: number;
  /** Dice plus modifier; the modifier alone before the roll. */
  total: number;
  /** Chance of success before the roll; 1 or 0 once rolled, as the result stands. */
  chance: number;
  /** The outcome as it stands, once rolled. */
  result: TestResult | null;
}

/** Where a test in progress stands: what it adds up to, its odds, and its outcome once rolled. */
export function testStatus(state: GameState, test: SkillTest): TestStatus {
  const rogue = getRogue(state, test.rogue);
  const terms = termsOf(state, test, state.roundTestBonuses);
  const modifier = terms.reduce((sum, t) => sum + t.value, 0);
  const result = test.dice ? evaluate(state, rogue, test) : null;
  return {
    target: test.target,
    terms,
    modifier,
    total: testTotal(state, rogue, test),
    chance: result ? (result.success ? 1 : 0) : successChance(modifier, test.target),
    result,
  };
}

/** Everything a test adds to its dice, in order: stats, then boosts, then the round's bonuses. */
function termsOf(
  state: GameState,
  test: SkillTest,
  roundBonuses: readonly RoundBonus[],
): TestTerm[] {
  const { stats } = rogueDef(getRogue(state, test.rogue));
  const terms: TestTerm[] = test.stats.map((stat, i) => ({
    kind: "stat",
    label: STAT_NAMES[stat],
    value: stats[stat],
    stat,
    // The first is the test's own; a card adds the rest.
    ...(i > 0 && test.lentBy !== null
      ? { lentBy: cardName(state, test.lentBy), card: test.lentBy }
      : {}),
  }));
  let counted = 0;
  const before = boostsBeforeRoll(state, test);
  for (const [i, boost] of test.boosts.entries()) {
    if (boost.amount === 0) continue;
    counted += boost.amount;
    terms.push({
      kind: "boost",
      label: boost.label,
      value: boost.amount,
      ...(boost.card !== null ? { card: boost.card } : {}),
      ...(i >= before ? { afterRoll: true as const } : {}),
    });
  }
  if (test.bonus !== counted) {
    throw new Error(`${test.label}: +${test.bonus}, of which its boosts name only ${counted}`);
  }
  for (const { card, amount } of roundBonuses) {
    terms.push({ kind: "round", label: cardName(state, card), value: amount, card });
  }
  return terms;
}

/** How many of a test's boosts it had when its dice landed; all of them before that. */
function boostsBeforeRoll(state: GameState, test: SkillTest): number {
  if (!test.dice) return test.boosts.length;
  const rolled = state.log.findLast((e) => e.type === "rolled" && e.test.id === test.id);
  return rolled?.type === "rolled" ? rolled.test.boosts.length : test.boosts.length;
}

/**
 * What a test that has resolved added to its dice, from what the log recorded
 * of it (a `testResolved` event's test and result), for telling it again
 * later. The round's bonuses are those the result counted: the state's own
 * have since moved on.
 */
export function resolvedTestTerms(
  state: GameState,
  test: SkillTest,
  result: TestResult,
): TestTerm[] {
  return termsOf(state, test, result.roundBonuses);
}

const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  will: "Will",
};
