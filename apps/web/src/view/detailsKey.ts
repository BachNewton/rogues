/**
 * What a thing on screen is, for its details card: the value of the
 * `data-details` attribute a view puts on it (`Details.tsx` reads it).
 */
import type { CellId, RogueId, Uid } from "@rogues/engine";

export const detailsKey = {
  /** A card in a zone: in hand, in play, on the stage, a boost, attached to a room. */
  card: (uid: Uid | string) => `card:${uid}`,
  /** A card by what it is, where no copy of it is on screen. */
  def: (defId: string) => `def:${defId}`,
  rogue: (rogue: RogueId) => `rogue:${rogue}`,
  /** A token in a room: an enemy (its card) or a rogue (theirs). */
  piece: (cell: CellId, piece: string) => `piece:${cell}:${piece}`,
};
