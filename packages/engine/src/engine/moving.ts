/** A rogue moving from room to room: the attacks leaving draws, and what arriving sets off. */
import { getLocationDef } from "../content/registry.ts";
import type { CellId, EnemyState, GameState, RogueState, Uid } from "../types.ts";
import { dealDamage, setFreeMove, unhide } from "./effects.ts";
import { bossAppears, enemyAttack } from "./enemies.ts";
import type { Gen } from "./prompt.ts";
import {
  burdensOn,
  canHide,
  dangerDefOf,
  enemiesAt,
  getLocation,
  log,
  onOwnTurn,
  roguesAt,
} from "./state.ts";

/** The enemies that attack a rogue who moves out of their room now, in the order they do: every one there, unless the rogue is hidden. */
export function opportunists(state: GameState, rogue: RogueState): EnemyState[] {
  return rogue.location === null || rogue.hidden ? [] : enemiesAt(state, rogue.location);
}

/** What is attached to a room that hurts a rogue who moves out of it, hidden or not (Razor Wire), and by how much. */
export function trapsOnLeaving(
  state: GameState,
  cell: CellId | null,
): { uid: Uid; damage: number }[] {
  if (cell === null) return [];
  return getLocation(state, cell).attachments.flatMap((uid) => {
    const damage = dangerDefOf(state, uid).attachment?.damageOnLeaving ?? 0;
    return damage > 0 ? [{ uid, damage }] : [];
  });
}

/** How many times a rogue has moved in the turn they are taking. */
function movesThisTurn(state: GameState, rogue: RogueState): number {
  const start = state.log.findLastIndex((e) => e.type === "turnStarted");
  return state.log.slice(start).filter((e) => e.type === "moved" && e.rogue === rogue.id).length;
}

export interface MoveOptions {
  /** Leaving draws no opportunity attacks (Quick). */
  unopposed?: boolean;
}

/** Turns a face-down location over and resolves its On Reveal, whatever revealed it. Its locks stay. */
export function* revealLocation(state: GameState, cell: CellId): Gen {
  const location = getLocation(state, cell);
  location.revealed = true;
  log(state, { type: "revealed", cell, location: location.front });
  for (const rogue of roguesAt(state, cell)) if (!canHide(state, rogue)) unhide(state, rogue);
  const { hidesBoss, onReveal } = getLocationDef(location.front);
  if (hidesBoss) bossAppears(state, cell);
  if (onReveal) yield* onReveal({ state, cell });
  log(state, { type: "revealResolved", cell });
}

/**
 * Moves a rogue to another location, connected or not, and resolves everything
 * moving sets off. The opportunity attacks come first, then what the room they
 * are leaving does to them: a rogue those kill never moved.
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
  for (const { uid, damage } of trapsOnLeaving(state, from)) {
    log(state, { type: "dangerActed", card: uid, rogue: rogue.id, leaving: true });
    yield* dealDamage(state, rogue, damage, "danger");
    if (rogue.status !== "active") return;
  }

  rogue.location = to;
  rogue.movedThisTurn = true;
  log(state, { type: "moved", rogue: rogue.id, from, to });
  setFreeMove(state, rogue, false);

  const location = getLocation(state, to);
  const front = getLocationDef(location.front);
  if (!location.revealed) yield* revealLocation(state, to);
  else if (!canHide(state, rogue)) unhide(state, rogue);
  if (front.onEnter && !location.disabled.includes("onEnter") && rogue.status === "active") {
    yield* front.onEnter({ state, rogue, cell: to });
  }
  if (!onOwnTurn(state, rogue)) return;
  const moves = movesThisTurn(state, rogue);
  for (const { uid, does } of burdensOn(state, rogue)) {
    if (does.onMove && rogue.status === "active") yield* does.onMove({ state, rogue, uid }, moves);
  }
}
