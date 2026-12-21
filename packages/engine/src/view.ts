/** What one player is allowed to see of the game. */
import type { GameState, RogueId } from "./types.ts";

/** Stands in for a card the viewer can't see. */
export const HIDDEN_CARD = -1;

/**
 * A copy of the state with hidden information removed: the dice seed, every
 * deck's order and contents, other rogues' hands, set-aside cards, and the
 * face-up side of unrevealed locations. Another rogue's options in a pending
 * prompt that name a card are removed too, since they'd show what's in that
 * rogue's hand.
 */
export function viewFor(state: GameState, player: RogueId): GameState {
  const view = structuredClone(state);
  view.rng = 0;
  view.forcedDice = [];
  view.encounterDeck = view.encounterDeck.map(() => HIDDEN_CARD);
  view.setAside = view.setAside.map(() => HIDDEN_CARD);
  for (const rogue of view.rogues) {
    rogue.deck = rogue.deck.map(() => HIDDEN_CARD);
    if (rogue.id !== player) rogue.hand = rogue.hand.map(() => HIDDEN_CARD);
  }
  if (view.pending) {
    view.pending.options = view.pending.options.filter(
      (o) => o.player === player || o.card === undefined,
    );
  }
  for (const location of view.locations) {
    if (!location.revealed) location.front = "";
  }
  return view;
}
