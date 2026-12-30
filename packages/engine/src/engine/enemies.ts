/** Enemies: spawning, damage, defeat, and the threat phase's movement and attacks. */
import type {
  CellId,
  EnemyState,
  GameEvent,
  GameState,
  RogueId,
  RogueState,
  ThreatStep,
  Uid,
} from "../types.ts";
import { dealDamage, raiseAlarm, toDiscard } from "./effects.ts";
import { type Keeper, keptBy, keptOut } from "./leaving.ts";
import { settlingObjectives } from "./objectives.ts";
import { confirm, type Gen } from "./prompt.ts";
import {
  activeRogues,
  allNearest,
  burdensOn,
  defOf,
  enemyDef,
  getEnemy,
  getLocation,
  getRogue,
  log,
  neighbours,
  stepsToward,
  visibleSide,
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

/** Puts the next of the scenario's bosses into play. They were set aside in random order, so which one is anyone's guess. */
export function bossAppears(state: GameState, cell: CellId): void {
  const next = state.setAside.find((uid) => {
    const def = defOf(state, uid);
    return def.category === "enemy" && def.boss;
  });
  if (next !== undefined) spawnEnemy(state, next, cell);
}

/** A boss defeated or subverted earns what the location they were at gives for it (Smugglers Den). */
function bossBeaten(state: GameState, enemy: EnemyState): void {
  const { name, bossXp } = visibleSide(getLocation(state, enemy.location));
  if (!enemyDef(enemy).boss || !bossXp) return;
  state.bonusXp += bossXp;
  log(state, { type: "xp", amount: bossXp, reason: `Beat the boss at the ${name}` });
}

/** How far along subverting an enemy is; null for one who can't be. */
export function subversion(
  state: GameState,
  enemy: EnemyState,
): { done: number; of: number } | null {
  const { subverted } = enemyDef(enemy);
  if (!subverted) return null;
  return { done: enemy.subverted ?? 0, of: subverted === "once" ? 1 : state.startingRogues };
}

/** Takes one step toward subverting an enemy. The last one takes it out of play, neither killed nor defeated. */
export function subvert(state: GameState, enemy: EnemyState): void {
  const steps = subversion(state, enemy);
  if (!steps) throw new Error(`${enemy.defId} can't be subverted`);
  const done = steps.done + 1;
  enemy.subverted = done;
  if (done < steps.of) {
    log(state, { type: "subverting", enemy: enemy.uid, done, of: steps.of });
    return;
  }
  settlingObjectives(state, () => {
    log(state, { type: "enemySubverted", enemy: enemy.uid });
    leavePlay(state, enemy);
  });
  bossBeaten(state, enemy);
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
 * What it costs the attacker (`damageDealt`) is the caller's to bring about,
 * once the attack or the card that dealt it is over.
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
    if (killed && def.traits.includes("Human") && !def.boss) state.humansKilled++;
    state.defeated.push(enemy.uid);
    log(state, { type: "enemyDefeated", enemy: enemy.uid, killed });
    leavePlay(state, enemy);
  });
  bossBeaten(state, enemy);
  return true;
}

/** What dealing damage to an enemy brings on the rogue who did, from the dangers in front of them (Dig Two Graves). */
export function* damageDealt(state: GameState, rogue: RogueState): Gen {
  for (const { uid, does } of burdensOn(state, rogue)) {
    if (!does.onDamageDealt || rogue.status !== "active") continue;
    log(state, { type: "dangerActed", card: uid, rogue: rogue.id });
    yield* does.onDamageDealt({ state, rogue, uid });
  }
}

/** An enemy makes one attack, on one rogue; `leaving`, because they are moving out of its room. */
export function* enemyAttack(
  state: GameState,
  enemy: EnemyState,
  rogue: RogueState,
  { leaving = false } = {},
): Gen {
  yield* strike(state, enemy, rogue, leaving);
  attacked(state, enemy);
}

/** An enemy that is discarded when it attacks goes, whatever came of the attack (Hit Man). */
function attacked(state: GameState, enemy: EnemyState): void {
  if (enemyDef(enemy).leavesAfterAttack) discardEnemy(state, enemy);
}

function* strike(state: GameState, enemy: EnemyState, rogue: RogueState, leaving = false): Gen {
  const def = enemyDef(enemy);
  log(state, {
    type: "enemyAttacked",
    enemy: enemy.uid,
    rogue: rogue.id,
    ...(leaving ? { leaving } : {}),
  });
  if (def.attackRaisesAlarm) yield* raiseAlarm(state, def.attackRaisesAlarm);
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

/** Whether an enemy goes somewhere when enemies move, and where. */
export type MovePlan =
  /** A rogue it sees is in its room, its card keeps it still, or there is no rogue to go to. */
  | { kind: "stays"; why: "attacks" | "cantMove" | "noRogue" }
  /** Something other than its own card keeps it in its room (Lure, Grav). */
  | { kind: "stays"; why: "kept"; keeper: Keeper }
  /** Every room it would go to is closed to it (Grav); `cell` is the first of them. */
  | { kind: "stays"; why: "keptOut"; keeper: Keeper; cell: CellId }
  /** It moves into a connected room where it sees a rogue. */
  | { kind: "enters"; to: CellId }
  /** A Hunter: it moves to `to`, a step toward `target`, the room of the nearest rogue it sees. */
  | { kind: "hunts"; to: CellId; target: CellId };

/** Whichever of several an enemy favours this round. */
function favourite<T>(order: readonly T[], among: readonly T[]): T {
  const first = order.find((x) => among.includes(x));
  if (first === undefined) throw new Error("favourite: none of them is in the order");
  return first;
}

/** The rule for an enemy's move, from the state alone: its ties are already settled, by its `favours`. */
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
    if (open.length === 0) {
      return shutOut(targets.flatMap((cell) => stepsToward(state, enemy.location, cell)));
    }
    const nearest = visible.filter((r) => open.includes(r.location as CellId)).map((r) => r.id);
    const target = getRogue(state, favourite(enemy.favours.rogues, nearest)).location as CellId;
    const to = favourite(enemy.favours.rooms, openSteps(state, enemy, target));
    return { kind: "hunts", to, target };
  }
  const cells = neighbours(state, enemy.location).filter((cell) =>
    visible.some((r) => r.location === cell),
  );
  const open = cells.filter((cell) => keptOut(state, enemy, cell) === null);
  return open.length > 0
    ? { kind: "enters", to: favourite(enemy.favours.rooms, open) }
    : shutOut(cells);
}

