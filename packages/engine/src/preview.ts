/**
 * What a UI shows of the numbers behind a decision: where a test stands and
 * its odds, a room's Defense, where a rogue is in the round. Lives in the
 * engine so the client never re-implements a rule. What each option would do
 * to a roll is `optionPreview.ts`.
 */
import { evaluate, lowerDieLoss, standingBonuses, testTotal } from "./engine/skillTest.ts";
import {
  burdensOn,
  cardName,
  getLocation,
  getRogue,
  isInjury,
  locationDefense,
  rogueDef,
  STAT_NAMES,
} from "./engine/state.ts";
import type {
  GameState,
  RogueId,
  RogueTurn,
  RollBonus,
  SkillTest,
  Stat,
  TestResult,
  Uid,
} from "./types.ts";

export { nextRogue } from "./engine/state.ts";

/** Chance that 2d6 + modifier meets the target, with double 1s failing and double 6s succeeding. `lowerDieTwice`: the lower die counts twice, in place of both. */
export function successChance(modifier: number, target: number, lowerDieTwice = false): number {
  let wins = 0;
  for (let a = 1; a <= 6; a++) {
    for (let b = 1; b <= 6; b++) {
      if (a === 1 && b === 1) continue;
      if ((a === 6 && b === 6) || (lowerDieTwice ? 2 * Math.min(a, b) : a + b) + modifier >= target)
        wins++;
    }
  }
  return wins / 36;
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

/** A danger in front of a rogue: an injury, which can be treated, or one that can't be. */
export interface RogueBurden {
  uid: Uid;
  defId: string;
  injury: boolean;
}

/** The dangers in front of a rogue (Sprained Ankle, Loaded Dice), in the order they came into play. */
export function burdensOf(state: GameState, rogue: RogueId): RogueBurden[] {
  return burdensOn(state, getRogue(state, rogue)).map(({ uid, def }) => ({
    uid,
    defId: def.id,
    injury: isInjury(def),
  }));
}

/** One number a test adds to its dice, named for where it came from. */
export interface TestTerm {
  /** What the dice lose to a card that counts the lower one twice, the tester's stat, something added to this test, or something in play that adds to every one. */
  kind: "dice" | "stat" | "boost" | "standing";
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
  /** Everything added to the dice, in the order it is told: what the dice lose, stats, boosts, what in play adds to every roll, then what was added after the roll. */
  terms: TestTerm[];
  /** The running total: after the dice (0 before the roll), then after each of the terms. The last is `total`. */
  totals: number[];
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
  const terms = termsOf(state, test, standingBonuses(state, rogue));
  const modifier = terms.reduce((sum, t) => sum + t.value, 0);
  const result = test.dice ? evaluate(state, rogue, test) : null;
  return {
    target: test.target,
    terms,
    totals: runningTotals(test.dice, terms),
    modifier,
    total: testTotal(state, rogue, test),
    chance: result
      ? result.success
        ? 1
        : 0
      : successChance(modifier, test.target, test.lowerDieTwice !== undefined),
    result,
  };
}

/** The total after the dice, then after each term. */
function runningTotals(dice: SkillTest["dice"], terms: readonly TestTerm[]): number[] {
  const totals = [dice ? dice[0] + dice[1] : 0];
  for (const { value } of terms) totals.push((totals.at(-1) ?? 0) + value);
  return totals;
}

/** Everything a test adds to its dice, in the order it is told (`TestStatus.terms`). */
function termsOf(state: GameState, test: SkillTest, standing: readonly RollBonus[]): TestTerm[] {
  const { stats } = rogueDef(getRogue(state, test.rogue));
  const terms: TestTerm[] = [];
  const lost = lowerDieLoss(test);
  if (lost > 0 && test.lowerDieTwice !== undefined) {
    const card = test.lowerDieTwice;
    terms.push({ kind: "dice", label: cardName(state, card), value: -lost, card });
  }
  const stat = (stat: Stat, i: number): TestTerm => ({
    kind: "stat",
    label: STAT_NAMES[stat],
    value: stats[stat],
    stat,
    // The first is the test's own; a card adds the rest.
    ...(i > 0 && test.lentBy !== null
      ? { lentBy: cardName(state, test.lentBy), card: test.lentBy }
      : {}),
  });
  terms.push(...test.stats.map(stat));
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
  for (const { card, amount } of standing) {
    terms.push({ kind: "standing", label: cardName(state, card), value: amount, card });
  }
  return [...terms.filter((t) => !t.afterRoll), ...terms.filter((t) => t.afterRoll)];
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
 * later. What was in play that added to it is what the result counted: the
 * state's own has since moved on.
 */
export function resolvedTestTerms(
  state: GameState,
  test: SkillTest,
  result: TestResult,
): TestTerm[] {
  return termsOf(state, test, result.standingBonuses);
}

/** A resolved test's running total, as `TestStatus.totals`: after the dice, then after each of its `resolvedTestTerms`. */
export function resolvedTestTotals(
  state: GameState,
  test: SkillTest,
  result: TestResult,
): number[] {
  return runningTotals(result.dice, resolvedTestTerms(state, test, result));
}
