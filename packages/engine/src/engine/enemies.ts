/** Enemies: spawning, damage, defeat, and the threat phase's movement and attacks. */
import type { CellId, EnemyState, GameState, RogueState, Uid } from "../types.ts";
import { dealDamage, toDiscard } from "./effects.ts";
import { type Keeper, keptBy, keptOut } from "./leaving.ts";
import { settlingObjectives } from "./objectives.ts";
import { confirm, type Gen } from "./prompt.ts";
import {
  activeRogues,
  allNearest,
  enemyDef,
  getEnemy,
  log,
  neighbours,
  pickRandom,
  stepsToward,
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
}

/** Discards an enemy without defeating it (They Went That Way). */
export function discardEnemy(state: GameState, enemy: EnemyState): void {
  settlingObjectives(state, () => {
    log(state, { type: "enemyDiscarded", enemy: enemy.uid });
    leavePlay(state, enemy);
  });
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
  settlingObjectives(state, () => {
    if (killed && def.traits.includes("Human")) state.humansKilled++;
    state.defeated.push(enemy.uid);
    log(state, { type: "enemyDefeated", enemy: enemy.uid, killed });
    leavePlay(state, enemy);
  });
  return true;
}

export function* enemyAttack(state: GameState, enemy: EnemyState, rogue: RogueState): Gen {
  const def = enemyDef(enemy);
  log(state, { type: "enemyAttacked", enemy: enemy.uid, rogue: rogue.id });
  if (def.onAttack) yield* def.onAttack(state, enemy);
  yield* dealDamage(state, rogue, def.damage, "enemy");
}

/** The rogues enemies can see: those on the map who aren't hidden. */
export function visibleRogues(state: GameState): RogueState[] {
  return activeRogues(state).filter((r) => r.location !== null && !r.hidden);
}

/** Takes an enemy on the map to another cell, unless something keeps it in its room or out of that one. */
export function moveEnemyTo(state: GameState, enemy: EnemyState, to: CellId): void {
  if (keptBy(state, { enemy }) || keptOut(state, enemy, to)) return;
  const from = enemy.location;
  enemy.location = to;
  log(state, { type: "enemyMoved", enemy: enemy.uid, from, to });
}

/** Whether an enemy can be taken to another room now: neither its own card nor anything else keeps it in its own, or out of that one. */
export function canBeMoved(state: GameState, enemy: EnemyState, to: CellId): boolean {
  return (
    enemyDef(enemy).canMove?.(state) !== false &&
    keptBy(state, { enemy }) === null &&
    keptOut(state, enemy, to) === null
  );
}

/** The rooms a Hunter can step into on its way to another: the first of every shortest way there, less those it is kept out of. */
export function openSteps(state: GameState, enemy: EnemyState, to: CellId): CellId[] {
  return stepsToward(state, enemy.location, to).filter(
    (cell) => keptOut(state, enemy, cell) === null,
  );
}

/** What an enemy does when enemies move, up to what is picked at random. */
export type MovePlan =
  /** A rogue it sees is in its room, its card keeps it still, or there is no rogue to go to. */
  | { kind: "stays"; why: "attacks" | "cantMove" | "noRogue" }
  /** Something other than its own card keeps it in its room (Lure, Grav). */
  | { kind: "stays"; why: "kept"; keeper: Keeper }
  /** Every room it would go to is closed to it (Grav); `cell` is the first of them. */
  | { kind: "stays"; why: "keptOut"; keeper: Keeper; cell: CellId }
  /** It moves into one of these rooms, connected to its own, where it sees a rogue. */
  | { kind: "enters"; cells: CellId[] }
  /** A Hunter: it moves a step (`openSteps`) toward one of these rooms, a room for each of the nearest rogues it sees. */
  | { kind: "hunts"; targets: CellId[] };

/** The rule for an enemy's move. It only reads the state: `moveEnemy` makes the random picks. */
export function planMove(state: GameState, enemy: EnemyState): MovePlan {
  const def = enemyDef(enemy);
  const visible = visibleRogues(state);
  /** It stays, with none of the rooms it would go to open to it. */
  const shutOut = ([cell]: CellId[]): MovePlan => {
    const by = cell === undefined ? null : keptOut(state, enemy, cell);
    return cell !== undefined && by
      ? { kind: "stays", why: "keptOut", keeper: by, cell }
      : { kind: "stays", why: "noRogue" };
  };
  if (visible.some((r) => r.location === enemy.location)) return { kind: "stays", why: "attacks" };
  if (def.canMove && !def.canMove(state)) return { kind: "stays", why: "cantMove" };
  const keeper = keptBy(state, { enemy });
  if (keeper) return { kind: "stays", why: "kept", keeper };
  if (def.hunter?.(state)) {
    const targets = allNearest(
      state,
      enemy.location,
      visible.map((r) => r.location as CellId),
    );
    const open = targets.filter((cell) => openSteps(state, enemy, cell).length > 0);
    if (open.length > 0) return { kind: "hunts", targets: open };
    return shutOut(targets.flatMap((cell) => stepsToward(state, enemy.location, cell)));
  }
  const cells = neighbours(state, enemy.location).filter((cell) =>
    visible.some((r) => r.location === cell),
  );
  const open = cells.filter((cell) => keptOut(state, enemy, cell) === null);
  return open.length > 0 ? { kind: "enters", cells: open } : shutOut(cells);
}

/** Moves an enemy as the threat phase does. */
function moveEnemy(state: GameState, enemy: EnemyState): void {
  const plan = planMove(state, enemy);
  if (plan.kind === "stays") return;
  const cells =
    plan.kind === "hunts" ? openSteps(state, enemy, pickRandom(state, plan.targets)) : plan.cells;
  moveEnemyTo(state, enemy, pickRandom(state, cells));
}

/** Threat phase, part one: every enemy moves, then every enemy attacks the rogues it sees at its location. */
export function* enemiesMoveAndAttack(state: GameState): Gen {
  log(state, { type: "threatStep", step: "move" });
  for (const enemy of [...state.enemies]) moveEnemy(state, enemy);
  log(state, { type: "threatStep", step: "attack" });
  for (const enemy of [...state.enemies]) {
    for (const rogue of visibleRogues(state)) {
      if (rogue.location === enemy.location && rogue.status === "active") {
        yield* enemyAttack(state, enemy, rogue);
      }
    }
  }
}
