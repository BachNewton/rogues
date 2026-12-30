/**
 * Skill tests: 2d6 + stat against a target. No die is rolled without the testing
 * rogue's say-so: each test first waits on a test prompt, where boosts are added,
 * then rolls and opens a reaction window after the roll. A test can carry a card's
 * main effect with it (a Spell): it lands once the rogue rolls, before the dice.
 */
import type {
  CellId,
  GameState,
  Option,
  RogueId,
  RogueState,
  RollBonus,
  SkillTest,
  Stat,
  TestBoost,
  TestPrice,
  TestResult,
  Trigger,
  Uid,
} from "../types.ts";
import { currentSource } from "./play.ts";
import type { Gen } from "./prompt.ts";
import {
  burdensOn,
  cardName,
  enemiesAt,
  enemyDef,
  log,
  onOwnTurn,
  rogueDef,
  rollDie,
} from "./state.ts";
import { openWindow, reactionOptions, respond } from "./windows.ts";

export interface TestSpec {
  /** Null for a roll no stat is added to. */
  stat: Stat | null;
  target: number;
  kind?: SkillTest["kind"];
  label: string;
  /** Further stats the source adds to the attempt (Crowbar adds Might to a lock pick). */
  extraStats?: Stat[];
  bonus?: number;
  bonusDamage?: number;
  extraLocks?: number;
  /** Where the test happens; the rogue's room if unset. */
  cell?: CellId;
  enemy?: Uid;
  /** The card whose stats and bonuses the spec carries (an item's own attack or lock pick). Required when it carries any. */
  source?: Uid;
  /** For a test that only decides whether a card's effect costs the rogue something: what is at stake. */
  price?: TestPrice;
}

export function newTest(state: GameState, rogue: RogueState, spec: TestSpec): SkillTest {
  const bonus = spec.bonus ?? 0;
  const bonusDamage = spec.bonusDamage ?? 0;
  const extraLocks = spec.extraLocks ?? 0;
  const extraStats = spec.extraStats ?? [];
  /** The card behind what the spec adds. Every number in a roll names where it came from. */
  const source = (): Uid => {
    if (spec.source === undefined) throw new Error(`${spec.label}: a bonus from no card`);
    return spec.source;
  };
  const boosts: TestBoost[] =
    bonus !== 0 || bonusDamage !== 0 || extraLocks !== 0
      ? [
          {
            card: source(),
            label: cardName(state, source()),
            amount: bonus,
            bonusDamage,
            extraLocks,
          },
        ]
      : [];
  const loaded = onOwnTurn(state, rogue)
    ? burdensOn(state, rogue).find(({ does }) => does.lowerDieTwice)
    : undefined;
  return {
    id: state.nextTestId++,
    rogue: rogue.id,
    stats: [...(spec.stat === null ? [] : [spec.stat]), ...extraStats],
    lentBy: extraStats.length > 0 ? source() : null,
    target: spec.target,
    bonus,
    dice: null,
    kind: spec.kind ?? "other",
    label: spec.label,
    bonusDamage,
    extraLocks,
    cell: spec.cell ?? rogue.location,
    enemy: spec.enemy ?? null,
    boosts,
    source: currentSource(state),
    price: spec.price ?? null,
    ...(loaded ? { lowerDieTwice: loaded.uid } : {}),
  };
}

/** What everything in play adds to a rogue's rolls now, card by card: the round's bonuses, and the enemies in their room (Urchin). */
export function standingBonuses(state: GameState, rogue: RogueState): RollBonus[] {
  const here = rogue.location === null ? [] : enemiesAt(state, rogue.location);
  return [
    ...state.roundTestBonuses,
    ...here.flatMap((enemy) => {
      const amount = enemyDef(enemy).addsToRolls ?? 0;
      return amount === 0 ? [] : [{ card: enemy.uid, amount }];
    }),
  ];
}

/** What counting the lower die twice takes off a roll (Loaded Dice): 0 for a roll that adds its dice together, or that isn't made yet. */
export function lowerDieLoss({ dice, lowerDieTwice }: SkillTest): number {
  return dice && lowerDieTwice !== undefined ? Math.max(...dice) - Math.min(...dice) : 0;
}

