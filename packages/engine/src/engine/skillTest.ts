/** Skill tests: 2d6 + stat against a target, with reaction windows before and after the roll. */
import type { GameState, RogueState, SkillTest, Stat, TestResult } from "../types.ts";
import type { Gen } from "./prompt.ts";
import { log, rogueDef, rollDie } from "./state.ts";
import { openWindow } from "./windows.ts";

export interface TestSpec {
  stat: Stat;
  target: number;
  kind?: SkillTest["kind"];
  label: string;
  /** Further stats added to the attempt (Crowbar adds Might to a lock pick). */
  extraStats?: Stat[];
  bonus?: number;
  bonusDamage?: number;
  extraLocks?: number;
}

export function newTest(state: GameState, rogue: RogueState, spec: TestSpec): SkillTest {
  return {
    id: state.nextTestId++,
    rogue: rogue.id,
    stats: [spec.stat, ...(spec.extraStats ?? [])],
    target: spec.target,
    bonus: spec.bonus ?? 0,
    dice: null,
    kind: spec.kind ?? "other",
    label: spec.label,
    bonusDamage: spec.bonusDamage ?? 0,
    extraLocks: spec.extraLocks ?? 0,
  };
}

/** The test's current total, before or after the roll. */
export function testTotal(state: GameState, rogue: RogueState, test: SkillTest): number {
  const stats = rogueDef(rogue).stats;
  const statTotal = test.stats.reduce((sum, s) => sum + stats[s], 0);
  const dice = test.dice ? test.dice[0] + test.dice[1] : 0;
  return dice + statTotal + test.bonus + state.roundTestBonus;
}

/** The outcome of a rolled test as it stands. */
export function evaluate(state: GameState, rogue: RogueState, test: SkillTest): TestResult {
  if (!test.dice) throw new Error("evaluate: test not rolled");
  const total = testTotal(state, rogue, test);
  const margin = total - test.target;
  const [a, b] = test.dice;
  const success = a === 1 && b === 1 ? false : a === 6 && b === 6 ? true : margin >= 0;
  return { success, total, margin, dice: test.dice };
}

/** Runs a test from start to finish. */
export function* runTest(state: GameState, rogue: RogueState, test: SkillTest): Gen<TestResult> {
  log(state, { type: "testStarted", test: structuredClone(test) });
  yield* openWindow(state, { kind: "beforeTest", test });
  test.dice = [rollDie(state), rollDie(state)];
  log(state, { type: "rolled", test: structuredClone(test) });
  yield* openWindow(state, { kind: "afterRoll", test });
  const result = evaluate(state, rogue, test);
  log(state, { type: "testResolved", test: structuredClone(test), result });
  return result;
}

/** Shorthand: build and run a test. */
export function* skillTest(state: GameState, rogue: RogueState, spec: TestSpec): Gen<TestResult> {
  return yield* runTest(state, rogue, newTest(state, rogue, spec));
}
