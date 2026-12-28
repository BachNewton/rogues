/** The basic changes rules and cards make to the game. */
import { getLocationDef, getScenario } from "../content/registry.ts";
import type { CellId, GameState, RogueState, Uid, Zone } from "../types.ts";
import { keptBy, pinnerOf } from "./leaving.ts";
import { settlingObjectives } from "./objectives.ts";
import type { Gen } from "./prompt.ts";
import { canHide, defOf, getLocation, isAdjacent, log, rogueDef } from "./state.ts";
import { openWindow } from "./windows.ts";
import { deckOf, discardZoneOf, handOf, inPlayOf, moveCard, topOf } from "./zones.ts";

// ── Cards ─────────────────────────────────────────────────────────────────────

/** Draws cards; each draw from an empty deck deals 1 damage instead. */
export function* drawCards(state: GameState, rogue: RogueState, count: number): Gen {
  for (let i = 0; i < count && rogue.status === "active"; i++) {
    const uid = topOf(state, deckOf(rogue.id));
    if (uid === undefined) {
      log(state, { type: "fatigue", rogue: rogue.id });
      yield* dealDamage(state, rogue, 1, "fatigue");
    } else {
      moveCard(state, uid, handOf(rogue.id));
    }
  }
}

/**
 * Puts a card where it goes when it leaves play: its owner's discard pile, the
 * encounter discard, or, for a scenario card, out of the game. `from` is where
 * the caller expects the card to be.
 */
export function toDiscard(state: GameState, uid: Uid, from?: Zone): void {
  moveCard(state, uid, discardZoneOf(state, uid), from);
}

export function discardFromHand(state: GameState, rogue: RogueState, uid: Uid): void {
  toDiscard(state, uid, handOf(rogue.id));
}

/** Takes a card out of a rogue's play area into the right discard pile. */
export function discardFromPlay(state: GameState, rogue: RogueState, uid: Uid): void {
  toDiscard(state, uid, inPlayOf(rogue.id));
}

/** Discards cards off the top of a rogue's deck: as many as there are, when that is fewer. */
export function discardFromDeck(state: GameState, rogue: RogueState, count: number): void {
  for (let i = 0; i < count; i++) {
    const uid = topOf(state, deckOf(rogue.id));
    if (uid === undefined) return;
    toDiscard(state, uid, deckOf(rogue.id));
  }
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
  rogue.health = Math.max(0, rogue.health - amount);
  log(state, { type: "damage", rogue: rogue.id, amount, source });
  if (rogue.health === 0) killRogue(state, rogue);
}

/** Takes a rogue off the map as dead. By itself it is no damage, so nothing that answers damage prevents it. */
export function killRogue(state: GameState, rogue: RogueState): void {
  settlingObjectives(state, () => {
    rogue.status = "dead";
    rogue.location = null;
    rogue.owed = [];
    log(state, { type: "died", rogue: rogue.id });
  });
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
    yield* threshold.effect(state);
  }
}

/** A card adds to every test for the rest of the round, on top of what others already add. */
export function addRoundTestBonus(state: GameState, card: Uid, amount: number): void {
  state.roundTestBonuses.push({ card, amount });
  logRoundTestBonuses(state);
}

/** Ends the bonuses of the round that is over. */
export function endRoundTestBonuses(state: GameState): void {
  if (state.roundTestBonuses.length === 0) return;
  state.roundTestBonuses = [];
  logRoundTestBonuses(state);
}

function logRoundTestBonuses(state: GameState): void {
  log(state, { type: "roundTestBonus", bonuses: [...state.roundTestBonuses] });
}

// ── Hiding ────────────────────────────────────────────────────────────────────

/** Hides a rogue, unless they are where nobody can be hidden. */
export function hide(state: GameState, rogue: RogueState): void {
  if (!canHide(state, rogue)) return;
  rogue.hidden = true;
  log(state, { type: "hidden", rogue: rogue.id });
}

