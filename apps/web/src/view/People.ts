/** How the players of a campaign are named, wherever they are. */
import { listed } from "@rogues/engine";
import type { Person } from "@rogues/server/protocol";

/** A player's name, or "Someone" until they give one. */
export function nameOf(player: { name: string }): string {
  return player.name.trim() || "Someone";
}

/** Who has played in a campaign, for this player: "Sarah and you", "Sarah, Tom and you", "Only you". */
export function playedBy(people: readonly Person[], me: { who: string; name: string }): string {
  // The same player on another device goes by the same name there.
  const others = people.filter((p) => p.who !== me.who && nameOf(p) !== nameOf(me));
  const names = [...new Set(others.map(nameOf))];
  if (names.length === 0) return "Only you";
  return listed(names.length < people.length ? [...names, "you"] : names);
}
