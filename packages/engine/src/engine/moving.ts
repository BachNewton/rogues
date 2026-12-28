/** A rogue moving from room to room: the attacks leaving draws, and what arriving sets off. */
import { getLocationDef } from "../content/registry.ts";
import type { CellId, EnemyState, GameState, RogueState } from "../types.ts";
import { setFreeMove, unhide } from "./effects.ts";
import { enemyAttack } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import { canHide, enemiesAt, getLocation, log } from "./state.ts";

/** The enemies that attack a rogue who moves out of their room now, in the order they do: every one there, unless the rogue is hidden. */
export function opportunists(state: GameState, rogue: RogueState): EnemyState[] {
  return rogue.location === null || rogue.hidden ? [] : enemiesAt(state, rogue.location);
}

export interface MoveOptions {
  /** Leaving draws no opportunity attacks (Quick). */
  unopposed?: boolean;
}

/**
 * Moves a rogue to an adjacent location and resolves everything moving sets
 * off. The opportunity attacks come first, in the room they are leaving: a
 * rogue those kill never moved.
 */
export function* moveRogue(
  state: GameState,
  rogue: RogueState,
  to: CellId,
  { unopposed = false }: MoveOptions = {},
): Gen {
  const from = rogue.location;
  if (!from) throw new Error(`${rogue.id} is not on the map`);
  if (!unopposed) {
    for (const enemy of [...opportunists(state, rogue)]) {
      yield* enemyAttack(state, enemy, rogue, { leaving: true });
      if (rogue.status !== "active") return;
    }
  }

  rogue.location = to;
  rogue.movedThisTurn = true;
  log(state, { type: "moved", rogue: rogue.id, from, to });
  setFreeMove(state, rogue, false);

  const location = getLocation(state, to);
  const turnsOver = !location.revealed;
  const front = getLocationDef(location.front);
  if (turnsOver) {
    location.revealed = true;
    log(state, { type: "revealed", cell: to, location: location.front });
  }
  if (!canHide(state, rogue)) unhide(state, rogue);
  const ctx = { state, rogue, cell: to };
  if (turnsOver) {
    if (front.onReveal) yield* front.onReveal(ctx);
    log(state, { type: "revealResolved", cell: to });
  }
  if (front.onEnter && !location.disabled.includes("onEnter") && rogue.status === "active") {
    yield* front.onEnter(ctx);
  }
}
