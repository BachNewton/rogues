/**
 * What an option brings on a rogue for moving out of their room: who attacks
 * them on the way out, what in the room hurts them, and what that comes to. For a UI to show before the
 * player commits to the move. It only reads the state, and takes every attack
 * to land: Dodge may still prevent one.
 */
import { opportunists, trapsOnLeaving } from "./engine/moving.ts";
import { cardName, enemyDef, getRogue } from "./engine/state.ts";
import type { GameState, Option, Uid } from "./types.ts";
import { listed, nameOf } from "./why.ts";

export interface Provoked {
  /** The enemies that attack, in the order they do. One that comes after a blow that kills never gets to. */
  enemies: Uid[];
  /** What is attached to the room that hurts them then (Razor Wire), in the order it does. */
  dangers: Uid[];
  /** The damage all of these deal between them. */
  damage: number;
  /** How far they raise the Alarm between them. */
  alarm: number;
  /** The damage would kill the rogue, who then doesn't move at all. */
  kills: boolean;
  /** All of that in words: "Imperial Guard attacks Lydia on the way out, for 1 damage." */
  text: string;
}

/** What an option of the pending prompt provokes; null for one that provokes nothing: any but a move, or one out of a room where nothing hurts them for leaving. */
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
  const dangers: Uid[] = [];
  for (const trap of trapsOnLeaving(state, rogue.location)) {
    if (damage >= rogue.health) break;
    dangers.push(trap.uid);
    damage += trap.damage;
  }
  if (attackers.length === 0 && dangers.length === 0) return null;
  const kills = damage >= rogue.health;

  const tally = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    return listed([...counts].map(([name, n]) => (n > 1 ? `${n} ${name}s` : name)));
  };
  const attack = attackers.length > 1 ? "attack" : "attacks";
  const harms = [
    ...(attackers.length > 0
      ? [`${tally(attackers.map((e) => enemyDef(e).name))} ${attack} ${nameOf(rogue)}`]
      : []),
    ...(dangers.length > 0
      ? [
          `${dangers.length > 1 ? `${dangers.length} × ` : ""}${cardName(state, dangers[0] as Uid)} hurts ${nameOf(rogue)}`,
        ]
      : []),
  ].join(" and ");
  const hurt = damage > 0 ? `, for ${damage} damage` : "";
  const text = [
    `${harms} on the way out${hurt}.`,
    ...(alarm > 0 ? [`The Alarm rises by ${alarm}.`] : []),
    ...(kills ? [`It would kill ${nameOf(rogue)}.`] : []),
  ].join(" ");
  return { enemies: attackers.map((e) => e.uid), dangers, damage, alarm, kills, text };
}
