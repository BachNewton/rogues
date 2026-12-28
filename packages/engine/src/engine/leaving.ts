/**
 * What keeps a piece in its room, and what keeps one out of a room. Every
 * movement asks here before a rogue or an enemy leaves one, and before an enemy
 * enters one, whatever moves it: the Move action, a card, an enemy's own move
 * in the threat phase, a room's On Reveal calling enemies to it. A new rule
 * that keeps pieces where they are is added here, and every movement, and
 * everything a UI says about it, follows. An enemy put into play somewhere
 * hasn't moved there: nothing here stops it.
 *
 * Locks are not here: they close a room both ways, to rogues alone (`canMove`).
 */
import type { CellId, EnemyState, GameState, RogueState, RoomHold, Uid } from "../types.ts";
import { enemiesAt, enemyDef, log, rogueDef, roguesAt } from "./state.ts";

/** A rogue or an enemy on the map. */
export type MapPiece = { rogue: RogueState } | { enemy: EnemyState };

/** What keeps a piece in its room, or out of one: an enemy there (Varick), a card in force on the room (Lure), or a hidden rogue there (Grav). */
export type Keeper =
  | { by: "enemy"; enemy: EnemyState }
  | { by: "card"; card: Uid }
  | { by: "rogue"; rogue: RogueState };

/** What can keep a rogue in their room: another rogue never does. */
export type RogueKeeper = Exclude<Keeper, { by: "rogue" }>;

/** What keeps a piece from leaving its room now; null when it may leave. */
export function keptBy(state: GameState, piece: MapPiece): Keeper | null {
  const { location } = "rogue" in piece ? piece.rogue : piece.enemy;
  if (location === null) return null;
  if ("rogue" in piece) return keepersOf(state, piece.rogue)[0] ?? null;
  const hold = state.holds.find((h) => h.cell === location && h.enemies);
  if (hold) return { by: "card", card: hold.card };
  return wardAgainst(state, piece.enemy, location);
}

/** Everything that keeps a rogue from leaving their room now: they may leave only once all of it is gone. */
export function keepersOf(state: GameState, rogue: RogueState): RogueKeeper[] {
  const pinner = pinnerOf(state, rogue);
  const holds = state.holds.filter((h) => h.cell === rogue.location && h.rogues.includes(rogue.id));
  return [
    ...(pinner ? [{ by: "enemy" as const, enemy: pinner }] : []),
    ...holds.map((h) => ({ by: "card" as const, card: h.card })),
  ];
}

/** What keeps an enemy from entering a room now; null when it may. */
export function keptOut(state: GameState, enemy: EnemyState, cell: CellId): Keeper | null {
  return wardAgainst(state, enemy, cell);
}

/** The hidden rogue in a room whose ability closes it, both ways, to enemies that aren't unique (Grav); null for none. */
export function wardOf(state: GameState, cell: CellId): RogueState | null {
  return roguesAt(state, cell).find((r) => r.hidden && rogueDef(r).wardsWhileHidden) ?? null;
}

function wardAgainst(state: GameState, enemy: EnemyState, cell: CellId): Keeper | null {
  const rogue = enemyDef(enemy).unique ? null : wardOf(state, cell);
  return rogue && { by: "rogue", rogue };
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
