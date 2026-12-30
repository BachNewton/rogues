/**
 * Debug changes: direct edits to the state for tests and the playtest debug
 * panel. They are plain data so they can be recorded in the command log and
 * replayed like any other command.
 */
import { getCardDef } from "../content/registry.ts";
import type { CellId, GameState, RogueId, Uid, Zone } from "../types.ts";
import { unhide } from "./effects.ts";
import { canHide, getRogue, log } from "./state.ts";
import {
  createCard,
  deckOf,
  discardOf,
  findIn,
  handOf,
  inPlayOf,
  moveCard,
  SET_ASIDE,
  THREAT_DECK,
  THREAT_DISCARD,
} from "./zones.ts";

export type DebugChange =
  | { op: "forceDice"; values: number[] }
  /**
   * Sets the Alarm without setting off its thresholds. A threshold it skips goes
   * off the next time the Alarm rises in play, as any threshold already passed does.
   */
  | { op: "setAlarm"; value: number }
  | { op: "setLocks"; cell: CellId; locks: number }
  | { op: "setGear"; rogue: RogueId; value: number }
  | { op: "setHealth"; rogue: RogueId; value: number }
  /** Puts a rogue at a cell without moving there (no reveal, no triggers). */
  | { op: "placeRogue"; rogue: RogueId; cell: CellId }
  /** Puts a card in a rogue's hand: from their deck or discard pile if they have one, otherwise a new copy. */
  | { op: "giveCard"; rogue: RogueId; defId: string }
  /** Puts a card on top of a rogue's discard pile: from their deck or hand if they have one, otherwise a new copy. */
  | { op: "discardCard"; rogue: RogueId; defId: string }
  /** Puts a danger that stays in front of a rogue there: from the threat deck or discard pile, otherwise a new copy. */
  | { op: "giveDanger"; rogue: RogueId; defId: string }
  /** Attaches a danger to a location: from the threat deck or discard pile, otherwise a new copy. */
  | { op: "attachDanger"; cell: CellId; defId: string }
  /** Puts an enemy into play: from the threat deck, discard pile or set-aside cards, otherwise a new copy. */
  | { op: "spawnEnemy"; defId: string; cell: CellId }
  /** Turns a location face up without resolving its On Reveal. */
  | { op: "reveal"; cell: CellId };

/**
 * Puts a card with this def id in a zone: the first one found in the zones to
 * search, in that order, otherwise a new copy.
 */
function bring(
  state: GameState,
  defId: string,
  owner: RogueId | null,
  search: Zone[],
  to: Zone,
): Uid {
  for (const zone of search) {
    const uid = findIn(state, zone, defId);
    if (uid === null) continue;
    moveCard(state, uid, to);
    return uid;
  }
  const uid = createCard(state, defId, owner, to);
  log(state, { type: "cardCreated", card: uid, zone: { ...to } });
  return uid;
}

export function applyDebug(state: GameState, change: DebugChange): void {
  switch (change.op) {
    case "forceDice":
      state.forcedDice.push(...change.values);
      return;
    case "setAlarm":
      state.alarm = change.value;
      log(state, { type: "alarm", level: state.alarm });
      return;
    case "setLocks": {
      const location = state.locations.find((l) => l.cell === change.cell);
      if (!location) throw new Error(`No location at ${change.cell}`);
      location.locks = change.locks;
      return;
    }
    case "setGear":
      getRogue(state, change.rogue).gear = change.value;
      return;
    case "setHealth":
      getRogue(state, change.rogue).health = change.value;
      return;
    case "placeRogue": {
      const rogue = getRogue(state, change.rogue);
      rogue.location = change.cell;
      if (!canHide(state, rogue)) unhide(state, rogue);
      return;
    }
    case "giveCard": {
      const { id } = getRogue(state, change.rogue);
      bring(state, change.defId, id, [deckOf(id), discardOf(id)], handOf(id));
      return;
    }
    case "discardCard": {
      const { id } = getRogue(state, change.rogue);
      bring(state, change.defId, id, [deckOf(id), handOf(id)], discardOf(id));
      return;
    }
    case "attachDanger": {
      const def = getCardDef(change.defId);
      if (def.category !== "danger" || !def.attachment)
        throw new Error(`${change.defId} doesn't attach to a location`);
      const to: Zone = { kind: "attached", cell: change.cell };
      bring(state, change.defId, null, [THREAT_DECK, THREAT_DISCARD], to);
      return;
    }
    case "giveDanger": {
      const def = getCardDef(change.defId);
      if (def.category !== "danger" || !def.onRogue)
        throw new Error(`${change.defId} doesn't stay in front of a rogue`);
      const { id } = getRogue(state, change.rogue);
      bring(state, change.defId, null, [THREAT_DECK, THREAT_DISCARD], inPlayOf(id));
      return;
    }
    case "spawnEnemy": {
      bring(state, change.defId, null, [THREAT_DECK, THREAT_DISCARD, SET_ASIDE], {
        kind: "enemies",
        cell: change.cell,
      });
      return;
    }
    case "reveal": {
      const location = state.locations.find((l) => l.cell === change.cell);
      if (!location) throw new Error(`No location at ${change.cell}`);
      location.revealed = true;
      return;
    }
  }
}
