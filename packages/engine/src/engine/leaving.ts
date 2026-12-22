/**
 * What keeps a piece in its room. Every movement asks here before a rogue or
 * an enemy leaves one, whatever moves it: the Move action, a card, an enemy's
 * own move in the threat phase, a room's On Reveal calling enemies to it. A new
 * rule that keeps pieces where they are is added here, and every movement, and
 * everything a UI says about it, follows.
 *
 * Locks are not here: they close a room both ways, to rogues alone (`canMove`).
 */
import type { CellId, EnemyState, GameState, RogueState, RoomHold, Uid } from "../types.ts";
import { enemiesAt, enemyDef, log } from "./state.ts";

/** A rogue or an enemy on the map. */
export type MapPiece = { rogue: RogueState } | { enemy: EnemyState };

/** What keeps a piece in its room: an enemy there (Varick), or a card in force on the room (Lure). */
export type Keeper = { by: "enemy"; enemy: EnemyState } | { by: "card"; card: Uid };

/** What keeps a piece from leaving its room now; null when it may leave. */
export function keptBy(state: GameState, piece: MapPiece): Keeper | null {
  const { location } = "rogue" in piece ? piece.rogue : piece.enemy;
  if (location === null) return null;
  if ("rogue" in piece) {
    const pinner = pinnerOf(state, piece.rogue);
    if (pinner) return { by: "enemy", enemy: pinner };
  }
  const hold = state.holds.find(
    (h) =>
      h.cell === location && ("rogue" in piece ? h.rogues.includes(piece.rogue.id) : h.enemies),
  );
  return hold ? { by: "card", card: hold.card } : null;
}

/** The enemy in a rogue's room that stops them picking locks or moving while they aren't hidden (Varick); null for none. */
export function pinnerOf(state: GameState, rogue: RogueState): EnemyState | null {
  if (!rogue.location || rogue.hidden) return null;
  return enemiesAt(state, rogue.location).find((e) => enemyDef(e).pinsRogues === true) ?? null;
}

/** Keeps pieces in a room until the round ends. */
export function holdRoom(state: GameState, hold: RoomHold): void {
  state.holds.push(hold);
  log(state, { type: "roomHeld", hold: structuredClone(hold) });
}

/** Ends every hold on a room: they last until the next round starts. */
export function releaseRooms(state: GameState): void {
  for (const cell of new Set<CellId>(state.holds.map((h) => h.cell))) {
    state.holds = state.holds.filter((h) => h.cell !== cell);
    log(state, { type: "roomReleased", cell });
  }
}
