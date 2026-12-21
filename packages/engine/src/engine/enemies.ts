/** Enemies: spawning, damage, defeat, and the threat phase's movement and attacks. */
import type { CellId, EnemyState, GameState, RogueState, Uid } from "../types.ts";
import { dealDamage, removeFrom, toDiscard } from "./effects.ts";
import { confirm, type Gen } from "./prompt.ts";
import {
  activeRogues,
  enemyDef,
  isHiddenFrom,
  log,
  nearest,
  neighbours,
  pickRandom,
  stepToward,
} from "./state.ts";

export function spawnEnemy(state: GameState, uid: Uid, cell: CellId): EnemyState {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card ${uid}`);
  const enemy: EnemyState = { uid, defId: card.defId, location: cell, damage: 0 };
  state.enemies.push(enemy);
  log(state, { type: "enemySpawned", enemy: uid, cell });
  return enemy;
}

/** Puts a set-aside enemy into play. Null if it isn't set aside: already in play, or gone for good. */
export function spawnFromSetAside(
  state: GameState,
  defId: string,
  cell: CellId,
): EnemyState | null {
  const uid = state.setAside.find((u) => state.cards[u]?.defId === defId);
  if (uid === undefined) return null;
  state.setAside = state.setAside.filter((u) => u !== uid);
  return spawnEnemy(state, uid, cell);
}

export function enemyHealth(state: GameState, enemy: EnemyState): number {
  return enemyDef(enemy).health(state);
}

function leavePlay(state: GameState, enemy: EnemyState): void {
  removeFrom(state.enemies, enemy);
  toDiscard(state, enemy.uid);
  for (const rogue of state.rogues) {
    rogue.hiddenFrom = rogue.hiddenFrom.filter((uid) => uid !== enemy.uid);
  }
}

/** Discards an enemy without defeating it (They Went That Way). */
export function discardEnemy(state: GameState, enemy: EnemyState): void {
  leavePlay(state, enemy);
  log(state, { type: "enemyDiscarded", enemy: enemy.uid });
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
  leavePlay(state, enemy);
  log(state, { type: "enemyDefeated", enemy: enemy.uid, killed });
  return true;
}

export function* enemyAttack(state: GameState, enemy: EnemyState, rogue: RogueState): Gen {
  const def = enemyDef(enemy);
  log(state, { type: "enemyAttacked", enemy: enemy.uid, rogue: rogue.id });
  if (def.onAttack) yield* def.onAttack(state, enemy);
  yield* dealDamage(state, rogue, def.damage, "enemy");
}

/** Rogues this enemy can see: not hidden from it. */
function seenBy(state: GameState, enemy: EnemyState): RogueState[] {
  return activeRogues(state).filter((r) => r.location !== null && !isHiddenFrom(r, enemy));
}

function moveEnemy(state: GameState, enemy: EnemyState): void {
  const def = enemyDef(enemy);
  if (def.canMove && !def.canMove(state)) return;
  const visible = seenBy(state, enemy);
  if (visible.some((r) => r.location === enemy.location)) return;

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
  if (to) {
    log(state, { type: "enemyMoved", enemy: enemy.uid, from: enemy.location, to });
    enemy.location = to;
  }
}

/** Threat phase, part one: every enemy moves, then every enemy attacks the rogues it sees at its location. */
export function* enemiesMoveAndAttack(state: GameState): Gen {
  for (const enemy of [...state.enemies]) moveEnemy(state, enemy);
  for (const enemy of [...state.enemies]) {
    for (const rogue of seenBy(state, enemy)) {
      if (rogue.location === enemy.location && rogue.status === "active") {
        yield* enemyAttack(state, enemy, rogue);
      }
    }
  }
}
