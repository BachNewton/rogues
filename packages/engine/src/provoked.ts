/**
 * What an option brings on a rogue for moving out of their room: who attacks
 * them on the way out, and what that comes to. For a UI to show before the
 * player commits to the move. It only reads the state, and takes every attack
 * to land: Dodge may still prevent one.
 */
import { opportunists } from "./engine/moving.ts";
import { enemyDef, getRogue } from "./engine/state.ts";
import type { GameState, Option, Uid } from "./types.ts";
import { listed, nameOf } from "./why.ts";

export interface Provoked {
  /** The enemies that attack, in the order they do. One that comes after a blow that kills never gets to. */
  enemies: Uid[];
  /** The damage they deal between them. */
  damage: number;
  /** How far they raise the Alarm between them. */
  alarm: number;
  /** The damage would kill the rogue, who then doesn't move at all. */
  kills: boolean;
  /** All of that in words: "Imperial Guard attacks Lydia on the way out, for 1 damage." */
  text: string;
}

/** What an option of the pending prompt provokes; null for one that provokes nothing: any but a move, a hidden rogue's, or one out of a room with no enemy in it. */
export function provokedBy(state: GameState, option: Option): Provoked | null {
  if (option.kind !== "move") return null;
  const rogue = getRogue(state, option.player);
  const attackers = [];
  let damage = 0;
  let alarm = 0;
  for (const enemy of opportunists(state, rogue)) {
    if (damage >= rogue.health) break;
    const def = enemyDef(enemy);
    attackers.push(enemy);
    damage += def.damage;
    alarm += def.attackRaisesAlarm ?? 0;
  }
  if (attackers.length === 0) return null;
  const kills = damage >= rogue.health;

  const counts = new Map<string, number>();
  for (const { name } of attackers.map(enemyDef)) counts.set(name, (counts.get(name) ?? 0) + 1);
  const who = listed([...counts].map(([name, n]) => (n > 1 ? `${n} ${name}s` : name)));
  const attack = attackers.length > 1 ? "attack" : "attacks";
  const hurt = damage > 0 ? `, for ${damage} damage` : "";
  const text = [
    `${who} ${attack} ${nameOf(rogue)} on the way out${hurt}.`,
    ...(alarm > 0 ? [`The Alarm rises by ${alarm}.`] : []),
    ...(kills ? [`It would kill ${nameOf(rogue)}.`] : []),
  ].join(" ");
  return { enemies: attackers.map((e) => e.uid), damage, alarm, kills, text };
}
