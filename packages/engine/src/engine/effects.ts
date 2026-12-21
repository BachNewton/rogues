/** The basic changes rules and cards make to the game. */
import { getLocationDef, getScenario } from "../content/registry.ts";
import type { CellId, GameState, RogueState, Uid } from "../types.ts";
import type { Gen } from "./prompt.ts";
import {
  defOf,
  enemiesAt,
  enemyDef,
  getLocation,
  getRogue,
  isAdjacent,
  isHiddenFrom,
  log,
  rogueDef,
} from "./state.ts";
import { openWindow } from "./windows.ts";

// ── Cards ─────────────────────────────────────────────────────────────────────

/** Draws cards; each draw from an empty deck deals 1 damage instead. */
export function* drawCards(state: GameState, rogue: RogueState, count: number): Gen {
  let drawn = 0;
  for (let i = 0; i < count && rogue.status === "active"; i++) {
    const uid = rogue.deck.pop();
    if (uid === undefined) {
      log(state, { type: "fatigue", rogue: rogue.id });
      yield* dealDamage(state, rogue, 1, "fatigue");
    } else {
      rogue.hand.push(uid);
      drawn++;
    }
  }
  if (drawn > 0) log(state, { type: "drew", rogue: rogue.id, count: drawn });
}

/**
 * Puts a card where it goes when it leaves play: its owner's discard pile, the
 * encounter discard, or, for a scenario card, out of the game.
 */
