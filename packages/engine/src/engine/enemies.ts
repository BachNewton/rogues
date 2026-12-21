/** Enemies: spawning, damage, defeat, and the threat phase's movement and attacks. */
import type { CellId, EnemyState, GameState, RogueState, Uid } from "../types.ts";
import { dealDamage, toDiscard } from "./effects.ts";
import { confirm, type Gen } from "./prompt.ts";
import {
  activeRogues,
  beat,
  enemyDef,
  getEnemy,
  isHiddenFrom,
  log,
  nearest,
  neighbours,
  pickRandom,
  stepToward,
} from "./state.ts";
import { findIn, moveCard, SET_ASIDE } from "./zones.ts";

/** Puts an enemy card into play at a cell, from wherever it is. */
export function spawnEnemy(state: GameState, uid: Uid, cell: CellId): EnemyState {
  moveCard(state, uid, { kind: "enemies", cell });
  return getEnemy(state, uid);
}

/** Puts a set-aside enemy into play. Null if it isn't set aside: already in play, or gone for good. */
export function spawnFromSetAside(
  state: GameState,
  defId: string,
  cell: CellId,
): EnemyState | null {
  const uid = findIn(state, SET_ASIDE, defId);
  if (uid === null) return null;
  return spawnEnemy(state, uid, cell);
}

export function enemyHealth(state: GameState, enemy: EnemyState): number {
  return enemyDef(enemy).health(state);
}

function leavePlay(state: GameState, enemy: EnemyState): void {
  toDiscard(state, enemy.uid, { kind: "enemies", cell: enemy.location });
  for (const rogue of state.rogues) {
    rogue.hiddenFrom = rogue.hiddenFrom.filter((uid) => uid !== enemy.uid);
  }
}

/** Discards an enemy without defeating it (They Went That Way). */
export function discardEnemy(state: GameState, enemy: EnemyState): void {
  log(state, { type: "enemyDiscarded", enemy: enemy.uid });
  leavePlay(state, enemy);
}

/**
 * Deals damage to an enemy. Returns whether it was defeated. With
 * `mayChooseNotToKill`, the attacker chooses whether a defeat counts as a kill.
 */
export function* damageEnemy(
  state: GameState,
  attacker: RogueState,
  enemy: EnemyState,
  amount: number,
  mayChooseNotToKill = false,
): Gen<boolean> {
  enemy.damage += amount;
  log(state, { type: "enemyDamaged", enemy: enemy.uid, amount });
  if (enemy.damage < enemyHealth(state, enemy)) return false;
  const def = enemyDef(enemy);
  const killed = mayChooseNotToKill
    ? !(yield* confirm(attacker.id, `Spare ${def.name}? (Doesn't count as a kill.)`))
    : true;
  if (killed && def.traits.includes("Human")) state.humansKilled++;
  state.defeated.push(enemy.uid);
  log(state, { type: "enemyDefeated", enemy: enemy.uid, killed });
  leavePlay(state, enemy);
  return true;
}

export function* enemyAttack(state: GameState, enemy: EnemyState, rogue: RogueState): Gen {
  const def = enemyDef(enemy);
  log(state, { type: "enemyAttacked", enemy: enemy.uid, rogue: rogue.id });
  if (def.onAttack) yield* def.onAttack(state, enemy);
  yield* dealDamage(state, rogue, def.damage, "enemy");
}

/** Rogues this enemy can see: not hidden from it. */
export function seenBy(state: GameState, enemy: EnemyState): RogueState[] {
  return activeRogues(state).filter((r) => r.location !== null && !isHiddenFrom(r, enemy));
}

/** Moves an enemy as the threat phase does, and says whether it moved. */
function moveEnemy(state: GameState, enemy: EnemyState): boolean {
  const def = enemyDef(enemy);
  if (def.canMove && !def.canMove(state)) return false;
  const visible = seenBy(state, enemy);
  if (visible.some((r) => r.location === enemy.location)) return false;

  let to: CellId | null = null;
  if (def.hunter?.(state)) {
    const target = nearest(
      state,
      enemy.location,
      visible.map((r) => r.location as CellId),
    );
    if (target) to = stepToward(state, enemy.location, target);
  } else {
    const adjacent = neighbours(state, enemy.location).filter((cell) =>
      visible.some((r) => r.location === cell),
    );
    if (adjacent.length > 0) to = pickRandom(state, adjacent);
  }
  if (!to) return false;
  log(state, { type: "enemyMoved", enemy: enemy.uid, from: enemy.location, to });
  enemy.location = to;
  return true;
}

/**
 * Threat phase, part one: every enemy moves, then every enemy attacks the
 * rogues it sees at its location. Each move and each attack is a beat of its
 * own; a step in which nothing moves, or nothing attacks, is one beat. `from`
 * is where the first of them began in the log.
 */
export function* enemiesMoveAndAttack(state: GameState, from = state.log.length): Gen {
  let began = from;
  const beatHere = () => {
    beat(state, began);
    began = state.log.length;
  };
  log(state, { type: "threatStep", step: "move" });
  let moved = false;
  for (const enemy of [...state.enemies]) {
    if (!moveEnemy(state, enemy)) continue;
    moved = true;
    beatHere();
  }
  if (!moved) beatHere();
  log(state, { type: "threatStep", step: "attack" });
  let attacked = false;
  for (const enemy of [...state.enemies]) {
    for (const rogue of seenBy(state, enemy)) {
      if (rogue.location === enemy.location && rogue.status === "active") {
        yield* enemyAttack(state, enemy, rogue);
        attacked = true;
        beatHere();
      }
    }
  }
  if (!attacked) beatHere();
}
