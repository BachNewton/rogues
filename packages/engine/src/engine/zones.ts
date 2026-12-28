/**
 * Where the cards are. The state keeps each zone as an array; this module is
 * the only code that adds to, removes from or reorders those arrays. A card
 * comes into the game with `createCard` and changes zone with `moveCard`, which
 * logs the move.
 */
import { getCardDef } from "../content/registry.ts";
import type { CardInstance, GameState, RogueId, Uid, Zone } from "../types.ts";
import { getLocation, getRogue, log, rollFavours, shuffle } from "./state.ts";

export const deckOf = (rogue: RogueId): Zone => ({ kind: "deck", rogue });
export const handOf = (rogue: RogueId): Zone => ({ kind: "hand", rogue });
export const discardOf = (rogue: RogueId): Zone => ({ kind: "discard", rogue });
export const inPlayOf = (rogue: RogueId): Zone => ({ kind: "inPlay", rogue });
export const ENCOUNTER_DECK: Zone = { kind: "encounterDeck" };
export const ENCOUNTER_DISCARD: Zone = { kind: "encounterDiscard" };
export const RESOLVING: Zone = { kind: "resolving" };
export const SET_ASIDE: Zone = { kind: "setAside" };

/** Whether two zones are the same place. Enemies on the map are one zone, whichever cell they stand in. */
export function sameZone(a: Zone, b: Zone): boolean {
  if (a.kind !== b.kind) return false;
  if ("rogue" in a && "rogue" in b) return a.rogue === b.rogue;
  if (a.kind === "attached" && b.kind === "attached") return a.cell === b.cell;
  return true;
}

export function zoneName(zone: Zone): string {
  if ("rogue" in zone) return zone.rogue === null ? zone.kind : `${zone.rogue}'s ${zone.kind}`;
  if ("cell" in zone) return `${zone.kind} at ${zone.cell}`;
  return zone.kind;
}

/** Every zone of a game: each rogue's, the shared ones, and the map's cell by cell. */
export function allZones(state: GameState): Zone[] {
  const zones: Zone[] = [];
  for (const { id } of state.rogues) {
    zones.push(deckOf(id), handOf(id), discardOf(id), inPlayOf(id), { kind: "removed", rogue: id });
  }
  zones.push(ENCOUNTER_DECK, ENCOUNTER_DISCARD, RESOLVING, SET_ASIDE);
  for (const { cell } of state.locations) {
    zones.push({ kind: "enemies", cell }, { kind: "attached", cell });
  }
  zones.push({ kind: "removed", rogue: null });
  return zones;
}

/** A zone's own array of uids, for the zones kept as one. */
function pileOf(state: GameState, zone: Zone): Uid[] | null {
  switch (zone.kind) {
    case "deck":
      return getRogue(state, zone.rogue).deck;
    case "hand":
      return getRogue(state, zone.rogue).hand;
    case "discard":
      return getRogue(state, zone.rogue).discard;
    case "removed":
      return zone.rogue === null ? state.removed : getRogue(state, zone.rogue).removed;
    case "encounterDeck":
      return state.encounterDeck;
    case "encounterDiscard":
      return state.encounterDiscard;
    case "resolving":
      return state.resolving;
    case "setAside":
      return state.setAside;
    case "attached":
      return getLocation(state, zone.cell).attachments;
    case "inPlay":
    case "enemies":
      return null;
  }
}

/**
 * The cards in a zone, in the order they arrived: a deck's top is last, a
 * discard pile's newest card is last. A copy.
 */
export function cardsIn(state: GameState, zone: Zone): Uid[] {
  if (zone.kind === "inPlay") return getRogue(state, zone.rogue).inPlay.map((c) => c.uid);
  if (zone.kind === "enemies") {
    return state.enemies.filter((e) => e.location === zone.cell).map((e) => e.uid);
  }
  return [...(pileOf(state, zone) as Uid[])];
}

/** The card on top of a deck or pile, the next to be drawn from it; undefined when it is empty. */
export function topOf(state: GameState, zone: Zone): Uid | undefined {
  return cardsIn(state, zone).at(-1);
}

/** The first card with a def id in a zone, from the bottom of the pile; null if there is none. */
export function findIn(state: GameState, zone: Zone, defId: string): Uid | null {
  return cardsIn(state, zone).find((uid) => state.cards[uid]?.defId === defId) ?? null;
}

