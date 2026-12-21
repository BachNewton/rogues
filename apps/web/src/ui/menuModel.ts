/** The rows of whatever menu or panel is open, in the order they're shown, for clicks, keys and buttons alike. */
import type { GameState, Option, RogueId, RogueState, Uid } from "@rogues/engine";
import { stateOfCard } from "../game/cardStatus.ts";
import { cardOptions, cellOptions } from "../game/options.ts";
import type { Cursor, Menu } from "./store.ts";

/** The card of the rogue on screen under the keyboard and gamepad cursor, if it's on one: confirm acts on it. */
export function cardUnder(cursor: Cursor, rogue: RogueState | null): Uid | null {
  if (cursor.zone === "hand") return rogue?.hand[cursor.index] ?? null;
  if (cursor.zone === "table") return rogue?.inPlay[cursor.index]?.uid ?? null;
  return null;
}

/** A row of the Resolution panel: an answer to the prompt, or another asked rogue's hand to look at. */
export type PanelEntry = { kind: "option"; option: Option } | { kind: "view"; rogue: RogueId };

/**
 * The answers a choice picks on the map: a room or an enemy, ringed where it
 * is and answered by clicking it. They have no button in the panel. A rogue is
 * picked with a button, their token and name.
 */
export function answersOnMap(option: Option): boolean {
  return option.cell !== undefined || option.enemy !== undefined;
}

/**
 * What the keyboard and gamepad step through while a window, test or choice is
 * pending, in order; the Resolution panel draws as buttons those that aren't
 * on the map (`answersOnMap`). A choice offers its answers, except those that
 * pick a card: a card is chosen from the card itself, lit where it is
 * (`choiceFor`). A test offers Roll, a window the viewed rogue's
 * Pass: their responses are played from the cards themselves. Any other rogue
 * asked follows, to switch the hand on screen to theirs, unless the player is
 * `seated` online, where the hand on screen is always their own seat's.
 */
export function panelEntries(
  state: GameState,
  viewed: RogueId | null,
  seated = false,
): PanelEntry[] {
  const prompt = state.pending;
  if (!prompt || prompt.kind === "action") return [];
  const option = (o: Option): PanelEntry => ({ kind: "option", option: o });
  if (prompt.kind === "choice")
    return prompt.options.filter((o) => o.card === undefined).map(option);
  const others = seated
    ? []
    : prompt.players
        .filter((id) => id !== viewed)
        .map((rogue): PanelEntry => ({ kind: "view", rogue }));
  const main =
    prompt.kind === "test"
      ? prompt.options.find((o) => o.kind === "roll")
      : prompt.options.find((o) => o.kind === "pass" && o.player === viewed);
  return [...(main ? [option(main)] : []), ...others];
}

/** The answer to the pending choice that picks this card (a card to discard, an item to lose), if one does. */
export function choiceFor(state: GameState, uid: Uid): Option | null {
  const prompt = state.pending;
  if (prompt?.kind !== "choice") return null;
  return prompt.options.find((o) => o.card === uid) ?? null;
}

/** The rogue's own ability, when the pending prompt offers it (Falo's, before a test): chosen on their sheet. */
export function sheetOption(state: GameState, rogue: RogueId): Option | null {
  return (
    state.pending?.options.find((o) => o.kind === "rogueAbility" && o.player === rogue) ?? null
  );
}

/**
 * What clicking a card does now: the choice's answer that picks it, or its one
 * ready option; null if it has none or several.
 */
export function directOption(state: GameState, uid: Uid): Option | null {
  const answer = choiceFor(state, uid);
  if (answer) return answer;
  const card = stateOfCard(state, uid);
  if (card?.status !== "ready" || card.options.length !== 1) return null;
  return state.pending?.options.find((o) => o.id === card.options[0]) ?? null;
}

/** A card's menu: everything it can do now, less what a click on it already does. */
export function cardMenuOptions(state: GameState, uid: Uid): Option[] {
  const direct = directOption(state, uid);
  return cardOptions(state.pending, uid).filter((o) => o.id !== direct?.id);
}

/** Whether a window, test or choice is waiting: the Resolution panel takes the input. */
export function isModal(state: GameState): boolean {
  return state.pending !== null && state.pending.kind !== "action";
}

export function openOptions(state: GameState, menu: Menu): Option[] {
  if (menu?.kind === "cell") return cellOptions(state, state.pending, menu.cell);
  if (menu?.kind === "card") return cardMenuOptions(state, menu.uid);
  return [];
}
