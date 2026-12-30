/** Drawing and resolving threat cards. */
import { getScenario } from "../content/registry.ts";
import type { GameState, RogueState, Uid } from "../types.ts";
import { spawnEnemy } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import { defOf, log } from "./state.ts";
import { openWindow } from "./windows.ts";
import {
  cardsIn,
  moveCard,
  RESOLVING,
  shufflePile,
  THREAT_DECK,
  THREAT_DISCARD,
  topOf,
  zoneOf,
} from "./zones.ts";

/** How many threat cards each rogue draws a round: 1, until an Alarm threshold says otherwise. */
export function threatsEach(state: GameState): number {
  const reached = getScenario(state.scenario).alarmThresholds.filter((t) =>
    state.alarmThresholdsReached.includes(t.level),
  );
  return reached.findLast((t) => t.threatsEach !== undefined)?.threatsEach ?? 1;
}

/**
 * Draws the top threat card for a rogue and resolves it. An empty deck is
 * refilled from the discard pile.
 */
export function* drawThreat(state: GameState, rogue: RogueState): Gen {
  const card = yield* drawAndResolve(state, rogue);
  if (card === null) return;
  log(state, { type: "threatResolved", rogue: rogue.id, card });
}

/** Draws until a card isn't cancelled, resolves it, and says which it was; null with no card to draw. */
function* drawAndResolve(state: GameState, rogue: RogueState): Gen<Uid | null> {
  if (state.threatDeck.length === 0) {
    for (const uid of cardsIn(state, THREAT_DISCARD)) moveCard(state, uid, THREAT_DECK);
    shufflePile(state, THREAT_DECK);
  }
  const uid = topOf(state, THREAT_DECK);
  if (uid === undefined) return null;
  log(state, { type: "threatDrawn", rogue: rogue.id, card: uid });
  moveCard(state, uid, RESOLVING);

  const trigger = { kind: "threatDrawn" as const, rogue: rogue.id, card: uid, cancelled: false };
  yield* openWindow(state, trigger);
  if (trigger.cancelled) {
    log(state, { type: "threatCancelled", rogue: rogue.id, card: uid });
    moveCard(state, uid, THREAT_DISCARD, RESOLVING);
    return yield* drawAndResolve(state, rogue);
  }

  const def = defOf(state, uid);
  if (def.category === "enemy") {
    if (rogue.location) spawnEnemy(state, uid, rogue.location);
    else moveCard(state, uid, THREAT_DISCARD, RESOLVING);
  } else if (def.category === "danger") {
    const outcome = yield* def.resolve({ state, rogue, uid });
    if (outcome === "discard") moveCard(state, uid, THREAT_DISCARD, RESOLVING);
    else if (zoneOf(state, uid).kind === "resolving") {
      throw new Error(`${def.id} kept itself but went nowhere`);
    }
  } else {
    throw new Error(`${def.id} is not a threat card`);
  }
  return uid;
}