/** The threat phase's step being played, from the log; null outside the threat phase. */
export function threatStepNow(state: GameState): ThreatStep | null {
  if (state.phase !== "threat") return null;
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i];
    if (e?.type === "threatStep") return e.step;
    if (e?.type === "phase") break;
  }
  return null;
}

/** What the threat step being played has logged. */
function thisStep(state: GameState): GameEvent[] {
  return state.log.slice(state.log.findLastIndex((e) => e.type === "threatStep"));
}

/** Whether an enemy's move this round is still to come. */
export function stillToMove(state: GameState, enemy: EnemyState): boolean {
  const step = threatStepNow(state);
  if (step === null) return true;
  return (
    step === "move" &&
    !thisStep(state).some((e) => e.type === "enemyMoved" && e.enemy === enemy.uid)
  );
}

/** The rogues an enemy still has to attack this round, if it is at `cell` when enemies attack and they all live to see it. */
export function stillToAttack(state: GameState, enemy: EnemyState, cell: CellId): RogueState[] {
  const step = threatStepNow(state);
  if (step === "alarm" || step === "threats") return [];
  const attacked =
    step === "attack"
      ? thisStep(state).flatMap((e) =>
          e.type === "enemyAttacked" && e.enemy === enemy.uid ? [e.rogue] : [],
        )
      : [];
  return visibleRogues(state).filter((r) => r.location === cell && !attacked.includes(r.id));
}

/** The damage of the attack being resolved, on its rogue, who may still answer it; null when none is. */
function blowUnderWay(state: GameState): { rogue: RogueId; damage: number } | null {
  if (threatStepNow(state) !== "attack") return null;
  const events = thisStep(state);
  const at = events.findLastIndex((e) => e.type === "enemyAttacked");
  const attack = events[at];
  if (attack?.type !== "enemyAttacked") return null;
  const settled = events
    .slice(at)
    .some((e) => (e.type === "damage" || e.type === "damagePrevented") && e.rogue === attack.rogue);
  const enemy = state.enemies.find((e) => e.uid === attack.enemy);
  return settled || !enemy ? null : { rogue: attack.rogue, damage: enemyDef(enemy).damage };
}

/**
 * The attacks still to come this round if nothing changes before them, in the
 * order `enemiesMoveAndAttack` makes them, each enemy attacking where its move
 * leaves it. Every one is taken to land, so a rogue the ones before have killed
 * is attacked no more. What an Alarm threshold does is left out: nobody is told
 * that before the Alarm reaches it.
 */
export function attacksToCome(state: GameState): { enemy: Uid; rogue: RogueId }[] {
  const health = new Map(state.rogues.map((r) => [r.id, r.health]));
  const hurt = (rogue: RogueId, damage: number) =>
    health.set(rogue, (health.get(rogue) ?? 0) - damage);
  const blow = blowUnderWay(state);
  if (blow) hurt(blow.rogue, blow.damage);
  return state.enemies.flatMap((enemy) => {
    const plan = stillToMove(state, enemy) ? planMove(state, enemy) : null;
    const cell = plan && plan.kind !== "stays" ? plan.to : enemy.location;
    const alive = stillToAttack(state, enemy, cell).filter((r) => (health.get(r.id) ?? 0) > 0);
    for (const { id } of alive) hurt(id, enemyDef(enemy).damage);
    return alive.map(({ id }) => ({ enemy: enemy.uid, rogue: id }));
  });
}

/** Moves an enemy as the threat phase does. */
function moveEnemy(state: GameState, enemy: EnemyState): void {
  const plan = planMove(state, enemy);
  if (plan.kind !== "stays") moveEnemyTo(state, enemy, plan.to);
}

/** Threat phase, part one: every enemy moves, then every enemy attacks the rogues it sees at its location. */
export function* enemiesMoveAndAttack(state: GameState): Gen {
  log(state, { type: "threatStep", step: "move" });
  for (const enemy of [...state.enemies]) moveEnemy(state, enemy);
  log(state, { type: "threatStep", step: "attack" });
  for (const enemy of [...state.enemies]) {
    let struck = false;
    for (const rogue of visibleRogues(state)) {
      if (rogue.location === enemy.location && rogue.status === "active") {
        yield* strike(state, enemy, rogue);
        struck = true;
      }
    }
    if (struck) attacked(state, enemy);
  }
}
