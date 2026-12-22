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
import { canMark, directOption, markOption, marksFor } from "../ui/menuModel.ts";
import { type DropZone, useUi } from "../ui/store.ts";

/** Dropping a dragged card on a place it can go. */
export function dropCard(uid: Uid, zone: DropZone): void {
  if (zone !== "discard") {
    activateCard(uid);
    return;
  }
  const option = scrapOption(useGame.getState().state.pending, uid);
  if (!option) return;
  useUi.getState().closeMenu();
  useGame.getState().choose(option);
}

/** Clicking, tapping or confirming on a card in hand or in play. */
export function activateCard(uid: Uid): void {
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
 * marked for it.
 */
export function answerOption(option: Option): void {
  const game = useGame.getState();
  if (!option.pick) {
    game.choose(option);
    return;
  }
  const ui = useUi.getState();
  const cards = marksFor(option, ui.marked);
  ui.clearMarks();
  game.choose(option, cards);
}
