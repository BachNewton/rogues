/**
 * The opening hands. Before the first turn every rogue may replace any of the
 * cards they were dealt, once: they draw that many from their deck, and only
 * then are the cards they gave up shuffled into it, so none comes straight
 * back. Every rogue decides at the same time, in any order. A hand that
 * changed is a step of its own (a beat): its new cards are news to whoever
 * holds it.
 */
import type { GameState, Prompt, RogueId, RogueState, Uid } from "../types.ts";
import type { Gen } from "./prompt.ts";
import { activeRogues, beat, getRogue, log } from "./state.ts";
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
    const from = state.log.length;
    const replaced = replaceCards(state, getRogue(state, answer.player), answer.picked ?? []);
    deciding.delete(answer.player);
    if (replaced > 0) beat(state, from);
  }
}

/** Draws a replacement for each card given up, then shuffles those cards into the deck. Returns how many were given up. */
function replaceCards(state: GameState, rogue: RogueState, picked: readonly Uid[]): number {
  // In hand order, so the same set of cards always makes the same game.
  const givenUp = rogue.hand.filter((uid) => picked.includes(uid));
  log(state, { type: "handReplaced", rogue: rogue.id, count: givenUp.length });
  if (givenUp.length === 0) return 0;
  const deck = deckOf(rogue.id);
  const hand = handOf(rogue.id);
  for (const _ of givenUp) {
    const top = topOf(state, deck);
    if (top === undefined) break;
    moveCard(state, top, hand, deck);
  }
  for (const uid of givenUp) moveCard(state, uid, deck, hand);
  shufflePile(state, deck);
  return givenUp.length;
}
