/** The rows of whatever menu or panel is open, in the order they're shown, for clicks, keys and buttons alike. */
import {
  type GameState,
  getCardDef,
  type HeldCosts,
  type Option,
  type RogueId,
  type RogueState,
  type Uid,
  zoneOf,
} from "@rogues/engine";
import { stateOfCard } from "../game/cardStatus.ts";
import { mayBackOut } from "../game/held.ts";
import { cardOptions, cellOptions, scrapOption } from "../game/options.ts";
import type { Cursor, DropZone, Menu, PileName } from "./store.ts";

/** The card of the rogue on screen under the keyboard and gamepad cursor, if it's on one: confirm acts on it. */
export function cardUnder(cursor: Cursor, rogue: RogueState | null): Uid | null {
  if (cursor.zone === "hand") return rogue?.hand[cursor.index] ?? null;
  if (cursor.zone === "table") return rogue?.inPlay[cursor.index]?.uid ?? null;
  return null;
}

/**
 * What the band holds for the keyboard and gamepad cursor, left to right as
 * it's drawn: the discard pile, the rogue's own ability when it can be used
 * (`sheet`), their cards in play, their hand, the deck, and its Look tab when
 * the deck is theirs to look through (`held`).
 */
export function bandRing(state: GameState, rogue: RogueState | null, held: boolean): Cursor[] {
  return [
    { zone: "pile", pile: "discard" },
    ...(rogue && sheetOption(state, rogue.id) ? [{ zone: "sheet" } as const] : []),
    ...(rogue?.inPlay ?? []).map((_, index): Cursor => ({ zone: "table", index })),
    ...(rogue?.hand ?? []).map((_, index): Cursor => ({ zone: "hand", index })),
    { zone: "pile", pile: "deck" },
    ...(held ? [{ zone: "look" } as const] : []),
  ];
}

/** Whether two cursors are on the same thing. */
export function sameCursor(a: Cursor, b: Cursor): boolean {
  if (a.zone !== b.zone) return false;
  if (a.zone === "map") return a.cell === (b as typeof a).cell;
  if (a.zone === "hand" || a.zone === "table") return a.index === (b as typeof a).index;
  if (a.zone === "pile") return a.pile === (b as typeof a).pile;
  return true;
}

/** A button of the "now" box: an answer to the prompt, or another asked rogue's hand to look at. */
export type PanelEntry = { kind: "option"; option: Option } | { kind: "view"; rogue: RogueId };

/**
 * The answers a choice picks on the map: a room or an enemy, ringed where it
 * is and answered by clicking it. They have no button in the "now" box. A rogue is
 * picked with a button, their token and name.
 */
export function answersOnMap(option: Option): boolean {
  return option.cell !== undefined || option.enemy !== undefined;
}

/**
 * What the keyboard and gamepad step through while a window, test or choice is
 * pending, in order; the "now" box draws as buttons those that aren't
 * on the map (`answersOnMap`). A choice offers its answers, except those that
 * pick a card: a card is chosen from the card itself, lit where it is
 * (`choiceFor`), or in its pile's list (`pileChoice`). A test offers Roll, a window the viewed rogue's
 * Pass: their responses are played from the cards themselves. The opening
 * hands offer the viewed rogue's Replace: the cards it replaces are marked on
 * the cards themselves. Any other rogue asked that the player holds (`held`)
 * follows, to switch the hand on screen to theirs.
 */
export function panelEntries(
  state: GameState,
  viewed: RogueId | null,
  held: readonly RogueId[],
): PanelEntry[] {
  const prompt = state.pending;
  if (!prompt || prompt.kind === "action") return [];
  const option = (o: Option): PanelEntry => ({ kind: "option", option: o });
  if (prompt.kind === "choice")
    return prompt.options.filter((o) => o.card === undefined).map(option);
  const others = prompt.players
    .filter((id) => id !== viewed && held.includes(id))
    .map((rogue): PanelEntry => ({ kind: "view", rogue }));
  const main =
    prompt.kind === "test"
      ? prompt.options.find((o) => o.kind === "roll")
      : prompt.kind === "mulligan"
        ? prompt.options.find((o) => o.kind === "replace" && o.player === viewed)
        : prompt.options.find((o) => o.kind === "pass" && o.player === viewed);
  return [...(main ? [option(main)] : []), ...others];
}

