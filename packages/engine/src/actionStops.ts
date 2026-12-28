/**
 * The basic actions something in play forbids: what a card's "stopped" is
 * (`cardStates.ts`), for moving, picking a lock and Sneaking. The pending prompt
 * holds only what can be done, so what is stopped is told apart here.
 */
import { cantBeHidden, keptHere, noLockToPick } from "./content/explain.ts";
import type { Blocker, Explanation } from "./defs.ts";
import { moveActionCost } from "./engine/actions.ts";
import { nearbyLockedCells } from "./engine/effects.ts";
import { keepersOf } from "./engine/leaving.ts";
import { nearbyEnemies, sneakTarget } from "./engine/rules.ts";
import { getLocation, getRogue, neighbours } from "./engine/state.ts";
import type { CellId, GameState, RogueId } from "./types.ts";

/** A basic action that could be taken this instant, but for `reason.by`. `cell` is where: the room moved to, or whose lock is picked. */
export type ActionStop = ({ action: "move" | "pickLock"; cell: CellId } | { action: "sneak" }) & {
  reason: { kind: "stopped"; by: [Blocker, ...Blocker[]] };
  plain: string;
  detail: string;
};

/** Every basic action of this rogue's that only something in play stops; none, but while they are choosing what to do on their turn. */
export function actionStops(state: GameState, rogueId: RogueId): ActionStop[] {
  const rogue = getRogue(state, rogueId);
  const here = rogue.location;
  const prompt = state.pending;
  if (prompt?.kind !== "action" || !prompt.players.includes(rogueId) || !here) return [];
  const stops: ActionStop[] = [];
  const add = (
    what: { action: "move" | "pickLock"; cell: CellId } | { action: "sneak" },
    { plain, detail, stoppedBy }: Explanation,
  ) => {
    if (stoppedBy)
      stops.push({ ...what, reason: { kind: "stopped", by: stoppedBy }, plain, detail });
  };

  const locked = (cell: CellId) => getLocation(state, cell).locks > 0;
  const [keeper, ...others] = keepersOf(state, rogue);
  if (keeper && !locked(here) && rogue.actionsLeft >= moveActionCost(state, rogue)) {
    const why = keptHere(
      state,
      rogue,
      [keeper, ...others],
      "Moving takes you to a connected location.",
    );
    for (const cell of neighbours(state, here))
      if (!locked(cell)) add({ action: "move", cell }, why);
  }
  if (rogue.actionsLeft > 0) {
    // Its explanation names a blocker only when there is a lock in reach and something stops the pick.
    const why = noLockToPick(state, rogue, "Pick a lock");
    for (const cell of nearbyLockedCells(state, rogue)) add({ action: "pickLock", cell }, why);
    if (sneakTarget(state, rogue) === null && nearbyEnemies(state, rogue).length > 0) {
      add({ action: "sneak" }, cantBeHidden(state, rogue));
    }
  }
  return stops;
}

/** What each basic action is, for a player who asks. */
export const ACTION_RULES: Record<"attack" | "pickLock" | "sneak", string> = {
  attack: "Might test against the Defense of an enemy in your room. Success deals 1 damage.",
  pickLock:
    "Dexterity test against the Defense of your room or one next to it. Success removes a lock.",
  sneak:
    "Agility test against the highest Awareness among enemies in your room and next to it. Success hides you.",
};
