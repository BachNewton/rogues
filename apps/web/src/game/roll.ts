/**
 * A roll as the "now" box draws it: its numbers, the words under its bar, and
 * the bar itself, a scale of the roll's total that fills from the left towards
 * the mark at what it needs. What the rogue brings is filled in already, and the
 * dice fill it on. Every number is the engine's (`testStatus`,
 * `optionPreviews`); this only lays them along the scale.
 */
import {
  type GameState,
  resolvedTestTerms,
  rollVerdict,
  type SkillTest,
  type TestResult,
  type TestTerm,
  testStatus,
} from "@rogues/engine";
import { percent, termsText } from "./describe.ts";

/** One stretch of the bar, as long as what it adds. */
export interface BarPart {
  /** `mine`: what the rogue brings, locked in: their stat, a bonus. `dice`: what the dice gave. */
  kind: "mine" | "dice";
  amount: number;
  /** What it adds, written on it: "+2", or the dice's sum. */
  label: string;
}

/** A roll's bar, in points of its total. */
export interface RollBar {
  /** The scale's right end, from the target alone, so nothing a roll gains moves the mark. */
  end: number;
  /** What it is filled with, from the left, in the order it came. */
  parts: BarPart[];
  /** What the card or ability being weighed would add, on the end of the fill; null for none. */
  ghost: BarPart | null;
}

/** A test's numbers, and its bar. */
export interface TestNumbersData {
  /** Changes with each roll, so the dice land again. */
  rollKey: string;
  target: number;
  /** The terms added to the dice: "+ 3 Dexterity + 1 Good Luck Charm". */
  sum: string;
  dice: [number, number] | null;
  total: number;
  /** After the roll: the outcome, as it stands while a card can still change it. */
  outcome: { success: boolean } | null;
  bar: RollBar;
  /** Under the bar: the chance, before the roll; how far past or short it came, after it. With something weighed, what that would make of it. */
  words: string;
  /** The words are about what is being weighed, not about the roll as it stands. */
  weighed: boolean;
}

/**
 * The scale's end: room past the target, and past what two dice and a good
 * bonus come to. The bar is as wide as the "now" box, so with 18 points on it
 * a single one has room for its number.
 */
export function barEnd(target: number): number {
  return Math.max(target + 4, 18);
}

function mine(amount: number): BarPart {
  return { kind: "mine", amount, label: `+${amount}` };
}

/**
 * What the bar is filled with: each thing the rogue brings, the dice, then
 * each bonus added after them. One that takes away has no length of its own:
 * it shortens what came before it.
 */
export function barParts(terms: readonly TestTerm[], dice: [number, number] | null): BarPart[] {
  const parts: BarPart[] = [];
  const add = (part: BarPart) => {
    if (part.amount > 0) {
      parts.push(part);
      return;
    }
    let less = -part.amount;
    while (less > 0 && parts.length > 0) {
      const last = parts.at(-1) as BarPart;
      const cut = Math.min(less, last.amount);
      last.amount -= cut;
      less -= cut;
      if (last.amount === 0) parts.pop();
      else last.label = `+${last.amount}`;
    }
  };
  for (const t of terms) if (!t.afterRoll) add(mine(t.value));
  if (dice) {
    const sum = dice[0] + dice[1];
    add({ kind: "dice", amount: sum, label: String(sum) });
  }
  for (const t of terms) if (t.afterRoll) add(mine(t.value));
  return parts;
}

/** A stretch of the bar as it is drawn, in fractions of the bar: where it is, and the middle of its number, on it. */
export interface PlacedPart extends BarPart {
  from: number;
  to: number;
  /** Only being weighed. */
  weighed: boolean;
  x: number;
}

/** Half the mark's line, in points: what it covers of a stretch it stands beside. */
const MARK = 0.12;

/**
 * Lays a bar's stretches along it, true to scale, each with its number in the
 * middle of it, or of its longer side where the mark would cross the number.
 * What is past the scale's end isn't drawn.
 */
export function placeParts({ end, parts, ghost }: RollBar, target: number): PlacedPart[] {
  let sum = 0;
  return [...parts, ...(ghost ? [ghost] : [])].flatMap((part): PlacedPart[] => {
    const from = Math.min(sum, end);
    sum += part.amount;
    const to = Math.min(sum, end);
    if (to === from) return [];
    // What the number has to be in the middle of, clear of the mark.
    let [left, right] = [from, to];
    if (from <= target && target <= to && Math.abs((from + to) / 2 - target) < 1) {
      if (target - from > to - target) right = target - MARK;
      else left = target + MARK;
    }
    return [
      {
        ...part,
        from: from / end,
        to: to / end,
        weighed: part === ghost,
        x: (left + right) / 2 / end,
      },
    ];
  });
}

/** Where a test stands, by the engine's count: `testStatus`, or a preview's. */
export interface Standing {
  target: number;
  terms: TestTerm[];
  total: number;
  chance: number;
  result: TestResult | null;
}

/** A roll's numbers from where it stands. */
export function rollNumbers(id: number, status: Standing): TestNumbersData {
  const { target, terms, result } = status;
  const dice = result?.dice ?? null;
  return {
    rollKey: dice ? `${id}:${dice[0]}:${dice[1]}` : `${id}`,
    target,
    sum: termsText(terms),
    dice,
    total: status.total,
    outcome: result ? { success: result.success } : null,
    bar: {
      end: barEnd(target),
      parts: barParts(terms, dice),
      ghost: null,
    },
    words: result ? rollVerdict(result, target) : `${percent(status.chance)} chance to succeed`,
    weighed: false,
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
  if (!final) return rollNumbers(test.id, status);
  const terms = resolvedTestTerms(state, test, final);
  return rollNumbers(test.id, { ...status, terms, total: final.total, result: final });
}

/** A roll with what is being weighed drawn on the end of its fill, `more` points of it, and in words what it would make of the roll. */
export function withWeighed(now: TestNumbersData, more: number, words: string): TestNumbersData {
  return {
    ...now,
    bar: {
      ...now.bar,
      ghost: more > 0 ? mine(more) : null,
    },
    words,
    weighed: true,
  };
}
