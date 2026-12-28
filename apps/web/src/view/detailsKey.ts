/**
 * What a thing on screen is, for its details card: the value of the
 * `data-details` attribute a view puts on it (`Details.tsx` reads it).
 */
import type { CellId, RogueId, RoomNote, RoundPhase, Uid } from "@rogues/engine";
import type { BasicAction } from "../ui/basicActions.ts";

export const detailsKey = {
  /** A card in a zone: in hand, in play, on the stage, a boost, attached to a room. */
  card: (uid: Uid | string) => `card:${uid}`,
  /** A card by what it is, where no copy of it is on screen. */
  def: (defId: string) => `def:${defId}`,
  rogue: (rogue: RogueId) => `rogue:${rogue}`,
  /** A basic action's button. */
  action: (action: BasicAction) => `action:${action}`,
  /** A room: the card it is, with what is true of it now. */
  room: (cell: CellId) => `room:${cell}`,
  /** A rogue as they are before any game, to be picked for one. */
  pick: (rogue: RogueId) => `pick:${rogue}`,
  /** A token in a room: an enemy (its card) or a rogue (theirs). */
  piece: (cell: CellId, piece: string) => `piece:${cell}:${piece}`,
  /** What keeps pieces in a room, or out of it: the card that does, or the rogue. */
  kept: (cell: CellId, by: RoomNote["by"]) =>
    `kept:${cell}:${"card" in by ? `card:${by.card}` : `rogue:${by.rogue}`}`,
  /** A partner's pile or hand, which shows only its count. */
  pile: (rogue: RogueId, pile: "discard" | "deck" | "hand") => `pile:${rogue}:${pile}`,
  /** A phase of the round, in the strip. */
  phase: (phase: RoundPhase) => `phase:${phase}`,
  objective: (id: string) => `objective:${id}`,
  /** A button with no words on it: its name, and the key that presses it. Only the kit's `Button` uses it. */
  button: (name: string, hint: string | null) => `button:${hint ?? ""}:${name}`,
};