export function unhide(state: GameState, rogue: RogueState): void {
  if (!rogue.hidden) return;
  rogue.hidden = false;
  log(state, { type: "unhidden", rogue: rogue.id });
}

// ── Locks and movement ────────────────────────────────────────────────────────

export function canMove(state: GameState, rogue: RogueState, to: CellId): boolean {
  if (rogue.status !== "active" || !rogue.location) return false;
  if (!isAdjacent(state, rogue.location, to)) return false;
  if (getLocation(state, rogue.location).locks > 0) return false;
  if (getLocation(state, to).locks > 0) return false;
  return keptBy(state, { rogue }) === null;
}

/** Cells with locks next to or at the rogue: where picking a lock reaches, and so any card that picks or removes locks without saying where. */
export function nearbyLockedCells(state: GameState, rogue: RogueState): CellId[] {
  if (!rogue.location) return [];
  const here = rogue.location;
  return state.locations
    .filter((l) => l.locks > 0 && (l.cell === here || isAdjacent(state, here, l.cell)))
    .map((l) => l.cell);
}

/** Cells whose locks this rogue could try to pick: nearby locked cells, unless pinned. */
export function lockTargets(state: GameState, rogue: RogueState): CellId[] {
  return pinnerOf(state, rogue) ? [] : nearbyLockedCells(state, rogue);
}

export function addLocks(state: GameState, cell: CellId, count: number): void {
  if (count <= 0) return;
  getLocation(state, cell).locks += count;
  log(state, { type: "locks", cell, change: count });
}

/** Whether a rogue's next move this turn costs no action. A second one earned before it is used adds nothing. */
export function setFreeMove(state: GameState, rogue: RogueState, waiting: boolean): void {
  if (rogue.freeMove === waiting) return;
  rogue.freeMove = waiting;
  log(state, { type: "freeMove", rogue: rogue.id, waiting });
}

/** Removes locks. A rogue removing a location's last lock may earn a free move by it (Lydia). */
export function removeLocks(
  state: GameState,
  rogue: RogueState | null,
  cell: CellId,
  count: number,
): void {
  const location = getLocation(state, cell);
  const removed = Math.min(count, location.locks);
  if (removed <= 0) return;
  location.locks -= removed;
  log(state, { type: "locks", cell, change: -removed });
  // "This turn": there is none to use it in on anyone else's.
  const theirTurn = rogue !== null && rogue.id === state.activeRogue;
  if (location.locks === 0 && theirTurn && rogueDef(rogue).freeMoveAfterLastLock) {
    setFreeMove(state, rogue, true);
  }
}

/** Moves a rogue to an adjacent location and resolves everything moving sets off. */
export function* moveRogue(state: GameState, rogue: RogueState, to: CellId): Gen {
  const from = rogue.location;
  if (!from) throw new Error(`${rogue.id} is not on the map`);
  rogue.location = to;
  rogue.movedThisTurn = true;
  log(state, { type: "moved", rogue: rogue.id, from, to });
  setFreeMove(state, rogue, false);
  unhide(state, rogue);

  const location = getLocation(state, to);
  const ctx = { state, rogue, cell: to };
  if (!location.revealed) {
    location.revealed = true;
    log(state, { type: "revealed", cell: to, location: location.front });
    const front = getLocationDef(location.front);
    if (front.onReveal) yield* front.onReveal(ctx);
    log(state, { type: "revealResolved", cell: to });
  }
  const front = getLocationDef(location.front);
  if (front.onEnter && !location.disabled.includes("onEnter") && rogue.status === "active") {
    yield* front.onEnter(ctx);
  }
}

/** Takes a rogue off the map as escaped. */
export function escapeScenario(state: GameState, rogue: RogueState): void {
  settlingObjectives(state, () => {
    rogue.status = "escaped";
    rogue.location = null;
    rogue.hidden = false;
    rogue.owed = [];
    log(state, { type: "escaped", rogue: rogue.id });
  });
}
