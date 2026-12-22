/**
 * What a UI shows before a player commits: the odds of the test an option starts.
 * Lives in the engine so the client never re-implements a rule.
 */
import { attackTargets, hideTarget } from "./engine/rules.ts";
import { evaluate, testTotal } from "./engine/skillTest.ts";
import {
  defOf,
  enemyDef,
  getLocation,
  getRogue,
  locationDefense,
  rogueDef,
} from "./engine/state.ts";
import type {
  GameState,
  InPlayCard,
  Option,
  RogueId,
  SkillTest,
  Stat,
  TestResult,
  Uid,
} from "./types.ts";

export interface TestPreview {
  stat: Stat;
  target: number;
  /** Stat plus known bonuses, added to 2d6. */
  modifier: number;
  /** Chance of success, 0 to 1, counting double 1s and double 6s. */
  chance: number;
}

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

function preview(state: GameState, rogueId: string, stat: Stat, target: number): TestPreview {
  const rogue = getRogue(state, rogueId);
  const modifier = rogueDef(rogue).stats[stat] + state.roundTestBonus;
  return { stat, target, modifier, chance: successChance(modifier, target) };
}

/** The test a basic action option would start, or null if it starts none. */
export function previewOption(state: GameState, option: Option): TestPreview | null {
  switch (option.kind) {
    case "pickLock":
      if (!option.cell) return null;
      return preview(
        state,
        option.player,
        "dexterity",
        locationDefense(getLocation(state, option.cell)),
      );
    case "attack": {
      const enemy = state.enemies.find((e) => e.uid === option.enemy);
      if (!enemy) return null;
      const rogue = getRogue(state, option.player);
      if (!attackTargets(state, rogue).includes(enemy.uid)) return null;
      return preview(state, option.player, "might", enemyDef(enemy).defense);
    }
    case "hide": {
      const target = hideTarget(state, getRogue(state, option.player));
      return target === null ? null : preview(state, option.player, "agility", target);
    }
    default:
      return null;
  }
}

/** A location's Defense as the rules use it. */
export function defenseAt(state: GameState, cell: string): number {
  return locationDefense(getLocation(state, cell));
}

/**
 * Where a rogue stands in the round's turns, which are taken in seat order:
 * acting now, still to act, done this round, or out of the game (dead or
 * escaped). Before the turns start everyone is waiting; once the player phase
 * is over, everyone is done.
 */
export type TurnState = "acting" | "waiting" | "done" | "out";

export function turnState(state: GameState, rogue: RogueId): TurnState {
  const seat = state.rogues.findIndex((r) => r.id === rogue);
  if (state.rogues[seat]?.status !== "active") return "out";
  if (state.phase === "setup" || state.phase === "openingHands" || state.phase === "refresh") {
    return "waiting";
  }
  if (state.phase !== "turns") return "done";
  if (state.activeRogue === rogue) return "acting";
  const active = state.rogues.findIndex((r) => r.id === state.activeRogue);
  return active >= 0 && seat < active ? "done" : "waiting";
}

/**
 * Whose turn comes when the acting rogue's ends: the first rogue after them in
 * seat order still waiting to act. Null when no rogue is acting, or none is
 * left to act this round.
 */
export function nextRogue(state: GameState): RogueId | null {
  if (state.phase !== "turns" || state.activeRogue === null) return null;
  const active = state.rogues.findIndex((r) => r.id === state.activeRogue);
  for (let i = 1; i < state.rogues.length; i++) {
    const rogue = state.rogues[(active + i) % state.rogues.length];
    if (rogue && turnState(state, rogue.id) === "waiting") return rogue.id;
  }
  return null;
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
  /** The least and the most the dice plus modifier can come to. */
  lowest: number;
  highest: number;
  /** Chance of success before the roll; 1 or 0 once rolled, as the result stands. */
  chance: number;
  /** The outcome as it stands, once rolled. */
  result: TestResult | null;
}

/** Where a test in progress stands: what it adds up to, its odds, and its outcome once rolled. */
export function testStatus(state: GameState, test: SkillTest): TestStatus {
  const rogue = getRogue(state, test.rogue);
  const terms = termsOf(rogueDef(rogue).stats, test, state.roundTestBonus);
  const modifier = terms.reduce((sum, t) => sum + t.value, 0);
  const result = test.dice ? evaluate(state, rogue, test) : null;
  return {
    target: test.target,
    terms,
    modifier,
    total: testTotal(state, rogue, test),
    lowest: 2 + modifier,
    highest: 12 + modifier,
    chance: result ? (result.success ? 1 : 0) : successChance(modifier, test.target),
    result,
  };
}

/** Everything a test adds to its dice, in order: stats, then boosts, then the round bonus. */
function termsOf(stats: Record<Stat, number>, test: SkillTest, roundBonus: number): TestTerm[] {
  const terms: TestTerm[] = test.stats.map((stat) => ({
    kind: "stat",
    label: STAT_NAMES[stat],
    value: stats[stat],
    stat,
  }));
  // Boosts that add to the total; any bonus no boost accounts for is shown as one more term.
  let counted = 0;
  for (const boost of test.boosts) {
    if (boost.amount === 0) continue;
    counted += boost.amount;
    terms.push({
      kind: "boost",
      label: boost.label,
      value: boost.amount,
      ...(boost.card !== null ? { card: boost.card } : {}),
    });
  }
  if (test.bonus !== counted)
    terms.push({ kind: "boost", label: "Bonus", value: test.bonus - counted });
  if (roundBonus !== 0) terms.push({ kind: "round", label: "Round bonus", value: roundBonus });
  return terms;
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
  return termsOf(stats, test, roundBonus);
}

const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  will: "Will",
};
