/** Lookups and small helpers over the game state. */
import { getCardDef, getLocationDef, getRogueDef } from "../content/registry.ts";
import type {
  CardDef,
  DangerDef,
  EnemyDef,
  LocationDef,
  PlayerCardDef,
  RogueDef,
} from "../defs.ts";
import { nextInt } from "../random.ts";
import type {
  CellId,
  EnemyState,
  GameEvent,
  GameState,
  LocationState,
  RogueId,
  RogueState,
  Uid,
} from "../types.ts";

export function log(state: GameState, event: GameEvent): void {
  state.log.push(event);
}

// ── Beats ─────────────────────────────────────────────────────────────────────

/** Hears of a beat. `from` is where its step began in the log; null for a `resultBeat`, which is a beat only if a test's result has yet to have one. */
type BeatListener = (state: GameState, from: number | null) => void;

let onBeat: BeatListener | null = null;

/**
 * Marks the end of a step the rules play on their own, with nobody asked: an
 * enemy has moved, an attack has landed, the Alarm has risen, an encounter
 * card has been resolved, Refresh is done. The state is whole at a beat, with
 * nothing half applied, so a driver that is recording can keep it as it stands
 * and a UI can show the game one step at a time. `from` is where in the log the
 * step began, which may be before a prompt it asked on the way (a window on an
 * enemy's attack, an encounter card's test): everything logged from there is
 * what the step did. A beat changes nothing: not the state, not the log, not
 * the RNG.
 */
export function beat(state: GameState, from: number): void {
  onBeat?.(state, from);
}

/**
 * Marks a moment when play moves on by itself after what may have been a test:
 * the tester died, or their injury's test at the end of the turn is done. If a test has just resolved and nothing has shown its
 * result, that is a beat, whose step is the test and what it did; otherwise it
 * is nothing. The driver does the same before a prompt (`Game`), so a rule
 * needs this only where no prompt comes first.
 */
export function resultBeat(state: GameState): void {
  onBeat?.(state, null);
}

/** Runs rules with every beat reported to `record`. */
export function recordingBeats<T>(record: BeatListener, run: () => T): T {
  const before = onBeat;
  onBeat = record;
  try {
    return run();
  } finally {
    onBeat = before;
  }
}

// ── Randomness ────────────────────────────────────────────────────────────────

export function randomInt(state: GameState, max: number): number {
  const [value, next] = nextInt(state.rng, max);
  state.rng = next;
  return value;
}

export function rollDie(state: GameState): number {
  const forced = state.forcedDice.shift();
  if (forced !== undefined) return forced;
  return randomInt(state, 6) + 1;
}

export function shuffle<T>(state: GameState, items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(state, i + 1);
    const a = items[i] as T;
    items[i] = items[j] as T;
    items[j] = a;
  }
}

export function pickRandom<T>(state: GameState, items: readonly T[]): T {
  if (items.length === 0) throw new Error("pickRandom: no items");
  return items[randomInt(state, items.length)] as T;
}

// ── Cards ─────────────────────────────────────────────────────────────────────