/** The zone a card is in. */
export function zoneOf(state: GameState, uid: Uid): Zone {
  for (const rogue of state.rogues) {
    if (rogue.deck.includes(uid)) return deckOf(rogue.id);
    if (rogue.hand.includes(uid)) return handOf(rogue.id);
    if (rogue.discard.includes(uid)) return discardOf(rogue.id);
    if (rogue.inPlay.some((c) => c.uid === uid)) return inPlayOf(rogue.id);
    if (rogue.removed.includes(uid)) return { kind: "removed", rogue: rogue.id };
  }
  if (state.encounterDeck.includes(uid)) return { ...ENCOUNTER_DECK };
  if (state.encounterDiscard.includes(uid)) return { ...ENCOUNTER_DISCARD };
  if (state.resolving.includes(uid)) return { ...RESOLVING };
  if (state.setAside.includes(uid)) return { ...SET_ASIDE };
  const enemy = state.enemies.find((e) => e.uid === uid);
  if (enemy) return { kind: "enemies", cell: enemy.location };
  for (const location of state.locations) {
    if (location.attachments.includes(uid)) return { kind: "attached", cell: location.cell };
  }
  if (state.removed.includes(uid)) return { kind: "removed", rogue: null };
  throw new Error(`Card ${uid} is in no zone`);
}

/**
 * Where a card goes when it leaves play: its owner's discard pile, the
 * encounter discard pile, or, for a scenario card, out of the game.
 */
export function discardZoneOf(state: GameState, uid: Uid): Zone {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card ${uid}`);
  if (card.owner !== null) return discardOf(card.owner);
  return card.scenario ? { kind: "removed", rogue: null } : { ...ENCOUNTER_DISCARD };
}

function take(state: GameState, uid: Uid, from: Zone): void {
  if (from.kind === "inPlay") {
    const inPlay = getRogue(state, from.rogue).inPlay;
    inPlay.splice(
      inPlay.findIndex((c) => c.uid === uid),
      1,
    );
    return;
  }
  if (from.kind === "enemies") {
    state.enemies.splice(
      state.enemies.findIndex((e) => e.uid === uid),
      1,
    );
    return;
  }
  const pile = pileOf(state, from) as Uid[];
  pile.splice(pile.indexOf(uid), 1);
}

/** Adds a card to a zone: on top of a pile, or as a fresh card in play or enemy on the map. */
function put(state: GameState, uid: Uid, to: Zone): void {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card ${uid}`);
  if (to.kind === "inPlay") {
    const def = getCardDef(card.defId);
    const usesLeft = def.category === "player" ? def.uses : null;
    getRogue(state, to.rogue).inPlay.push({ uid, exhausted: false, usesLeft });
    return;
  }
  if (to.kind === "enemies") {
    getLocation(state, to.cell); // fail fast on a cell with no location
    state.enemies.push({
      uid,
      defId: card.defId,
      location: to.cell,
      damage: 0,
      favours: rollFavours(state),
    });
    return;
  }
  (pileOf(state, to) as Uid[]).push(uid);
}

/**
 * Brings a new card into the game, in a zone. Setup builds the opening this
 * way: every card in its owner's deck, the encounter deck or set aside.
 */
export function createCard(
  state: GameState,
  defId: string,
  owner: RogueId | null,
  zone: Zone,
  scenario = false,
): Uid {
  getCardDef(defId); // fail fast on unknown ids
  const card: CardInstance = { uid: state.cards.length, defId, owner };
  if (scenario) card.scenario = true;
  state.cards.push(card);
  put(state, card.uid, zone);
  return card.uid;
}

/**
 * Moves a card from the zone it is in to another and logs the move. Every
 * change of zone goes through here. The card lands on top of a pile; put into
 * play it is ready, with all its uses; put on the map it is an undamaged enemy.
 *
 * `from` is where the caller expects the card to be: the move is refused if it
 * is somewhere else.
 */
export function moveCard(state: GameState, uid: Uid, to: Zone, from?: Zone): void {
  const actual = zoneOf(state, uid);
  if (from && !sameZone(actual, from)) {
    throw new Error(`Card ${uid} is in ${zoneName(actual)}, not ${zoneName(from)}`);
  }
  if (sameZone(actual, to)) throw new Error(`Card ${uid} is already in ${zoneName(to)}`);
  take(state, uid, actual);
  put(state, uid, to);
  log(state, { type: "cardMoved", card: uid, from: actual, to: { ...to } });
}

/** Shuffles a rogue's deck or the encounter deck. */
export function shufflePile(state: GameState, zone: Zone): void {
  if (zone.kind !== "deck" && zone.kind !== "encounterDeck") {
    throw new Error(`${zoneName(zone)} is never shuffled`);
  }
  const pile = pileOf(state, zone) as Uid[];
  shuffle(state, pile);
  if (pile.length > 1) log(state, { type: "shuffled", zone: { ...zone } });
}

/** Reorders a pile so the named cards are on top, the first name topmost. For arranged setups. */
export function stackOnTop(state: GameState, zone: Zone, defIds: string[]): void {
  const pile = pileOf(state, zone);
  if (!pile) throw new Error(`${zoneName(zone)} is not a pile`);
  const picked: Uid[] = [];
  for (const defId of defIds) {
    const uid = pile.find((u) => state.cards[u]?.defId === defId && !picked.includes(u));
    if (uid === undefined) throw new Error(`arrange: no ${defId} left to stack`);
    picked.push(uid);
  }
  const rest = pile.filter((uid) => !picked.includes(uid));
  pile.splice(0, pile.length, ...rest, ...picked.reverse());
}
