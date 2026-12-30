/** Healing damage or treating an injury, as First Aid and the Surgeon do. */
import { discardFromPlay, heal } from "../engine/effects.ts";
import { choose, type Gen } from "../engine/prompt.ts";
import { cardName, injuriesOn } from "../engine/state.ts";
import type { GameState, RogueId, RogueState } from "../types.ts";

/** Whether there is anything to treat: damage, or an injury. */
export function canBeTreated(state: GameState, rogue: RogueState): boolean {
  return rogue.health < rogue.maxHealth || injuriesOn(state, rogue).length > 0;
}

/** Heals 2 damage on a rogue or discards one of their injuries, whichever `chooser` picks. */
export function* treat(state: GameState, chooser: RogueId, target: RogueState): Gen {
  const answer = yield* choose(chooser, "Heal or treat an injury?", [
    ...(target.health < target.maxHealth ? [{ value: "heal", label: "Heal 2 damage" }] : []),
    ...injuriesOn(state, target).map(({ uid }) => ({
      value: String(uid),
      label: `Discard ${cardName(state, uid)}`,
    })),
  ]);
  if (answer === "heal") heal(state, target, 2);
  else discardFromPlay(state, target, Number(answer));
}
