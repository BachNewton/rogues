/**
 * What an action still being built up to costs, as the screen shows it: held,
 * not spent, for as long as the rogue can back out of it. What is held is the
 * engine's to say (`heldCosts`); the state has it paid already, so a view
 * shows what is left and what is held side by side.
 *
 * And the cards played that the "now" box still has (`cardsInBox`). The engine
 * puts a card in its pile as it is played; on screen it is in one place at a
 * time, so it is in the pile only once the box is done with it.
 */
import {
  type ActionCount,
  discardPile,
  type EffectSource,
  getCardDef,
  type HeldCosts,
  type RogueId,
  type RogueState,
  rogueActions,
  type SkillTest,
  type Uid,
  zoneOf,
} from "@rogues/engine";
import { resultIn } from "./lastResult.ts";
import type { OnScreen } from "./onScreen.ts";
import { stepKind } from "./steps.ts";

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

/** What a screen shows, as far as it says where a card played is. */
type Showing = Pick<OnScreen, "state" | "held" | "step">;

/** The roll in the "now" box: the one waiting, just made or just resolved. None once its result only rests. */
function testInBox({ state, step }: Showing): SkillTest | null {
  if (step) {
    if (step.ahead) return step.ahead;
    const last = step.events.at(-1);
    if (last?.type === "rolled") return last.test;
    return stepKind(step.events) === "result" ? (resultIn(step.events)?.test ?? null) : null;
  }
  const trigger = state.pending?.trigger;
  return trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
}

/** The effect whose question the box asks, when it isn't about a roll, an encounter or an enemy's blow. */
function askedBy({ state, step }: Showing): EffectSource | null {
  const { pending } = state;
  if (step || (pending?.kind !== "choice" && pending?.kind !== "window")) return null;
  const { trigger } = pending;
  if (trigger?.kind === "encounterDrawn") return null;
  if (trigger?.kind === "wouldTakeDamage" && trigger.source === "enemy") return null;
  return state.effects.at(-1) ?? null;
}

/**
 * The cards played that the "now" box has: held for the action being built up
 * to, asking its question, or in its roll (the Spell whose price is rolled for,
 * the card the roll is named for, each card on a line of the sum). A card that
 * moves its rogue into a room which asks for a roll isn't in that roll. A card
 * that gave the round a bonus is done with, though each roll names it.
 */
export function cardsInBox(showing: Showing): Uid[] {
  const { state, held } = showing;
  const found = new Set<Uid>(held?.cards);
  const asks = askedBy(showing);
  if (asks?.kind === "card") found.add(asks.card);
  const test = testInBox(showing);
  if (test) {
    const { source, price, label, boosts } = test;
    if (source?.kind === "card") {
      const { name } = getCardDef(state.cards[source.card]?.defId ?? "");
      if (price || name === label) found.add(source.card);
    }
    for (const { card } of boosts) if (card !== null) found.add(card);
  }
  // An item stays in play, and an encounter has places of its own.
  return [...found].filter((uid) => ["discard", "removed"].includes(zoneOf(state, uid).kind));
}

/** A rogue's discard pile as the screen shows it: a card the "now" box has isn't in it. */
export function shownDiscard(showing: Showing, rogue: RogueId): Uid[] {
  const elsewhere = cardsInBox(showing);
  return discardPile(showing.state, rogue).filter((uid) => !elsewhere.includes(uid));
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
