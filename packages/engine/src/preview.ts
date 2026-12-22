/**
 * What a UI shows of the numbers behind a decision: where a test stands and
 * its odds, a room's Defense, where a rogue is in the round. Lives in the
 * engine so the client never re-implements a rule. What each option would do
 * to a roll is `optionPreview.ts`.
 */
import { evaluate, testTotal } from "./engine/skillTest.ts";
import { defOf, getLocation, getRogue, locationDefense, rogueDef } from "./engine/state.ts";
import type {
  GameState,
  InPlayCard,
  RogueId,
  RogueTurn,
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

/** One number a test adds to its dice. */
export interface TestTerm {
  kind: "stat" | "boost" | "round";
  /** "Dexterity", a boost's card name, or "Round bonus". */
  label: string;
  value: number;
  /** For a stat. */
  stat?: Stat;
  /** For a boost from a card. */
  card?: Uid;
  /** For a boost added once the dice were down. */
  afterRoll?: true;
}

/** Where a test in progress stands, as the rules count it. */
export interface TestStatus {
  target: number;
  /** Everything added to the dice, in order: stats, then boosts, then the round bonus. */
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
  const terms = termsOf(state, test, state.roundTestBonus);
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

/** Everything a test adds to its dice, in order: stats, then boosts, then the round bonus. */
function termsOf(state: GameState, test: SkillTest, roundBonus: number): TestTerm[] {
  const { stats } = rogueDef(getRogue(state, test.rogue));
  const terms: TestTerm[] = test.stats.map((stat) => ({
    kind: "stat",
    label: STAT_NAMES[stat],
    value: stats[stat],
    stat,
  }));
  // Boosts that add to the total; any bonus no boost accounts for is shown as one more term.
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
  if (test.bonus !== counted)
    terms.push({ kind: "boost", label: "Bonus", value: test.bonus - counted });
  if (roundBonus !== 0) terms.push({ kind: "round", label: "Round bonus", value: roundBonus });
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
 * later. The round bonus is the one that applied then, which is what the
 * recorded total leaves over: the state's own has since moved on.
 */
export function resolvedTestTerms(
  state: GameState,
  test: SkillTest,
  result: TestResult,
): TestTerm[] {
  const stats = rogueDef(getRogue(state, test.rogue)).stats;
  const fromStats = test.stats.reduce((sum, stat) => sum + stats[stat], 0);
  const roundBonus = result.total - result.dice[0] - result.dice[1] - fromStats - test.bonus;
  return termsOf(state, test, roundBonus);
}

const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  will: "Will",
};
