/**
 * Acting on a card itself: clicking, tapping, confirming on it or dropping it
 * where it can go. A ready card does its one thing (plays, is used, or is added
 * to the test); one with several things to do opens its menu; a card of an
 * opening hand is marked to be replaced, or unmarked; any other card refuses,
 * with the reason the engine gives. A card in hand dropped on the discard pile
 * is scrapped, when the engine offers that.
 */
import type { Option, Uid } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { scrapOption } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { canMark, directOption, markOption, marksFor, pileChoice } from "../ui/menuModel.ts";
import { type DropZone, useUi } from "../ui/store.ts";
import { FLY_MS, flyFrom, riffle } from "./motion.ts";

/** Dropping a dragged card on a place it can go. `el` is the card under the pointer, for its motion. */
export function dropCard(uid: Uid, zone: DropZone, el: Element): void {
  if (zone !== "discard") {
    activateCard(uid, el);
    return;
  }
  const option = scrapOption(useGame.getState().state.pending, uid);
  if (!option) return;
  useUi.getState().closeMenu();
  flyFrom(el.querySelector(".r-face") ?? el, [
    { selector: '.r-pile[data-pile="discard"]', fade: true },
  ]);
  useGame.getState().choose(option);
}

/** Clicking, tapping or confirming on a card in hand or in play. `el` is the card on screen, for its motion. */
export function activateCard(uid: Uid, el?: Element | null): void {
  const { state } = useGame.getState();
  const ui = useUi.getState();
  // A mark commits to nothing: only the answer it is marked for does.
  const marking = markOption(state, uid);
  if (marking) {
    if (canMark(marking, uid, ui.marked)) ui.toggleMark(uid);
    return;
  }
  const option = directOption(state, uid);
  if (option) {
    ui.closeMenu();
    const face = el?.querySelector(".r-face") ?? el;
    // A card from hand flies to where it goes; a card in play is used where it is.
    if (el?.closest(".r-hand, .r-ghost")) {
      flyFrom(face, [
        { selector: `.r-inplay [data-uid="${uid}"] > .r-face`, replace: true },
        { selector: `.r-boost[data-uid="${uid}"]`, replace: true },
        { selector: ".r-now", fade: true },
      ]);
    }
    useGame.getState().choose(option);
    return;
  }
  const card = stateOfCard(state, uid);
  if (card?.status === "ready") {
    // Several things it can do now: its menu says which.
    if (state.pending?.kind === "action") ui.openMenu({ kind: "card", uid });
    else {
      const first = state.pending?.options.find((o) => o.id === card.options[0]);
      if (first) useGame.getState().choose(first);
    }
    return;
  }
  if (card) ui.refuse(uid, reasonLine(card, ui.detailMode));
}

/**
 * Answers the prompt with one of its options, as its button in the "now" box
 * does. An option answered with cards (Replace, Shuffle back) takes the ones
 * marked for it, which are seen going into the deck when it is the one on screen.
 */
export function answerOption(option: Option): void {
  const game = useGame.getState();
  if (!option.pick) {
    game.choose(option);
    return;
  }
  const ui = useUi.getState();
  const cards = marksFor(option, ui.marked);
  const pile = pileChoice(game.state);
  const ours = pile === null || pile.rogue === ui.shownRogue;
  for (const uid of ours ? cards : []) {
    const card = `:is(.r-hand, .r-viewer) .r-card[data-uid="${uid}"] > .r-face`;
    flyFrom(document.querySelector(card), [{ selector: '.r-pile[data-pile="deck"]', fade: true }]);
  }
  // The deck is shuffled once they are in it.
  if (ours && cards.length > 0) {
    riffle(document.querySelector('.r-pile[data-pile="deck"] > .r-pile-back'), FLY_MS);
  }
  ui.clearMarks();
  game.choose(option, cards);
}
