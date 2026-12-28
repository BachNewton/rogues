/**
 * Pressing a thing a player acts with: clicking, tapping or confirming on it.
 * A card, a basic action, the rogue's own ability or their piece is held up
 * with where it can go lit, and a second press does the one thing it can do
 * (`ui/acting.ts`). A press answers at once only where the game has asked for
 * it: a card a choice picks, or one to mark. A card that can only be scrapped
 * is held up like any other, with the discard pile lit; one with nowhere to go
 * refuses, with the reason the engine gives.
 */
import type { Option, RogueId, Uid } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { viewedRogue } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import {
  commit,
  onlyTarget,
  putDown,
  type Source,
  sameSource,
  take,
  turnDone,
} from "../ui/acting.ts";
import { canMark, choiceFor, markOption, marksFor } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { viewerOf } from "./scene.ts";

/** Presses something that can be picked up: holds it up, does the one thing it's held up for, or puts it down. */
export function press(source: Source, by: "pointer" | "cursor"): void {
  if (source.kind === "card" && answerWith(source.card)) return;
  const { taken } = useUi.getState();
  if (taken && sameSource(taken.source, source)) {
    const only = onlyTarget(taken);
    if (only) commit(only);
    else putDown();
    return;
  }
  putDown();
  if (!take(source, "click", by) && source.kind === "card") refuse(source.card);
}

/** Answers what is asked with a card, when it is one a choice picks or one to mark. */
function answerWith(uid: Uid): boolean {
  const { state } = useGame.getState();
  const ui = useUi.getState();
  // A mark commits to nothing: only the answer it is marked for does.
  const marking = markOption(state, uid);
  if (marking) {
    if (canMark(marking, uid, ui.marked)) ui.toggleMark(uid);
    return true;
  }
  const answer = choiceFor(state, uid);
  if (!answer) return false;
  useGame.getState().choose(answer);
  return true;
}

/** Says why a card can't be used now. */
export function refuse(uid: Uid): void {
  const card = stateOfCard(useGame.getState().state, uid);
  const ui = useUi.getState();
  if (card) ui.refuse(uid, reasonLine(card, ui.detailMode));
}

/** Presses a card with the pointer. */
export function activateCard(uid: Uid): void {
  press({ kind: "card", card: uid }, "pointer");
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

/** The rogue on screen, whose controls the band's are. */
function rogueOnScreen(): RogueId | null {
  const { state, seats } = useGame.getState();
  return viewedRogue(state, viewerOf({ seats, ui: useUi.getState() }))?.id ?? null;
}

/** What ends the turn of the rogue on screen, or holds it; null on another's turn, when their plate's button can't be pressed. */
function turnOption(kind: "endTurn" | "hold"): Option | null {
  const { state } = useGame.getState();
  const rogue = rogueOnScreen();
  return state.pending?.options.find((o) => o.kind === kind && o.player === rogue) ?? null;
}

/**
 * Presses End turn: with actions still to take it asks to be pressed again,
 * since they are lost; with none left it ends the turn.
 */
export function pressEndTurn(): void {
  const { state, choose } = useGame.getState();
  const option = turnOption("endTurn");
  if (!option) return;
  const ui = useUi.getState();
  if (!ui.ending && !turnDone(state, option.player)) {
    ui.setTaken(null);
    ui.setEnding(true);
    return;
  }
  ui.setEnding(false);
  choose(option);
}

/** Holds the turn: it passes to the next rogue, and comes back later in the round. */
export function pressHold(): void {
  const option = turnOption("hold");
  if (option) useGame.getState().choose(option);
}
