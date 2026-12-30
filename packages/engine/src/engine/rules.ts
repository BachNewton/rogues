/** The standard attempts that actions, cards and items build on. */
import type { CellId, GameState, RogueState, Stat, Uid } from "../types.ts";
import { hide, removeLocks, unhide } from "./effects.ts";
import { damageDealt, damageEnemy, enemyAttack } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import { newTest, runTest } from "./skillTest.ts";
import {
  canHide,
  enemiesAt,
  enemyAwareness,
  enemyDef,
  enemyDefense,
  getEnemy,
  getLocation,
  locationDefense,
  neighbours,
  rogueDef,
} from "./state.ts";

export interface AttemptOptions {
  bonus?: number;
  extraStats?: Stat[];
  label?: string;
  /** The card making the attempt, whose bonuses these are. */
  source?: Uid;
}

/** Dexterity test against a location's Defense; success removes a lock (plus any extra). */
export function* attemptPickLock(
  state: GameState,
  rogue: RogueState,
  cell: CellId,
  options: AttemptOptions & { extraLocks?: number } = {},
): Gen<boolean> {
  const test = newTest(state, rogue, {
    stat: "dexterity",
    target: locationDefense(getLocation(state, cell)),
    kind: "pickLock",
    label: options.label ?? "Pick a lock",
    extraStats: options.extraStats ?? [],
    bonus: options.bonus ?? 0,
    extraLocks: options.extraLocks ?? 0,
    cell,
    ...(options.source !== undefined ? { source: options.source } : {}),
  });
  const result = yield* runTest(state, rogue, test);
  if (result.success) removeLocks(state, rogue, cell, 1 + test.extraLocks);
  return result.success;
}

/** What a card's attack changes about the standard one. */
export interface AttackOptions extends AttemptOptions {
  /** The stat it tests instead of Might. */
  stat?: Stat;
  bonusDamage?: number;
  mayChooseNotToKill?: boolean;
  /** A success leaves a hidden attacker hidden. */
  staysHidden?: boolean;
}

/** Enemies a rogue can attack: those at its location, plus adjacent ones for Ranged attacks. */
export function attackTargets(state: GameState, rogue: RogueState, ranged = false): Uid[] {
  if (!rogue.location) return [];
  const cells = ranged ? [rogue.location, ...neighbours(state, rogue.location)] : [rogue.location];
  return state.enemies.filter((e) => cells.includes(e.location)).map((e) => e.uid);
}

/**
 * Might test against an enemy's Defense; success deals 1 damage plus any bonus,
 * the attacker's own ability included (Zara's). A failed attack on a Retaliate
 * enemy draws an attack back unless the attacker is hidden. Attacking
 * ends being hidden, unless the attack says otherwise.
 */
export function* attemptAttack(
  state: GameState,
  rogue: RogueState,
  enemyUid: Uid,
  options: AttackOptions = {},
): Gen<boolean> {
  const enemy = getEnemy(state, enemyUid);
  const def = enemyDef(enemy);
  const wasHidden = rogue.hidden;
  const test = newTest(state, rogue, {
    stat: options.stat ?? "might",
    target: enemyDefense(state, enemy),
    kind: "attack",
    label: options.label ?? `Attack ${def.name}`,
    extraStats: options.extraStats ?? [],
    bonus: options.bonus ?? 0,
    bonusDamage: options.bonusDamage ?? 0,
    cell: enemy.location,
    enemy: enemy.uid,
    ...(options.source !== undefined ? { source: options.source } : {}),
  });
  const rogueBonus = rogueDef(rogue).attackBonusDamage?.({ state, rogue, enemy });
  if (rogueBonus) {
    test.bonusDamage += rogueBonus;
    test.boosts.push({
      card: null,
      rogueAbility: rogue.id,
      label: `${rogueDef(rogue).name}'s ability`,
      amount: 0,
      bonusDamage: rogueBonus,
      extraLocks: 0,
    });
  }
  const result = yield* runTest(state, rogue, test);
  const stillThere = state.enemies.includes(enemy);
  if (result.success && stillThere) {
    yield* damageEnemy(state, rogue, enemy, 1 + test.bonusDamage, options.mayChooseNotToKill);
    yield* damageDealt(state, rogue);
  } else if (
    !result.success &&
    stillThere &&
    def.retaliate &&
    !wasHidden &&
    rogue.status === "active"
  ) {
    yield* enemyAttack(state, enemy, rogue);
  }
  if (!(options.staysHidden && result.success)) unhide(state, rogue);
  return result.success;
}

/** What a Sneak must meet: the highest Awareness among enemies at and next to the rogue. Null when they can't Sneak: no enemy is near, or nobody can be hidden where they are. */
export function sneakTarget(state: GameState, rogue: RogueState): number | null {
  if (!rogue.location || !canHide(state, rogue)) return null;
  const cells = [rogue.location, ...neighbours(state, rogue.location)];
  const nearby = cells.flatMap((cell) => enemiesAt(state, cell));
  if (nearby.length === 0) return null;
  return Math.max(...nearby.map((e) => enemyAwareness(state, e)));
}

/** Sneaking: an Agility test against the highest nearby Awareness; success hides the rogue. */
export function* attemptSneak(
  state: GameState,
  rogue: RogueState,
  options: AttemptOptions = {},
): Gen<boolean> {
  const target = sneakTarget(state, rogue);
  if (target === null) return false;
  const test = newTest(state, rogue, {
    stat: "agility",
    target,
    kind: "sneak",
    label: options.label ?? "Sneak",
    extraStats: options.extraStats ?? [],
    bonus: options.bonus ?? 0,
    ...(options.source !== undefined ? { source: options.source } : {}),
  });
  const result = yield* runTest(state, rogue, test);
  if (result.success) hide(state, rogue);
  return result.success;
}

/** Enemies at or next to the rogue (targets for Mind tests against Awareness). */
export function nearbyEnemies(state: GameState, rogue: RogueState): Uid[] {
  return attackTargets(state, rogue, true);
}
