/** A test whose rogue picks the stat they take it with. */
import { choose, type Gen } from "../engine/prompt.ts";
import { STAT_NAMES } from "../engine/state.ts";
import type { RogueState, Stat } from "../types.ts";

export function* chooseStat(rogue: RogueState, message: string, stats: Stat[]): Gen<Stat> {
  const answer = yield* choose(
    rogue.id,
    message,
    stats.map((stat) => ({ value: stat, label: STAT_NAMES[stat] })),
  );
  return stats.find((stat) => stat === answer) as Stat;
}
