/** Drawing and resolving encounter cards. */
import type { GameState, RogueState } from "../types.ts";
import { spawnEnemy } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import { defOf, log, shuffle } from "./state.ts";
import { openWindow } from "./windows.ts";

/** Draws the top encounter card for a rogue. An empty deck is refilled from the discard pile. */
export function* drawEncounter(state: GameState, rogue: RogueState): Gen {
  if (state.encounterDeck.length === 0) {
    state.encounterDeck = state.encounterDiscard;
    state.encounterDiscard = [];
    shuffle(state, state.encounterDeck);
  }
  const uid = state.encounterDeck.pop();
  if (uid === undefined) return;
  state.resolving.push(uid);
  log(state, { type: "encounterDrawn", rogue: rogue.id, card: uid });
  const done = () => {
    state.resolving = state.resolving.filter((u) => u !== uid);
  };

  const trigger = { kind: "encounterDrawn" as const, rogue: rogue.id, card: uid, cancelled: false };
  yield* openWindow(state, trigger);
  if (trigger.cancelled) {
    done();
    state.encounterDiscard.push(uid);
    log(state, { type: "encounterCancelled", rogue: rogue.id, card: uid });
    yield* drawEncounter(state, rogue);
    return;
  }

  const def = defOf(state, uid);
  if (def.category === "enemy") {
    done();
    if (rogue.location) spawnEnemy(state, uid, rogue.location);
    else state.encounterDiscard.push(uid);
  } else if (def.category === "danger") {
    const outcome = yield* def.resolve({ state, rogue, uid });
    done();
    if (outcome === "discard") state.encounterDiscard.push(uid);
  } else {
    throw new Error(`${def.id} is not an encounter card`);
  }
}
