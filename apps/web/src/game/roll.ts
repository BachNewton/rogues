/**
 * A roll as the "now" box draws it: what it needs, the dice, and each thing
 * added to them, by name. Every number is the engine's (`testStatus`,
 * `optionPreviews`).
 */
import {
  type GameState,
  resolvedTestTerms,
  resolvedTestTotals,
  type SkillTest,
  type TestResult,
  type TestTerm,
  testStatus,
} from "@rogues/engine";

/** Something only being pointed at, and what it would make of the roll. */
export interface Weighed {
  /** What adds it: "Skillful". */
  label: string;
  /** What it adds to the total; 0 for something that helps another way. */
  value: number;
  /** What it makes of the chance ("72% → 97%"), or of a roll already made ("Succeeds"). */
  text: string;
}

/** A test's numbers. */
export interface TestNumbersData {
  target: number;
  /** What is added to the dice, one by one, in the order it goes onto the total. */
  terms: readonly TestTerm[];
  /** The running total: after the dice, then after each of the terms. */
  totals: readonly number[];
  dice: [number, number] | null;
  /** The chance to succeed, before the dice. */
  chance: number;
  total: number;
  /** After the roll: whether it is made, as it stands while a card can still change it. */
  success: boolean | null;
  weighed: Weighed | null;
}

/** The right end of the scale a roll fills: room past what it needs, and past what two dice and a good bonus come to. It never stops short of the total. */
export function scaleEnd({ target, total }: Pick<TestNumbersData, "target" | "total">): number {
  return Math.max(target + 4, 18, total);
}

/** Where a test stands, by the engine's count: `testStatus`, or a preview's. */
export interface Standing {
  target: number;
  terms: TestTerm[];
  totals: number[];
  total: number;
  chance: number;
  result: TestResult | null;
}

/** A roll's numbers from where it stands. */
export function rollNumbers(status: Standing): TestNumbersData {
  const { target, terms, totals, total, chance, result } = status;
  const dice = result?.dice ?? null;
  return {
    target,
    terms,
    totals,
    dice,
    chance,
    total,
    success: result?.success ?? null,
    weighed: null,
  };
}

/**
 * A test's numbers in the game. `final` is the outcome the engine logged when
 * the test resolved; without it, a rolled test's outcome is as it stands, and
 * responses can still change it.
 */
export function testNumbers(
  state: GameState,
  test: SkillTest,
  final?: TestResult,
): TestNumbersData {
  const status = testStatus(state, test);
  if (!final) return rollNumbers(status);
  const terms = resolvedTestTerms(state, test, final);
  const totals = resolvedTestTotals(state, test, final);
  return rollNumbers({ ...status, terms, totals, total: final.total, result: final });
}

/** What a term is called beside its number: "Dexterity", "Might (Crowbar)" for a stat a card lends. */
export function termName({ label, lentBy }: TestTerm): string {
  return lentBy ? `${label} (${lentBy})` : label;
}
