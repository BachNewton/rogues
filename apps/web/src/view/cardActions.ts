/**
 * Acting on a card itself: clicking, tapping, confirming on it or dropping it
 * where it can go. A ready card does its one thing (plays, is used, or is added
 * to the test); one with several things to do opens its menu; any other card
 * refuses, with the reason the engine gives.
 */
import { getCardDef, type Uid } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { useGame } from "../game/store.ts";
import { directOption, isModal } from "../ui/menuModel.ts";
import { type DropZone, useUi } from "../ui/store.ts";
import { flyFrom } from "./motion.ts";

/** Where a ready card goes when it's played: an item or ally among the cards in play, anything else onto the map or the "now" box. */
export function dropZoneFor(uid: Uid): DropZone | null {
  const state = useGame.getState().state;
  const option = directOption(state, uid);
  if (!option) return null;
  const card = state.cards[uid];
  const def = card ? getCardDef(card.defId) : null;
  const toTable =
    option.kind === "play" &&
    def?.category === "player" &&
    (def.type === "item" || def.type === "ally");
  return toTable ? "table" : "play";
}

/** Clicking, tapping or confirming on a card in hand or in play. `el` is the card on screen, for its motion. */
export function activateCard(uid: Uid, el?: Element | null): void {
  const { state } = useGame.getState();
  const ui = useUi.getState();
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

/** Opens a card's menu: what it is, and everything else it can do now (such as scrapping it). */
export function openCardMenu(uid: Uid): void {
  // While a window, test or choice waits, that is answered first.
  if (isModal(useGame.getState().state)) return;
  useUi.getState().openMenu({ kind: "card", uid });
}
