/** Playing cards from hand and using cards in play. */
import type { ItemAbility, ItemContext } from "../defs.ts";
import type { EffectSource, GameState, InPlayCard, RogueState, Trigger, Uid } from "../types.ts";
import { discardFromPlay, playCost, removeFrom, toDiscard } from "./effects.ts";
import type { Gen } from "./prompt.ts";
import { log, playerDefOf } from "./state.ts";

export function canAfford(state: GameState, rogue: RogueState, uid: Uid): boolean {
  return rogue.gear >= playCost(state, rogue, uid);
}

function payFor(state: GameState, rogue: RogueState, uid: Uid): void {
  const cost = playCost(state, rogue, uid);
  if (cost > rogue.gear) throw new Error(`${rogue.id} can't afford card ${uid}`);
  rogue.gear -= cost;
  if (cost > 0) log(state, { type: "gear", rogue: rogue.id, amount: -cost });
}

/** Plays an event from hand: pays, discards it, then resolves it. */
/**
 * Runs an effect's rule with it on the stack of effects being resolved, so
 * whatever it asks, and any test it starts, belong to it.
 */
export function* resolvingEffect<T>(state: GameState, source: EffectSource, rule: Gen<T>): Gen<T> {
  state.effects.push(source);
  try {
    return yield* rule;
  } finally {
    state.effects.pop();
  }
}

/** What is being resolved now: the innermost effect, else the encounter card; null for a basic action. */
export function currentSource(state: GameState): EffectSource | null {
  const effect = state.effects.at(-1);
  if (effect) return effect;
  const encounter = state.resolving.at(-1);
  return encounter === undefined ? null : { kind: "card", card: encounter };
}

export function* playEvent(
  state: GameState,
  rogue: RogueState,
  uid: Uid,
  trigger: Trigger | null,
): Gen {
  const def = playerDefOf(state, uid);
  payFor(state, rogue, uid);
  rogue.eventsPlayedThisRound++;
  removeFrom(rogue.hand, uid);
  toDiscard(state, uid);
  log(state, { type: "played", rogue: rogue.id, card: uid });
  const ctx = { state, rogue, uid };
  const source: EffectSource = { kind: "card", card: uid };
  if (def.fast) yield* resolvingEffect(state, source, def.fast.resolve(ctx, trigger));
  else if (def.action) yield* resolvingEffect(state, source, def.action.resolve(ctx));
}

/** Puts an item from hand into play. */
export function playItem(state: GameState, rogue: RogueState, uid: Uid): void {
  const def = playerDefOf(state, uid);
  payFor(state, rogue, uid);
  removeFrom(rogue.hand, uid);
  rogue.inPlay.push({ uid, exhausted: false, usesLeft: def.uses });
  log(state, { type: "played", rogue: rogue.id, card: uid });
}

export function findAbility(state: GameState, uid: Uid, abilityId: string): ItemAbility {
  const ability = playerDefOf(state, uid).abilities?.find((a) => a.id === abilityId);
  if (!ability) throw new Error(`Card ${uid} has no ability ${abilityId}`);
  return ability;
}

/** Whether an item's ability can be used now, costs and conditions included. */
export function canUseAbility(
  state: GameState,
  rogue: RogueState,
  item: InPlayCard,
  ability: ItemAbility,
  trigger: Trigger | null,
): boolean {
  if (ability.exhaust && item.exhausted) return false;
  // A card without uses (usesLeft null) never runs out: Varick's Silver Sword.
  if (ability.spendUse && item.usesLeft !== null && item.usesLeft <= 0) return false;
  const ctx: ItemContext = { state, rogue, uid: item.uid, item };
  return ability.canUse ? ability.canUse(ctx, trigger) : true;
}

/** Uses an item's ability: exhausts it and spends a use as the ability says, then resolves it. */
export function* useAbility(
  state: GameState,
  rogue: RogueState,
  uid: Uid,
  abilityId: string,
  trigger: Trigger | null,
): Gen {
  const item = rogue.inPlay.find((c) => c.uid === uid);
  if (!item) throw new Error(`Card ${uid} is not in play for ${rogue.id}`);
  const ability = findAbility(state, uid, abilityId);
  if (ability.exhaust) item.exhausted = true;
  if (ability.spendUse && item.usesLeft !== null) item.usesLeft--;
  log(state, { type: "ability", rogue: rogue.id, card: uid, ability: abilityId });
  yield* resolvingEffect(
    state,
    { kind: "card", card: uid },
    ability.resolve({ state, rogue, uid, item }, trigger),
  );
  if (item.usesLeft === 0 && rogue.inPlay.includes(item)) discardFromPlay(state, rogue, uid);
}
