/**
 * What a UI shows before a player commits: the odds of the test an option starts.
 * Lives in the engine so the client never re-implements a rule.
 */
import { attackTargets, hideTarget } from "./engine/rules.ts";
import { evaluate, testTotal } from "./engine/skillTest.ts";
import { enemyDef, getLocation, getRogue, locationDefense, rogueDef } from "./engine/state.ts";
import type { GameState, Option, SkillTest, Stat, TestResult } from "./types.ts";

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

/** Where a test in progress stands: its current total, and its outcome once rolled. */
export function testStatus(
  state: GameState,
  test: SkillTest,
): { total: number; result: TestResult | null } {
  const rogue = getRogue(state, test.rogue);
  return {
    total: testTotal(state, rogue, test),
    result: test.dice ? evaluate(state, rogue, test) : null,
  };
}
