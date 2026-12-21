/** Drawing and resolving encounter cards. */
import type { GameState, RogueState, Uid } from "../types.ts";
import { spawnEnemy } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import { beat, defOf, log } from "./state.ts";
import { openWindow } from "./windows.ts";
import {
  cardsIn,
  ENCOUNTER_DECK,
  ENCOUNTER_DISCARD,
  moveCard,
  RESOLVING,
  shufflePile,
  topOf,
  zoneOf,
} from "./zones.ts";

/**
 * Draws the top encounter card for a rogue and resolves it. An empty deck is
 * refilled from the discard pile. The card resolved is a beat, whatever it
 * asked on the way; `from` is where its step began in the log.
 */
export function* drawEncounter(state: GameState, rogue: RogueState, from = state.log.length): Gen {
  const card = yield* drawAndResolve(state, rogue);
  if (card === null) return;
  log(state, { type: "encounterResolved", rogue: rogue.id, card });
  beat(state, from);
}

/** Draws until a card isn't cancelled, resolves it, and says which it was; null with no card to draw. */
function* drawAndResolve(state: GameState, rogue: RogueState): Gen<Uid | null> {
  if (state.encounterDeck.length === 0) {
    for (const uid of cardsIn(state, ENCOUNTER_DISCARD)) moveCard(state, uid, ENCOUNTER_DECK);
    shufflePile(state, ENCOUNTER_DECK);
  }
  const uid = topOf(state, ENCOUNTER_DECK);
  if (uid === undefined) return null;
  log(state, { type: "encounterDrawn", rogue: rogue.id, card: uid });
  moveCard(state, uid, RESOLVING);

  const trigger = { kind: "encounterDrawn" as const, rogue: rogue.id, card: uid, cancelled: false };
  yield* openWindow(state, trigger);
  if (trigger.cancelled) {
    log(state, { type: "encounterCancelled", rogue: rogue.id, card: uid });
    moveCard(state, uid, ENCOUNTER_DISCARD, RESOLVING);
    return yield* drawAndResolve(state, rogue);
  }

  const def = defOf(state, uid);
  if (def.category === "enemy") {
    if (rogue.location) spawnEnemy(state, uid, rogue.location);
    else moveCard(state, uid, ENCOUNTER_DISCARD, RESOLVING);
  } else if (def.category === "danger") {
    const outcome = yield* def.resolve({ state, rogue, uid });
    if (outcome === "discard") moveCard(state, uid, ENCOUNTER_DISCARD, RESOLVING);
    else if (zoneOf(state, uid).kind === "resolving") {
      throw new Error(`${def.id} kept itself but went nowhere`);
    }
  } else {
    throw new Error(`${def.id} is not an encounter card`);
  }
  return uid;
}
