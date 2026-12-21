/**
 * Facts about the game, worded for the detail line of a card's whyNot: where
 * things are, who is hurt, what a test is. Cards build their explanations from
 * these so the same fact always reads the same way.
 */
import type { Explanation } from "../defs.ts";
import { isPinned } from "../engine/effects.ts";
import {
  defOf,
  enemiesAt,
  enemyDef,
  getLocation,
  getRogue,
  isHiddenFrom,
  neighbours,
  rogueDef,
  visibleSide,
} from "../engine/state.ts";
import type { CellId, GameState, RogueState, SkillTest, Trigger } from "../types.ts";

export function nameOf(rogue: RogueState): string {
  return rogueDef(rogue).name;
}

/** "B1 (Cell Block A)". */
export function place(state: GameState, cell: CellId): string {
  return `${cell} (${visibleSide(getLocation(state, cell)).name})`;
}

export function places(state: GameState, cells: CellId[]): string {
  return cells.map((cell) => place(state, cell)).join(", ");
}

/** The rogue's location and every location connected to it. */
export function aroundRogue(state: GameState, rogue: RogueState): CellId[] {
  return rogue.location ? [rogue.location, ...neighbours(state, rogue.location)] : [];
}

/** "Imperial Guard at B2, Varick, the Prison Warden at B1", or "none". */
export function enemiesIn(state: GameState, cells: CellId[]): string {
  const found = cells.flatMap((cell) =>
    enemiesAt(state, cell).map((e) => `${enemyDef(e).name} at ${e.location}`),
  );
  return found.length > 0 ? found.join(", ") : "none";
}

/** "Spider: 6/8 health, injured (Sprained Ankle)". */
export function condition(state: GameState, rogue: RogueState): string {
  const injuries = rogue.inPlay.flatMap((c) => {
    const def = defOf(state, c.uid);
    return def.category === "danger" && def.injury ? [def.name] : [];
  });
  const hurt = injuries.length > 0 ? `injured (${injuries.join(", ")})` : "no injuries";
  return `${nameOf(rogue)}: ${rogue.health}/${rogue.maxHealth} health, ${hurt}`;
}

/** "Spider's Pick a lock (Dexterity vs 8)". */
export function describeTest(state: GameState, test: SkillTest): string {
  const stats = test.stats.map((s) => s[0]?.toUpperCase() + s.slice(1)).join(" + ");
  return `${nameOf(getRogue(state, test.rogue))}'s ${test.label} (${stats} vs ${test.target})`;
}

/** The test a "beforeTest" or "afterRoll" trigger is about, if any. */
export function triggerTest(trigger: Trigger | null): SkillTest | null {
  if (!trigger || (trigger.kind !== "beforeTest" && trigger.kind !== "afterRoll")) return null;
  return trigger.test;
}

/** Why a rogue can't pick a lock: off the map, pinned, or no lock in reach. */
export function noLockToPick(state: GameState, rogue: RogueState, name: string): Explanation {
  if (!rogue.location) {
    return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  }
  if (isPinned(state, rogue)) {
    const pinner = enemiesAt(state, rogue.location).find(
      (e) => enemyDef(e).pinsRogues && !isHiddenFrom(rogue, e),
    );
    const who = pinner ? enemyDef(pinner).name : "An enemy";
    return {
      plain: `${who.split(",")[0]} stops lock picks`,
      detail: `${who} at ${place(state, rogue.location)} stops rogues there picking locks unless they are hidden from him, and ${nameOf(rogue)} isn't.`,
    };
  }
  return {
    plain: "No lock to pick",
    detail: `${name} picks a lock at your location or a connected one. None of ${places(state, aroundRogue(state, rogue))} has a lock.`,
  };
}

/** Why a rogue has nothing to attack, at its location or, for ranged attacks, next to it. */
export function noEnemyToAttack(
  state: GameState,
  rogue: RogueState,
  name: string,
  ranged = false,
): Explanation {
  if (!rogue.location) {
    return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  }
  if (ranged) {
    return {
      plain: "No enemy in range",
      detail: `${name} attacks an enemy at your location or a connected one. There is none at ${places(state, aroundRogue(state, rogue))}.`,
    };
  }
  const nearby = enemiesIn(state, neighbours(state, rogue.location));
  return {
    plain: "No enemy here",
    detail: `${name} attacks an enemy at your location, ${place(state, rogue.location)}, and there is none.${nearby === "none" ? "" : ` Nearby, out of reach: ${nearby}.`}`,
  };
}

/** Why a rogue has no enemy close enough to hide from or to test Will against. */
export function noEnemyNearby(
  state: GameState,
  rogue: RogueState,
  name: string,
  rule: string,
): Explanation {
  if (!rogue.location) {
    return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  }
  return {
    plain: "No enemy nearby",
    detail: `${name} ${rule} There is no enemy at ${places(state, aroundRogue(state, rogue))}.`,
  };
}
