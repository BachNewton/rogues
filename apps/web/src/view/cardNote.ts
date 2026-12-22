/** What a card says of its own state, wherever it shows: on its face's description and on its details card. */
import type { Uid } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { heldItem } from "../game/held.ts";
import { markOption } from "../ui/menuModel.ts";
import type { Scene } from "./scene.ts";

/** What a card of an opening hand says of itself, marked and not. */
export const MARKED = "Marked: it will be replaced";
export const UNMARKED = "Click to mark it to be replaced";

/**
 * What a card's details say about its state: the reason, for waiting and
 * blocked cards (and every card in detail mode); for a card of an opening
 * hand, whether it's marked to be replaced.
 */
export function cardNote({ state, ui, held }: Scene, uid: Uid): string | null {
  // What it is being used for now is why it can't be used again.
  if (heldItem(held, uid)) return null;
  if (markOption(state, uid) !== null) return ui.marked.includes(uid) ? MARKED : null;
  const card = stateOfCard(state, uid);
  if (!card || (card.status === "ready" && !ui.detailMode)) return null;
  return reasonLine(card, ui.detailMode);
}