export function toDiscard(state: GameState, uid: Uid): void {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card ${uid}`);
  if (card.owner !== null) getRogue(state, card.owner).discard.push(uid);
  else if (card.scenario) state.removed.push(uid);
  else state.encounterDiscard.push(uid);
}

export function discardFromHand(state: GameState, rogue: RogueState, uid: Uid): void {
  removeFrom(rogue.hand, uid);
  toDiscard(state, uid);
  log(state, { type: "discarded", rogue: rogue.id, card: uid });
}

/** Takes a card out of a rogue's play area into the right discard pile. */
export function discardFromPlay(state: GameState, rogue: RogueState, uid: Uid): void {
  const index = rogue.inPlay.findIndex((c) => c.uid === uid);
  if (index === -1) throw new Error(`Card ${uid} is not in play for ${rogue.id}`);
  rogue.inPlay.splice(index, 1);
  toDiscard(state, uid);
  log(state, { type: "discarded", rogue: rogue.id, card: uid });
}

export function removeFrom<T>(items: T[], item: T): void {
  const index = items.indexOf(item);
  if (index === -1) throw new Error("removeFrom: item not found");
  items.splice(index, 1);
}

/** What an event costs this rogue right now. */
export function playCost(state: GameState, rogue: RogueState, uid: Uid): number {
  const def = defOf(state, uid);
  if (def.category !== "player") return 0;
  const discount = def.type === "event" ? (rogueDef(rogue).eventDiscount?.(rogue) ?? 0) : 0;
  return Math.max(0, def.cost - discount);
}

// ── Gear, health, alarm ───────────────────────────────────────────────────────

export function gainGear(state: GameState, rogue: RogueState, amount: number): void {
  rogue.gear += amount;
  log(state, { type: "gear", rogue: rogue.id, amount });
}

export function loseGear(state: GameState, rogue: RogueState, amount: number): void {
  const lost = Math.min(rogue.gear, amount);
  rogue.gear -= lost;
  if (lost > 0) log(state, { type: "gear", rogue: rogue.id, amount: -lost });
}

export function* dealDamage(
  state: GameState,
  rogue: RogueState,
  amount: number,
  source: "enemy" | "danger" | "fatigue" | "other",
): Gen {
  if (amount <= 0 || rogue.status !== "active") return;
  const trigger = {
    kind: "wouldTakeDamage" as const,
    rogue: rogue.id,
    amount,
    source,
    prevented: false,
  };
  yield* openWindow(state, trigger);
  if (trigger.prevented) {
    log(state, { type: "damagePrevented", rogue: rogue.id });
    return;
  }
  rogue.health -= amount;
  log(state, { type: "damage", rogue: rogue.id, amount, source });
  if (rogue.health <= 0) {
    rogue.health = 0;
    rogue.status = "dead";
    rogue.location = null;
    log(state, { type: "died", rogue: rogue.id });
  }
}

export function heal(state: GameState, rogue: RogueState, amount: number): void {
  const healed = Math.min(amount, rogue.maxHealth - rogue.health);
  rogue.health += healed;
  if (healed > 0) log(state, { type: "healed", rogue: rogue.id, amount: healed });
}

/** Raises the Alarm, then sets off each scenario threshold it has reached for the first time. */
export function* raiseAlarm(state: GameState, amount = 1): Gen {
  state.alarm += amount;
  log(state, { type: "alarm", level: state.alarm });
  for (const threshold of getScenario(state.scenario).alarmThresholds) {
    if (threshold.level > state.alarm) break;
    if (state.alarmThresholdsReached.includes(threshold.level)) continue;
    state.alarmThresholdsReached.push(threshold.level);
    log(state, { type: "alarmThreshold", level: threshold.level });
    if (threshold.effect) yield* threshold.effect(state);
  }
}

// ── Hiding ────────────────────────────────────────────────────────────────────

export function hide(state: GameState, rogue: RogueState): void {
  rogue.hidden = true;
  log(state, { type: "hidden", rogue: rogue.id });
}

export function hideFromEnemy(state: GameState, rogue: RogueState, enemy: Uid): void {
  if (!rogue.hiddenFrom.includes(enemy)) rogue.hiddenFrom.push(enemy);
  log(state, { type: "hidden", rogue: rogue.id, enemy });
}

export function unhide(state: GameState, rogue: RogueState): void {
  if (!rogue.hidden && rogue.hiddenFrom.length === 0) return;
  rogue.hidden = false;
  rogue.hiddenFrom = [];
  log(state, { type: "unhidden", rogue: rogue.id });
}

// ── Locks and movement ────────────────────────────────────────────────────────

/** Whether an enemy here stops this rogue picking locks or moving (Varick). */
export function isPinned(state: GameState, rogue: RogueState): boolean {
  if (!rogue.location) return false;
  return enemiesAt(state, rogue.location).some(
    (e) => enemyDef(e).pinsRogues === true && !isHiddenFrom(rogue, e),
  );
}

export function canMove(state: GameState, rogue: RogueState, to: CellId): boolean {
  if (rogue.status !== "active" || !rogue.location) return false;
  if (!isAdjacent(state, rogue.location, to)) return false;
  if (getLocation(state, rogue.location).locks > 0) return false;
  if (getLocation(state, to).locks > 0) return false;
  return !isPinned(state, rogue);
}

/** Cells with locks next to or at the rogue: where cards can remove locks. */
export function nearbyLockedCells(state: GameState, rogue: RogueState): CellId[] {
  if (!rogue.location) return [];
  const here = rogue.location;
  return state.locations
    .filter((l) => l.locks > 0 && (l.cell === here || isAdjacent(state, here, l.cell)))
    .map((l) => l.cell);
}

/** Cells whose locks this rogue could try to pick: nearby locked cells, unless pinned. */
export function lockTargets(state: GameState, rogue: RogueState): CellId[] {
  return isPinned(state, rogue) ? [] : nearbyLockedCells(state, rogue);
}

export function addLocks(state: GameState, cell: CellId, count: number): void {
  if (count <= 0) return;
  getLocation(state, cell).locks += count;
  log(state, { type: "locks", cell, change: count });
}

/** Removes locks. When a rogue removes a location's last lock, their ability may trigger. */
export function* removeLocks(
  state: GameState,
  rogue: RogueState | null,
  cell: CellId,
  count: number,
): Gen {
  const location = getLocation(state, cell);
  const removed = Math.min(count, location.locks);
  if (removed <= 0) return;
  location.locks -= removed;
  log(state, { type: "locks", cell, change: -removed });
  if (location.locks === 0 && rogue && rogue.status === "active") {
    const hook = rogueDef(rogue).afterLastLockRemoved;
    if (hook) yield* hook(state, rogue, cell);
  }
}

/** Moves a rogue to an adjacent location and resolves everything moving sets off. */
export function* moveRogue(state: GameState, rogue: RogueState, to: CellId): Gen {
  const from = rogue.location;
  if (!from) throw new Error(`${rogue.id} is not on the map`);
  rogue.location = to;
  rogue.movedThisTurn = true;
  log(state, { type: "moved", rogue: rogue.id, from, to });
  unhide(state, rogue);

  const location = getLocation(state, to);
  const ctx = { state, rogue, cell: to };
  if (!location.revealed) {
    location.revealed = true;
    log(state, { type: "revealed", cell: to, location: location.front });
    const front = getLocationDef(location.front);
    if (front.onReveal) yield* front.onReveal(ctx);
  }
  const front = getLocationDef(location.front);
  if (front.onEnter && !location.disabled.includes("onEnter") && rogue.status === "active") {
    yield* front.onEnter(ctx);
  }
  if (rogue.status !== "active") return;

  yield* openWindow(state, { kind: "afterMove", rogue: rogue.id });
}

/** Takes a rogue off the map as escaped. */
export function escapeScenario(state: GameState, rogue: RogueState): void {
  rogue.status = "escaped";
  rogue.location = null;
  rogue.hidden = false;
  rogue.hiddenFrom = [];
  log(state, { type: "escaped", rogue: rogue.id });
}
