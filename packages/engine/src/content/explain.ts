/**
 * Facts about the game, worded for the detail line of a card's whyNot: where
 * things are, who is hurt, what a test is. Cards build their explanations from
 * these so the same fact always reads the same way.
 */
import type { Blocker, Explanation } from "../defs.ts";
import { nearbyLockedCells } from "../engine/effects.ts";
import { type Keeper, pinnerOf, type RogueKeeper } from "../engine/leaving.ts";
import { nearbyEnemies } from "../engine/rules.ts";
import {
  canHide,
  cardName,
  defOf,
  enemiesAt,
  enemyDef,
  getLocation,
  getRogue,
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

/** Why a rogue can't pick a lock: off the map, no lock in reach, or pinned. */
export function noLockToPick(state: GameState, rogue: RogueState, name: string): Explanation {
  if (!rogue.location) {
    return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  }
  const pinner = pinnerOf(state, rogue);
  if (pinner && nearbyLockedCells(state, rogue).length > 0) {
    const who = enemyDef(pinner).name;
    return {
      plain: `${who.split(",")[0]} stops lock picks`,
      detail: `${who} at ${place(state, rogue.location)} stops rogues there picking locks unless they are hidden, and ${nameOf(rogue)} isn't.`,
      stoppedBy: [{ kind: "enemy", enemy: pinner.uid, name: who }],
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
  does = "attacks",
): Explanation {
  if (!rogue.location) {
    return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  }
  if (ranged) {
    return {
      plain: "No enemy in range",
      detail: `${name} ${does} an enemy at your location or a connected one. There is none at ${places(state, aroundRogue(state, rogue))}.`,
    };
  }
  const nearby = enemiesIn(state, neighbours(state, rogue.location));
  return {
    plain: "No enemy here",
    detail: `${name} ${does} an enemy at your location, ${place(state, rogue.location)}, and there is none.${nearby === "none" ? "" : ` Nearby, out of reach: ${nearby}.`}`,
  };
}

/** Why a card played or used only when Unseen can't be: an enemy is close enough to see its rogue. */
export function notUnseen(
  state: GameState,
  rogue: RogueState,
  name: string,
  played: "played" | "used",
): Explanation {
  return {
    plain: "Only when Unseen",
    detail: `${name} is ${played} only when Unseen: hidden, or with no enemy at your location or a connected one. ${nameOf(rogue)} isn't hidden, and enemies are near: ${enemiesIn(state, aroundRogue(state, rogue))}.`,
  };
}

/** What keeps a piece where it is, or out of a room, by name: "Lure", "Grav". */
export function keeperName(state: GameState, keeper: Keeper): string {
  switch (keeper.by) {
    case "enemy":
      return enemyDef(keeper.enemy).name;
    case "card":
      return cardName(state, keeper.card);
    case "rogue":
      return nameOf(keeper.rogue);
  }
}

/** What keeps a rogue in their room, and for how long: "Lure keeps Lydia in Cell Block A until the round ends." */
export function keptText(state: GameState, rogue: RogueState, keeper: Keeper): string {
  const name = nameOf(rogue);
  if (keeper.by === "enemy") {
    return `${keeperName(state, keeper)} keeps ${name} from moving or picking locks while ${name} isn't hidden.`;
  }
  const room = rogue.location ? visibleSide(getLocation(state, rogue.location)).name : "their room";
  return `${keeperName(state, keeper)} keeps ${name} in ${room} until the round ends.`;
}

/** Why a rogue can't leave their room, when these are all that keep them there. `rule` says what would move them. */
export function keptHere(
  state: GameState,
  rogue: RogueState,
  keepers: [RogueKeeper, ...RogueKeeper[]],
  rule: string,
): Explanation {
  const blocker = (keeper: RogueKeeper): Blocker => {
    const name = keeperName(state, keeper);
    return keeper.by === "enemy"
      ? { kind: "enemy", enemy: keeper.enemy.uid, name }
      : { kind: "card", card: keeper.card, name };
  };
  const [first, ...rest] = keepers;
  const names = [...new Set(keepers.map((k) => keeperName(state, k).split(",")[0]))];
  return {
    plain: `${names.join(" and ")} ${names.length === 1 ? "keeps" : "keep"} you here`,
    detail: `${rule} ${keepers.map((k) => keptText(state, rogue, k)).join(" ")}`,
    stoppedBy: [blocker(first), ...rest.map(blocker)],
  };
}

/** Why nothing can hide a rogue where they are: the room forbids it. */
export function cantBeHidden(state: GameState, rogue: RogueState): Explanation {
  const cell = rogue.location;
  if (!cell) return { plain: "Not on the map", detail: `${nameOf(rogue)} isn't on the map.` };
  return {
    plain: "Can't be hidden here",
    detail: `Nobody can be hidden at ${place(state, cell)}, where ${nameOf(rogue)} is.`,
    stoppedBy: [{ kind: "room", cell, name: visibleSide(getLocation(state, cell)).name }],
  };
}

/** Why a card can't Sneak: there is no enemy near to Sneak past, or nobody can be hidden here. */
export function cantSneak(
  state: GameState,
  rogue: RogueState,
  name: string,
  lets: string,
): Explanation {
  if (nearbyEnemies(state, rogue).length > 0 && !canHide(state, rogue)) {
    return cantBeHidden(state, rogue);
  }
  return noEnemyNearby(
    state,
    rogue,
    name,
    `${lets} you Sneak past the enemies at your location and connected ones.`,
  );
}

/** Why a rogue has no enemy close enough for a card to work on. */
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
