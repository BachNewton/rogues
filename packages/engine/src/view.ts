/** What one player is allowed to see of the game. */
import { deckContents } from "./piles.ts";
import type { GameState, RogueId, Zone } from "./types.ts";

/** Stands in for a card the viewer can't see. */
export const HIDDEN_CARD = -1;

/**
 * Whether a seat sees the faces of the cards in a zone. Hands are seen by
 * their owner only. Decks and set-aside cards are face down for everyone: a
 * rogue may look through what is left in their own deck (`deckContents`), but
 * not at its order, so no card in it is seen where it lies. Everything else
 * is face up on the table.
 */
export function seesZone(zone: Zone, viewer: RogueId): boolean {
  switch (zone.kind) {
    case "hand":
      return zone.rogue === viewer;
    case "deck":
    case "encounterDeck":
    case "setAside":
      return false;
    default:
      return true;
  }
}

/**
 * Whether a seat sees which card a `cardMoved` moved: its face shows where it
 * left or where it landed. Any other move is shown face down.
 */
export function seesMove(move: { from: Zone; to: Zone }, viewer: RogueId): boolean {
  return seesZone(move.from, viewer) || seesZone(move.to, viewer);
}

/**
 * A copy of the state with hidden information removed: the dice seed, every
 * deck's order, the contents of every deck but the viewer's own, other rogues'
 * hands, set-aside cards, the face-up side of unrevealed locations, and the
 * card in every logged move the viewer saw face down. Another rogue's options
 * in a pending prompt that name a card are removed too, since they'd show
 * what's in that rogue's hand, and the cards another rogue's option may be
 * answered with are hidden.
 *
 * The viewer's own deck holds its cards in `deckContents` order, not the order
 * they will be drawn in.
 */
export function viewFor(state: GameState, player: RogueId): GameState {
  const view = structuredClone(state);
  view.rng = 0;
  view.forcedDice = [];
  view.encounterDeck = view.encounterDeck.map(() => HIDDEN_CARD);
  view.setAside = view.setAside.map(() => HIDDEN_CARD);
  for (const rogue of view.rogues) {
    rogue.deck =
      rogue.id === player ? deckContents(state, rogue.id) : rogue.deck.map(() => HIDDEN_CARD);
    if (rogue.id !== player) rogue.hand = rogue.hand.map(() => HIDDEN_CARD);
  }
  for (const event of view.log) {
    if (event.type === "cardMoved" && !seesMove(event, player)) event.card = HIDDEN_CARD;
    if (event.type === "cardCreated" && !seesZone(event.zone, player)) event.card = HIDDEN_CARD;
  }
  if (view.pending) {
    view.pending.options = view.pending.options.filter(
      (o) => o.player === player || o.card === undefined,
    );
    for (const option of view.pending.options) {
      if (option.player !== player && option.pick) option.pick = option.pick.map(() => HIDDEN_CARD);
    }
  }
  for (const location of view.locations) {
    if (!location.revealed) location.front = "";
  }
  return view;
}
