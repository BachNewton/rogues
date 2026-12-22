/**
 * The opening hands. Before the first turn every rogue may replace any of the
 * cards they were dealt, once: they draw that many from their deck, and only
 * then are the cards they gave up shuffled into it, so none comes straight
 * back. Every rogue decides at the same time, in any order.
 */
import type { GameState, Prompt, RogueId, RogueState, Uid } from "../types.ts";
import type { Gen } from "./prompt.ts";
import { activeRogues, getRogue, log } from "./state.ts";
import { deckOf, handOf, moveCard, shufflePile, topOf } from "./zones.ts";

/** Asks every rogue which of their opening hand to replace, until each has answered. */
export function* openingHands(state: GameState): Gen {
  const deciding = new Set<RogueId>(activeRogues(state).map((rogue) => rogue.id));
  while (deciding.size > 0) {
    const rogues = state.rogues.filter((rogue) => deciding.has(rogue.id));
    const prompt: Prompt = {
      kind: "mulligan",
      players: rogues.map((rogue) => rogue.id),
      message: "Choose cards to replace",
      options: rogues.map((rogue) => ({
        id: "replace",
        player: rogue.id,
        kind: "replace",
        label: "Replace",
        pick: [...rogue.hand],
      })),
    };
    const answer = yield prompt;
    if (answer.kind !== "replace") continue;
    replaceCards(state, getRogue(state, answer.player), answer.picked ?? []);
    deciding.delete(answer.player);
  }
}

/** Draws a replacement for each card given up, then shuffles those cards into the deck. */
function replaceCards(state: GameState, rogue: RogueState, picked: readonly Uid[]): void {
  // In hand order, so the same set of cards always makes the same game.
  const givenUp = rogue.hand.filter((uid) => picked.includes(uid));
  log(state, { type: "handReplaced", rogue: rogue.id, count: givenUp.length });
  if (givenUp.length === 0) return;
  const deck = deckOf(rogue.id);
  const hand = handOf(rogue.id);
  for (const _ of givenUp) {
    const top = topOf(state, deck);
    if (top === undefined) break;
    moveCard(state, top, hand, deck);
  }
  for (const uid of givenUp) moveCard(state, uid, deck, hand);
  shufflePile(state, deck);
}
