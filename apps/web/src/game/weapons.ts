/**
 * What an enemy is struck with, as it is heard and seen: the blow, and for some
 * weapons and spells a swing, a shot or a casting ahead of it. Both the motions
 * (`game/motions.ts`), which wait for the blow, and the sounds
 * (`game/sounds.ts`) are planned from it.
 */
import type { GameState, SkillTest, Uid } from "@rogues/engine";
import type { SoundName } from "./sounds.ts";

/** How it sounds. The swing, or what stands for one, comes `lead` ms before the blow, as designed, and is all that is heard of one that misses. The blow's own sound starts `rise` ms before it lands, where it can be heard coming. */
export interface Strike {
  hit: SoundName;
  rise?: number;
  swing?: { sound: SoundName; lead: number };
}

const SWORD: Strike = { hit: "swordHit", swing: { sound: "swordSwing", lead: 160 } };

/** The weapons and spells with sounds of their own, by the card's id. */
const WEAPONS: Record<string, Strike> = {
  shiv: { hit: "knife" },
  "rusty-sword": SWORD,
  "varicks-silver-sword": SWORD,
  "hand-crossbow": { hit: "boltHit", swing: { sound: "boltShot", lead: 726 } },
  "blood-lance": { hit: "lanceHit", rise: 226, swing: { sound: "lanceCast", lead: 1206 } },
};

/** Anything else an enemy is struck with: bare hands, for the most part. */
const PLAIN: Strike = { hit: "enemyHit" };

/** What an attack is made with, by what started its test. */
export function strikeOf(state: GameState, { source }: Pick<SkillTest, "source">): Strike {
  const id = source?.kind === "card" ? state.cards[source.card]?.defId : undefined;
  return (id !== undefined && WEAPONS[id]) || PLAIN;
}

/** What an enemy was last struck with: the last test started before the blow says, whether it is rolled first (an attack) or after (a Spell). */
export function struckWith(state: GameState, enemy: Uid): Strike {
  const landed = state.log.findLastIndex((e) => e.type === "enemyDamaged" && e.enemy === enemy);
  const test = state.log.slice(0, Math.max(landed, 0)).findLast((e) => e.type === "testStarted");
  return test?.type === "testStarted" ? strikeOf(state, test.test) : PLAIN;
}
