/**
 * The attack on screen: which enemy is attacking which rogue, for as long as
 * the player is looking at it. That is while the step of the attack is shown,
 * and while a window on the damage it would do waits for an answer (Dodge), so
 * the player knows which enemy they are answering. Read from what the engine
 * logged: `enemyAttacked` comes before the damage, and before any window on it.
 */
import type { GameEvent, GameState, RogueId, Uid } from "@rogues/engine";

export interface AttackOn {
  enemy: Uid;
  rogue: RogueId;
  /** The damage it did, or would do; null when it isn't known yet. */
  amount: number | null;
}

type Attacked = Extract<GameEvent, { type: "enemyAttacked" }>;

const isAttack = (e: GameEvent): e is Attacked => e.type === "enemyAttacked";

/** The attack being shown: in the step on screen (`events`), or waiting on a window. */
export function attackOn(state: GameState, events: readonly GameEvent[] | null): AttackOn | null {
  if (events) {
    const at = events.findLastIndex(isAttack);
    const attack = events[at];
    if (!attack || !isAttack(attack)) return null;
    let amount: number | null = null;
    for (const e of events.slice(at + 1)) {
      if (e.type === "damage" && e.rogue === attack.rogue) amount = (amount ?? 0) + e.amount;
      if (e.type === "damagePrevented" && e.rogue === attack.rogue) amount = amount ?? 0;
    }
    return { enemy: attack.enemy, rogue: attack.rogue, amount };
  }
  const trigger = state.pending?.trigger;
  if (trigger?.kind !== "wouldTakeDamage" || trigger.source !== "enemy") return null;
  const attack = state.log.findLast(isAttack);
  return attack ? { enemy: attack.enemy, rogue: attack.rogue, amount: trigger.amount } : null;
}