export function defOf(state: GameState, uid: Uid): CardDef {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card with uid ${uid}`);
  return getCardDef(card.defId);
}

export function playerDefOf(state: GameState, uid: Uid): PlayerCardDef {
  const def = defOf(state, uid);
  if (def.category !== "player") throw new Error(`${def.id} is not a player card`);
  return def;
}

export function enemyDefOf(state: GameState, uid: Uid): EnemyDef {
  const def = defOf(state, uid);
  if (def.category !== "enemy") throw new Error(`${def.id} is not an enemy`);
  return def;
}

export function dangerDefOf(state: GameState, uid: Uid): DangerDef {
  const def = defOf(state, uid);
  if (def.category !== "danger") throw new Error(`${def.id} is not a danger`);
  return def;
}

export function cardName(state: GameState, uid: Uid): string {
  return defOf(state, uid).name;
}

// ── Rogues ────────────────────────────────────────────────────────────────────

export function getRogue(state: GameState, id: RogueId): RogueState {
  const rogue = state.rogues.find((r) => r.id === id);
  if (!rogue) throw new Error(`No rogue ${id}`);
  return rogue;
}

export function rogueDef(rogue: RogueState): RogueDef {
  return getRogueDef(rogue.defId);
}

export function activeRogues(state: GameState): RogueState[] {
  return state.rogues.filter((r) => r.status === "active");
}

export function roguesAt(state: GameState, cell: CellId): RogueState[] {
  return activeRogues(state).filter((r) => r.location === cell);
}

export function isOver(state: GameState): boolean {
  return activeRogues(state).length === 0;
}

/** Whether an enemy ignores this rogue. */
export function isHiddenFrom(rogue: RogueState, enemy: EnemyState): boolean {
  return rogue.hidden || rogue.hiddenFrom.includes(enemy.uid);
}

/** Hidden in general, or from every enemy at the rogue's location (for "unless you are hidden"). */
export function isHiddenHere(state: GameState, rogue: RogueState): boolean {
  if (rogue.hidden) return true;
  const here = rogue.location ? enemiesAt(state, rogue.location) : [];
  return here.length > 0 && here.every((e) => rogue.hiddenFrom.includes(e.uid));
}

// ── Enemies ───────────────────────────────────────────────────────────────────

export function enemiesAt(state: GameState, cell: CellId): EnemyState[] {
  return state.enemies.filter((e) => e.location === cell);
}

export function getEnemy(state: GameState, uid: Uid): EnemyState {
  const enemy = state.enemies.find((e) => e.uid === uid);
  if (!enemy) throw new Error(`No enemy ${uid} in play`);
  return enemy;
}

export function enemyDef(enemy: EnemyState): EnemyDef {
  const def = getCardDef(enemy.defId);
  if (def.category !== "enemy") throw new Error(`${enemy.defId} is not an enemy`);
  return def;
}

// ── Locations and the map ─────────────────────────────────────────────────────

export function getLocation(state: GameState, cell: CellId): LocationState {
  const location = state.locations.find((l) => l.cell === cell);
  if (!location) throw new Error(`No location at ${cell}`);
  return location;
}

/** The side currently showing. */
export function visibleSide(location: LocationState): LocationDef {
  if (location.revealed || location.back === null) return getLocationDef(location.front);
  return getLocationDef(location.back);
}

export function locationDefense(location: LocationState): number {
  const front = getLocationDef(location.front);
  const back = location.back === null ? null : getLocationDef(location.back);
  const defense = location.revealed ? (front.defense ?? back?.defense) : (back ?? front).defense;
  if (defense === null || defense === undefined) {
    throw new Error(`Location at ${location.cell} has no Defense`);
  }
  return defense;
}

/** A printed lock count, scaled by the number of rogues the game started with. */
export function scaledLocks(state: GameState, locks: LocationDef["locks"]): number {
  if (!locks) return 0;
  return locks.perRogue ? locks.count * state.startingRogues : locks.count;
}

/** The map's connections, each pair once. */
export function connections(state: GameState): readonly [CellId, CellId][] {
  return state.connections;
}

/** Locations connected to a cell. */
export function neighbours(state: GameState, cell: CellId): CellId[] {
  const out: CellId[] = [];
  for (const [a, b] of state.connections) {
    if (a === cell) out.push(b);
    else if (b === cell) out.push(a);
  }
  return out;
}

export function isAdjacent(state: GameState, a: CellId, b: CellId): boolean {
  return neighbours(state, a).includes(b);
}

/** Steps from a cell to every reachable cell, ignoring locks. */
export function distancesFrom(state: GameState, from: CellId): Map<CellId, number> {
  const distances = new Map<CellId, number>([[from, 0]]);
  const queue = [from];
  while (queue.length > 0) {
    const cell = queue.shift() as CellId;
    const d = distances.get(cell) as number;
    for (const next of neighbours(state, cell)) {
      if (!distances.has(next)) {
        distances.set(next, d + 1);
        queue.push(next);
      }
    }
  }
  return distances;
}

/** The nearest of several cells; ties broken at random. Null if none is reachable. */
export function nearest(state: GameState, from: CellId, cells: CellId[]): CellId | null {
  const distances = distancesFrom(state, from);
  let best: CellId[] = [];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const cell of cells) {
    const d = distances.get(cell);
    if (d === undefined) continue;
    if (d < bestDistance) {
      best = [cell];
      bestDistance = d;
    } else if (d === bestDistance) {
      best.push(cell);
    }
  }
  return best.length === 0 ? null : pickRandom(state, best);
}

/** The first step on a random shortest path from one cell to another. */
export function stepToward(state: GameState, from: CellId, to: CellId): CellId | null {
  if (from === to) return null;
  const toTarget = distancesFrom(state, to);
  const here = toTarget.get(from);
  if (here === undefined) return null;
  const steps = neighbours(state, from).filter((n) => toTarget.get(n) === here - 1);
  return steps.length === 0 ? null : pickRandom(state, steps);
}
