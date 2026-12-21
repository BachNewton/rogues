/**
 * What a UI shows of the decks and discard piles. A UI reads piles through
 * these, never from the state's arrays, so it cannot show a deck's order.
 */
import { getRogue } from "./engine/state.ts";
import type { GameState, RogueId, Uid } from "./types.ts";

/**
 * The cards left in a rogue's deck, for that rogue to look through. They come
 * in the order the deck list names them, the same all game, which says nothing
 * about the order they will be drawn in.
 */
export function deckContents(state: GameState, rogue: RogueId): Uid[] {
  return [...getRogue(state, rogue).deck].sort((a, b) => a - b);
}

export function deckCount(state: GameState, rogue: RogueId): number {
  return getRogue(state, rogue).deck.length;
}

/** A rogue's discard pile in the order the cards arrived: the oldest first, the newest (the top) last. */
export function discardPile(state: GameState, rogue: RogueId): Uid[] {
  return [...getRogue(state, rogue).discard];
}

export function discardCount(state: GameState, rogue: RogueId): number {
  return getRogue(state, rogue).discard.length;
}

export function encounterDeckCount(state: GameState): number {
  return state.encounterDeck.length;
}

/** The encounter discard pile in the order the cards arrived: the newest (the top) last. */
export function encounterDiscardPile(state: GameState): Uid[] {
  return [...state.encounterDiscard];
}
