/**
 * Debug changes: direct edits to the state for tests and the playtest debug
 * panel. They are plain data so they can be recorded in the command log and
 * replayed like any other command.
 */
import { getCardDef } from "../content/registry.ts";
import type { CardInstance, CellId, GameState, RogueId, Uid } from "../types.ts";
import { spawnEnemy } from "./enemies.ts";
import { getRogue, log } from "./state.ts";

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
  /** Puts an injury into play on a rogue: from the encounter deck or discard pile, otherwise a new copy. */
  | { op: "giveInjury"; rogue: RogueId; defId: string }
  /** Puts an enemy into play: from the encounter deck, discard pile or set-aside cards, otherwise a new copy. */
  | { op: "spawnEnemy"; defId: string; cell: CellId }
  /** Turns a location face up without resolving its On Reveal. */
  | { op: "reveal"; cell: CellId };

function takeFrom(state: GameState, pile: Uid[], defId: string): Uid | null {
  const index = pile.findIndex((uid) => state.cards[uid]?.defId === defId);
  if (index === -1) return null;
  return pile.splice(index, 1)[0] ?? null;
}

function newCard(state: GameState, defId: string, owner: RogueId | null): Uid {
  const card: CardInstance = { uid: state.cards.length, defId, owner };
  state.cards.push(card);
  return card.uid;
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
    case "placeRogue":
      getRogue(state, change.rogue).location = change.cell;
      return;
    case "giveCard": {
      const rogue = getRogue(state, change.rogue);
      const uid =
        takeFrom(state, rogue.deck, change.defId) ??
        takeFrom(state, rogue.discard, change.defId) ??
        newCard(state, change.defId, rogue.id);
      rogue.hand.push(uid);
      return;
    }
    case "discardCard": {
      const rogue = getRogue(state, change.rogue);
      const uid =
        takeFrom(state, rogue.deck, change.defId) ??
        takeFrom(state, rogue.hand, change.defId) ??
        newCard(state, change.defId, rogue.id);
      rogue.discard.push(uid);
      return;
    }
    case "giveInjury": {
      const def = getCardDef(change.defId);
      if (def.category !== "danger" || !def.injury)
        throw new Error(`${change.defId} isn't an injury`);
      const uid =
        takeFrom(state, state.encounterDeck, change.defId) ??
        takeFrom(state, state.encounterDiscard, change.defId) ??
        newCard(state, change.defId, null);
      getRogue(state, change.rogue).inPlay.push({ uid, exhausted: false, usesLeft: null });
      return;
    }
    case "spawnEnemy": {
      const uid =
        takeFrom(state, state.encounterDeck, change.defId) ??
        takeFrom(state, state.encounterDiscard, change.defId) ??
        takeFrom(state, state.setAside, change.defId) ??
        newCard(state, change.defId, null);
      spawnEnemy(state, uid, change.cell);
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
