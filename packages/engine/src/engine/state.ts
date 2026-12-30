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
  Favours,
  GameEvent,
  GameState,
  LocationState,
  RogueId,
  RogueState,
  Stat,
  Uid,
} from "../types.ts";

/** Hears of an event just logged, with the state as it stands. */
type LogListener = (state: GameState, event: GameEvent) => void;

let onLog: LogListener | null = null;

/**
 * Logs an event. A driver that is recording keeps the state beside each one, so
 * an event is logged once the change it describes is applied in full: with
 * every field it changes set, and before anything else changes. The exceptions
 * announce what comes next (`cardMoved` in `types.ts` lists those that explain
 * a move). An event is never changed once it is logged.
 */
export function log(state: GameState, event: GameEvent): void {
  state.log.push(event);
  onLog?.(state, event);
}

/** Runs rules with every event they log reported to `record`, on whichever state it was logged. */
export function recordingEvents<T>(record: LogListener, run: () => T): T {
  const before = onLog;
  onLog = record;
  try {
    return run();
  } finally {
    onLog = before;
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

export const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  mind: "Mind",
};

/** A danger in front of a rogue, and what it does there. */
export interface Burden {
  uid: Uid;
  def: DangerDef;
  does: NonNullable<DangerDef["onRogue"]>;
}

/** The dangers in front of a rogue (Sprained Ankle, Loaded Dice), in the order they came into play. */
export function burdensOn(state: GameState, rogue: RogueState): Burden[] {
  return rogue.inPlay.flatMap(({ uid }) => {
    const def = defOf(state, uid);
    return def.category === "danger" && def.onRogue ? [{ uid, def, does: def.onRogue }] : [];
  });
}

/** The injuries among them, which can be treated. */
export function injuriesOn(state: GameState, rogue: RogueState): Burden[] {
  return burdensOn(state, rogue).filter(({ def }) => isInjury(def));
}

export function isInjury(def: CardDef): boolean {
  return def.category === "danger" && def.subtype === "Injury";
}

/** Whether it is this rogue's own turn. */
export function onOwnTurn(state: GameState, rogue: RogueState): boolean {
  return state.phase === "turns" && state.activeRogue === rogue.id;
}

export function activeRogues(state: GameState): RogueState[] {
  return state.rogues.filter((r) => r.status === "active");
}

/**
 * Who the turn goes to when the active rogue holds it or finishes it: the next
 * rogue after them in seat order, round and round, who is still in the game and
 * hasn't taken their turn this round. Null when there is nobody else, or when
 * it is nobody's turn.
 */
export function nextRogue(state: GameState): RogueId | null {
  const at = state.rogues.findIndex((r) => r.id === state.activeRogue);
  if (at < 0) return null;
  const after = [...state.rogues.slice(at + 1), ...state.rogues.slice(0, at)];
  return after.find((r) => r.status === "active" && r.turn !== "done")?.id ?? null;
}

export function roguesAt(state: GameState, cell: CellId): RogueState[] {
  return activeRogues(state).filter((r) => r.location === cell);
}

export function isOver(state: GameState): boolean {
  return activeRogues(state).length === 0;
}

// ── Enemies ───────────────────────────────────────────────────────────────────

/** Rolls which way an enemy's ties go, for the round. */
export function rollFavours(state: GameState): Favours {
  const rogues = state.rogues.map((r) => r.id);
  const rooms = state.locations.map((l) => l.cell);
  shuffle(state, rogues);
  shuffle(state, rooms);
  return { rogues, rooms };
}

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

/** What the room an enemy is in adds to its Defense and Awareness: the room's own rule, once face up (Pact Altar), and the enemy's (Harlowe). */
function roomBonus(state: GameState, enemy: EnemyState): number {
  const location = getLocation(state, enemy.location);
  const { strongerIn } = enemyDef(enemy);
  const own = strongerIn?.type === getLocationDef(location.front).type ? strongerIn.by : 0;
  return (visibleSide(location).enemyBonus ?? 0) + own;
}

/** What an attack on an enemy must meet, where it is now. */
export function enemyDefense(state: GameState, enemy: EnemyState): number {
  return enemyDef(enemy).defense + roomBonus(state, enemy);
}

/** What getting past an enemy unseen must meet, where it is now. */
export function enemyAwareness(state: GameState, enemy: EnemyState): number {
  return enemyDef(enemy).awareness + roomBonus(state, enemy);
}

/** Whether a rogue can be hidden where they are: not in Empty Hall. */
export function canHide(state: GameState, rogue: RogueState): boolean {
  return !rogue.location || !visibleSide(getLocation(state, rogue.location)).noHiding;
}

/** Whether a rogue is Unseen: hidden, or with no enemy at their location or a connected one. */
export function isUnseen(state: GameState, rogue: RogueState): boolean {
  if (rogue.hidden || !rogue.location) return true;
  return [rogue.location, ...neighbours(state, rogue.location)].every(
    (cell) => enemiesAt(state, cell).length === 0,
  );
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

/** The cells whose showing side is of this type: "Exit", "Alley". A face-down card's type says it is unrevealed, so it isn't among them. */
export function cellsOfType(state: GameState, type: string): CellId[] {
  return state.locations.filter((l) => visibleSide(l).type === type).map((l) => l.cell);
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

/** Those of several cells that are nearest and equally so, repeats kept; none if none is reachable. */
export function allNearest(state: GameState, from: CellId, cells: CellId[]): CellId[] {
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
  return best;
}

/** The nearest of several cells; ties broken at random. Null if none is reachable. */
export function nearest(state: GameState, from: CellId, cells: CellId[]): CellId | null {
  const best = allNearest(state, from, cells);
  return best.length === 0 ? null : pickRandom(state, best);
}

/** The first step of every shortest path from one cell to another; none if they are the same or unconnected. */
export function stepsToward(state: GameState, from: CellId, to: CellId): CellId[] {
  if (from === to) return [];
  const toTarget = distancesFrom(state, to);
  const here = toTarget.get(from);
  if (here === undefined) return [];
  return neighbours(state, from).filter((n) => toTarget.get(n) === here - 1);
}
