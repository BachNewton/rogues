/** What one player is allowed to see of the game. */
import type { GameState, RogueId } from "./types.ts";

/** Stands in for a card the viewer can't see. */
export const HIDDEN_CARD = -1;

/**
 * A copy of the state with hidden information removed: the dice seed, every
 * deck's order and contents, set-aside cards, and the face-up side of
 * unrevealed locations. Hands stay visible: Rogues is cooperative.
 */
export function viewFor(state: GameState, _player: RogueId): GameState {
  const view = structuredClone(state);
  view.rng = 0;
  view.forcedDice = [];
  view.encounterDeck = view.encounterDeck.map(() => HIDDEN_CARD);
  view.setAside = view.setAside.map(() => HIDDEN_CARD);
  for (const rogue of view.rogues) rogue.deck = rogue.deck.map(() => HIDDEN_CARD);
  for (const location of view.locations) {
    if (!location.revealed) location.front = "";
  }
  return view;
}