/** The answer to the pending choice that picks this card (a card to discard, an item to lose), if one does. */
export function choiceFor(state: GameState, uid: Uid): Option | null {
  const prompt = state.pending;
  if (prompt?.kind !== "choice") return null;
  return prompt.options.find((o) => o.card === uid) ?? null;
}

/** A choice about the cards of a pile: whose pile, and how many of its cards the answer may name. */
export interface PileChoice {
  rogue: RogueId;
  pile: PileName;
  /** For cards marked and answered with together: the most that can be. Null when picking one card answers. */
  max: number | null;
}

/**
 * The pile the pending choice picks cards from, if it does (Cool Head's
 * discard pile, the deck Holding Cells takes an item from): it is answered in
 * that pile's list.
 */
export function pileChoice(state: GameState): PileChoice | null {
  if (state.pending?.kind !== "choice") return null;
  for (const option of state.pending.options) {
    const uid = option.card ?? option.pick?.[0];
    const zone = uid === undefined ? null : zoneOf(state, uid);
    if (zone?.kind !== "deck" && zone?.kind !== "discard") continue;
    const max = option.pick ? (option.pickMax ?? option.pick.length) : null;
    return { rogue: zone.rogue, pile: zone.kind, max };
  }
  return null;
}

/** Whether the list open is where an action this player is building up to asks for cards: the back key backs out of the action then. */
export function pileAnswersHeld(
  { state, held, seats }: { state: GameState; held: HeldCosts | null; seats: readonly RogueId[] },
  open: PileName | null,
): boolean {
  return open !== null && pileChoice(state)?.pile === open && mayBackOut(held, seats);
}

/** Whether a card can be marked, or its mark taken off: a mark past the most the answer takes can't be added. */
export function canMark(option: Option, uid: Uid, marked: readonly Uid[]): boolean {
  const most = option.pickMax ?? option.pick?.length ?? 0;
  return marked.includes(uid) || marksFor(option, marked).length < most;
}

/**
 * The answer a card can be marked for: the pending prompt's option that is
 * answered with cards and may be answered with this one (Replace, for a card
 * of an opening hand; Shuffle back, for one in a discard pile). Clicking the card marks it, and again takes the mark off.
 */
export function markOption(state: GameState, uid: Uid): Option | null {
  return state.pending?.options.find((o) => o.pick?.includes(uid)) ?? null;
}

/** The cards an option answered with cards would be answered with now: those marked, of the ones it takes. */
export function marksFor(option: Option, marked: readonly Uid[]): Uid[] {
  return (option.pick ?? []).filter((uid) => marked.includes(uid));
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

/**
 * The option a click on a card chooses now, if it chooses one: what the card
 * does directly, or, while something waits for an answer, the first it can
 * do. On a turn, a card with several things to do opens its menu instead.
 */
export function clickedOption(state: GameState, uid: Uid): Option | null {
  const direct = directOption(state, uid);
  if (direct || state.pending?.kind === "action") return direct;
  const card = stateOfCard(state, uid);
  if (card?.status !== "ready") return null;
  return state.pending?.options.find((o) => o.id === card.options[0]) ?? null;
}

/**
 * Where a card can be dropped now: a ready card where it's played (an item or
 * ally among the cards in play, anything else onto the map or the "now"
 * box), and a card the engine lets the rogue scrap on the discard pile. None:
 * it can't be picked up.
 */
export function dropZonesFor(state: GameState, uid: Uid): DropZone[] {
  const zones: DropZone[] = [];
  const option = directOption(state, uid);
  if (option) {
    const card = state.cards[uid];
    const def = card ? getCardDef(card.defId) : null;
    const toTable =
      option.kind === "play" &&
      def?.category === "player" &&
      (def.type === "item" || def.type === "ally");
    zones.push(toTable ? "table" : "play");
  }
  if (scrapOption(state.pending, uid)) zones.push("discard");
  return zones;
}

/** A card's menu: everything it can do now, less what a click on it already does. */
export function cardMenuOptions(state: GameState, uid: Uid): Option[] {
  const direct = directOption(state, uid);
  return cardOptions(state.pending, uid).filter((o) => o.id !== direct?.id);
}

/** Whether a window, test or choice is waiting: answering it takes the input. */
export function isModal(state: GameState): boolean {
  return state.pending !== null && state.pending.kind !== "action";
}

export function openOptions(state: GameState, menu: Menu): Option[] {
  if (menu?.kind === "cell") return cellOptions(state, state.pending, menu.cell);
  if (menu?.kind === "card") return cardMenuOptions(state, menu.uid);
  return [];
}
