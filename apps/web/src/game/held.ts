/**
 * What an action still being built up to costs, as the screen shows it: held,
 * not spent, for as long as the rogue can back out of it. What is held is the
 * engine's to say (`heldCosts`); the state has it paid already, so a view
 * shows what is left and what is held side by side.
 */
import {
  type ActionCount,
  discardPile,
  type GameState,
  type HeldCosts,
  type RogueId,
  type RogueState,
  rogueActions,
  type Uid,
} from "@rogues/engine";

/** One kind of action: how many a turn gives, those left, and those held for the action being built up to. */
export type HeldActions = ActionCount & { held: number };

/** A rogue's actions by kind, as the engine counts them (`rogueActions`), with what is held of each. */
export interface TurnActions {
  any: HeldActions;
  /** Null for a rogue who gets none. */
  event: HeldActions | null;
}

/** What is held of an item in play: the uses it spends, and whether it exhausts. */
export type HeldItem = Pick<HeldCosts["items"][number], "uses" | "exhausts">;

export function turnActions(rogue: RogueState, held: HeldCosts | null): TurnActions {
  const own = held?.rogue === rogue.id ? held : null;
  const { any, event } = rogueActions(rogue);
  return {
    any: { ...any, held: own?.actions ?? 0 },
    event: event && { ...event, held: own?.eventActions ?? 0 },
  };
}

/** The same actions with none left or held: how they show on a rogue whose turn it isn't. */
export function noneLeft({ any, event }: TurnActions): TurnActions {
  const none = { left: 0, held: 0 };
  return { any: { ...any, ...none }, event: event && { ...event, ...none } };
}

/** The gear held of a rogue. */
export function heldGear(held: HeldCosts | null, rogue: RogueId): number {
  return held?.rogue === rogue ? held.gear : 0;
}

/** What is held of an item in play; null for one the action doesn't use. */
export function heldItem(held: HeldCosts | null, uid: Uid): HeldItem | null {
  return held?.items.find((item) => item.card === uid) ?? null;
}

/** Whether a card has been played for the action, and goes back to the hand if it is backed out of. */
export function isHeld(held: HeldCosts | null, uid: Uid): boolean {
  return held?.cards.includes(uid) ?? false;
}

/** A rogue's discard pile as the screen shows it: a card that is held isn't in it yet. */
export function shownDiscard(
  { state, held }: { state: GameState; held: HeldCosts | null },
  rogue: RogueId,
): Uid[] {
  return discardPile(state, rogue).filter((uid) => !isHeld(held, uid));
}

/** Whether a player holding these seats can back out: only whoever plays the rogue whose action it is. */
export function mayBackOut(held: HeldCosts | null, seats: readonly RogueId[]): boolean {
  return held !== null && seats.includes(held.rogue);
}

/** A mark of a row (a pip per action, a pip per use): there, held, or gone. */
export function markAt(i: number, left: number, held: number): boolean | "held" {
  return i < left ? true : i < left + held ? "held" : false;
}

/** What is held, after a number in words: "4 of 4 actions left, 1 held". */
export function heldWords(n: number): string {
  return n > 0 ? `, ${n} held` : "";
}