/** The test's current total, before or after the roll. */
export function testTotal(state: GameState, rogue: RogueState, test: SkillTest): number {
  const stats = rogueDef(rogue).stats;
  const statTotal = test.stats.reduce((sum, s) => sum + stats[s], 0);
  const dice = test.dice ? test.dice[0] + test.dice[1] : 0;
  const standing = standingBonuses(state, rogue).reduce((sum, b) => sum + b.amount, 0);
  return dice - lowerDieLoss(test) + statTotal + test.bonus + standing;
}

/** The outcome of a rolled test as it stands. Double 1s and double 6s are what the dice show, however they are counted. */
export function evaluate(state: GameState, rogue: RogueState, test: SkillTest): TestResult {
  if (!test.dice) throw new Error("evaluate: test not rolled");
  const total = testTotal(state, rogue, test);
  const margin = total - test.target;
  const [a, b] = test.dice;
  const success = a === 1 && b === 1 ? false : a === 6 && b === 6 ? true : margin >= 0;
  return {
    success,
    total,
    margin,
    dice: test.dice,
    standingBonuses: standingBonuses(state, rogue),
  };
}

/**
 * Runs a test from start to finish. `onCommit` is what the rogue commits to by
 * rolling, whatever the dice say: nothing of it happens while the test waits,
 * and all of it has happened when the dice land.
 */
export function* runTest(
  state: GameState,
  rogue: RogueState,
  test: SkillTest,
  onCommit?: () => Gen,
): Gen<TestResult> {
  log(state, { type: "testStarted", test: structuredClone(test) });
  yield* awaitRoll(state, rogue, test);
  if (onCommit) yield* onCommit();
  test.dice = [rollDie(state), rollDie(state)];
  log(state, { type: "rolled", test: structuredClone(test) });
  yield* openWindow(state, { kind: "afterRoll", test });
  const result = evaluate(state, rogue, test);
  log(state, { type: "testResolved", test: structuredClone(test), result });
  return result;
}

/**
 * The test prompt: the moment before the roll. The testing rogue is always asked,
 * with every boost they could add (Fast cards, item abilities, their own rogue
 * ability) and Roll. Any other rogue with a "beforeTest" response is asked too,
 * with Pass. A response keeps the prompt open, with the test updated; a rogue
 * who passed is asked again after the next response. Rolling closes it, whoever
 * has yet to answer.
 */
function* awaitRoll(state: GameState, rogue: RogueState, test: SkillTest): Gen {
  const trigger: Trigger = { kind: "beforeTest", test };
  const passed = new Set<RogueId>();
  while (true) {
    const responses = reactionOptions(state, trigger).filter((o) => !passed.has(o.player));
    const mine = responses.filter((o) => o.player === rogue.id);
    const others = responses.filter((o) => o.player !== rogue.id);
    const otherPlayers = [...new Set(others.map((o) => o.player))];
    const options: Option[] = [
      ...mine,
      { id: "roll", player: rogue.id, kind: "roll", label: "Roll" },
      ...others,
      ...otherPlayers.map(
        (player): Option => ({ id: `pass:${player}`, player, kind: "pass", label: "Pass" }),
      ),
    ];
    const answer = yield {
      kind: "test",
      players: [rogue.id, ...otherPlayers],
      message: `${test.label}: before the roll`,
      options,
      trigger,
    };
    if (answer.kind === "roll") return;
    if (answer.kind === "refresh") continue;
    if (answer.kind === "pass") {
      passed.add(answer.player);
      continue;
    }
    yield* respond(state, answer, trigger);
    passed.clear();
  }
}

/** Shorthand: build and run a test. */
export function* skillTest(
  state: GameState,
  rogue: RogueState,
  spec: TestSpec,
  onCommit?: () => Gen,
): Gen<TestResult> {
  return yield* runTest(state, rogue, newTest(state, rogue, spec), onCommit);
}
