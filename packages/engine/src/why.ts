/**
 * Why what is happening now matters: one plain line about the pending prompt,
 * for a UI to show under what it asks. Worded here, as card states are, so the
 * client never works out a rule or a number. Null where there is nothing worth
 * saying: a UI leaves the line out.
 */

import { keptText } from "./content/explain.ts";
import { getScenario } from "./content/registry.ts";
import { turnOptions } from "./engine/actions.ts";
import { enemyHealth, visibleRogues } from "./engine/enemies.ts";
import { keptBy } from "./engine/leaving.ts";
import { evaluate } from "./engine/skillTest.ts";
import {
  canHide,
  cardName,
  defOf,
  enemiesAt,
  enemyDef,
  getLocation,
  getRogue,
  isAdjacent,
  nextRogue,
  rogueDef,
  roguesAt,
  visibleSide,
} from "./engine/state.ts";
import type {
  CellId,
  GameEvent,
  GameState,
  RogueId,
  RogueState,
  SkillTest,
  Trigger,
  Uid,
} from "./types.ts";

export function nameOf(rogue: RogueState): string {
  return rogueDef(rogue).name;
}

export function placeName(state: GameState, cell: CellId): string {
  return visibleSide(getLocation(state, cell)).name;
}

/** "Spider", "Spider and Lydia", "Spider, Lydia and Zara". */
export function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** What a rogue has left of their turn, in words for whoever is looking at it. */
export interface TurnLeft {
  /** "2 actions left", "No actions left", or "Nothing left to do". */
  title: string;
  /**
   * While the turn can still be held, that choice and who holding it passes the
   * turn to; with no actions left, what that leaves the rogue; otherwise null.
   */
  detail: string | null;
  /** Ending the turn is all that is left: no action, and nothing free. */
  onlyEndTurn: boolean;
}

/**
 * What the acting rogue has left of their turn. It reads the rules, not the
 * pending prompt's options, which a UI may have narrowed to its player's own.
 */
export function turnLeft(state: GameState, id: RogueId): TurnLeft {
  const rogue = getRogue(state, id);
  const left = rogue.actionsLeft;
  if (turnOptions(state, rogue).every((o) => o.kind === "endTurn")) {
    return {
      title: "Nothing left to do",
      detail: `All that's left is for ${nameOf(rogue)} to end the turn.`,
      onlyEndTurn: true,
    };
  }
  if (left === 0) {
    return {
      title: "No actions left",
      detail: `${nameOf(rogue)} can still do what costs no action.`,
      onlyEndTurn: false,
    };
  }
  const next = rogue.turn === "offered" ? nextRogue(state) : null;
  return {
    title: `${left} action${left === 1 ? "" : "s"} left`,
    detail:
      next === null
        ? null
        : `${nameOf(rogue)} can act now, or hold and pass the turn to ${nameOf(getRogue(state, next))}.`,
    onlyEndTurn: false,
  };
}

/** What is true of a rogue for now, beside what they carry: what a UI marks on them, and says in words. */
export interface RogueNote {
  /** Their next move this turn costs no action, or something keeps them in their room. */
  kind: "freeMove" | "kept";
  text: string;
}

export function rogueNotes(state: GameState, id: RogueId): RogueNote[] {
  const rogue = getRogue(state, id);
  const keeper = keptBy(state, { rogue });
  return [
    ...(rogue.freeMove
      ? [{ kind: "freeMove" as const, text: "Their next move this turn costs no action." }]
      : []),
    ...(keeper ? [{ kind: "kept" as const, text: keptText(state, rogue, keeper) }] : []),
  ];
}

/**
 * Why the acting rogue can't move to a room connected to theirs, when
 * something keeps them where they are. Null for any other room, when they may
 * leave, and when it is only locks: a room shows its own.
 */
export function cantMoveTo(state: GameState, cell: CellId): string | null {
  const rogue = state.rogues.find((r) => r.id === state.activeRogue);
  if (!rogue?.location || !isAdjacent(state, rogue.location, cell)) return null;
  const keeper = keptBy(state, { rogue });
  return keeper && keptText(state, rogue, keeper);
}

/** A card that keeps pieces in a room for now, and what it says of them. */
export interface RoomNote {
  card: Uid;
  name: string;
  text: string;
}

/** Who can't leave a room for now, a note for each card that keeps them there. */
export function roomNotes(state: GameState, cell: CellId): RoomNote[] {
  return state.holds
    .filter((h) => h.cell === cell)
    .map((h) => {
      const kept = h.rogues.map((id) => nameOf(getRogue(state, id)));
      const who = listed([...kept, ...(h.enemies ? ["enemies"] : [])]);
      return {
        card: h.card,
        name: cardName(state, h.card),
        text: `${who} can't leave this room until the round ends.`,
      };
    });
}

/** How a rogue can be out of an enemy's reach by the threat phase: hidden, if they can be there, or gone, if they can leave. Empty when neither. */
function unless(state: GameState, rogue: RogueState, who: string): string {
  const ways = [
    ...(canHide(state, rogue) ? ["hidden"] : []),
    ...(keptBy(state, { rogue })?.by === "card" ? [] : ["gone"]),
  ];
  return ways.length > 0 ? ` unless ${who} ${ways.join(" or ")} by then` : "";
}

/** A rogue's turn: what stands over them while they decide. Nothing does once ending it is all they can do. */
function turnNote(state: GameState, rogue: RogueState): string | null {
  if (turnLeft(state, rogue.id).onlyEndTurn) return null;
  const name = nameOf(rogue);
  if (rogue.location && !rogue.hidden) {
    const here = enemiesAt(state, rogue.location);
    const keeper = keptBy(state, { rogue });
    if (keeper?.by === "enemy") return keptText(state, rogue, keeper);
    const [only] = here;
    if (only && here.length === 1) {
      return `${enemyDef(only).name} is here, and attacks in the threat phase${unless(state, rogue, `${name} is`)}.`;
    }
    if (here.length > 1) {
      return `${here.length} enemies are here, and attack in the threat phase${unless(state, rogue, `${name} is`)}.`;
    }
  }
  return null;
}

/** A test before its roll: what a success does. */
function stakes(state: GameState, test: SkillTest): string | null {
  const rogue = getRogue(state, test.rogue);
  switch (test.kind) {
    case "pickLock": {
      if (!test.cell) return null;
      const removed = 1 + test.extraLocks;
      const locks = getLocation(state, test.cell).locks;
      const what = removed === 1 ? "a lock" : `${removed} locks`;
      return `A success removes ${what} from ${placeName(state, test.cell)}, which has ${locks}.`;
    }
    case "attack": {
      const enemy = state.enemies.find((e) => e.uid === test.enemy);
      if (!enemy) return null;
      const def = enemyDef(enemy);
      const damage = 1 + test.bonusDamage;
      const left = enemyHealth(state, enemy) - enemy.damage;
      const back = def.retaliate && !rogue.hidden ? " A failure lets it attack back." : "";
      return `A success deals ${damage} damage to ${def.name}, which has ${left} health left.${back}`;
    }
    case "sneak":
      return `A success hides ${nameOf(rogue)}: enemies don't attack a rogue they can't see.`;
    default:
      return null;
  }
}

/** A roll as it stands, while responses can still change it. */
function rollNote(state: GameState, test: SkillTest): string | null {
  if (!test.dice) return null;
  const [a, b] = test.dice;
  if (a === 1 && b === 1) return "Double 1: a failure, whatever it adds up to.";
  if (a === 6 && b === 6) return "Double 6: a success, whatever it adds up to.";
  const { margin } = evaluate(state, getRogue(state, test.rogue), test);
  if (margin === 0) return `The roll makes ${test.target} exactly.`;
  return margin > 0
    ? `The roll beats ${test.target} by ${margin}.`
    : `The roll is ${-margin} short of ${test.target}.`;
}

function windowNote(state: GameState, trigger: Trigger): string | null {
  switch (trigger.kind) {
    case "afterRoll":
      return rollNote(state, trigger.test);
    case "wouldTakeDamage": {
      const rogue = getRogue(state, trigger.rogue);
      const left = rogue.health - trigger.amount;
      return left <= 0
        ? `It would kill ${nameOf(rogue)}.`
        : `It would leave ${nameOf(rogue)} with ${left} of ${rogue.maxHealth} health.`;
    }
    case "encounterDrawn": {
      const rogue = getRogue(state, trigger.rogue);
      if (defOf(state, trigger.card).category !== "enemy" || !rogue.location) return null;
      const with_ = roguesAt(state, rogue.location).map(nameOf);
      return `It appears in ${placeName(state, rogue.location)}, with ${listed(with_)}.`;
    }
    default:
      return null;
  }
}

/** Why the pending prompt matters, in one line; null when there is nothing to add. */
export function promptNote(state: GameState): string | null {
  const prompt = state.pending;
  if (!prompt) return null;
  const trigger = prompt.trigger;
  switch (prompt.kind) {
    case "action": {
      const rogue = state.rogues.find((r) => r.id === prompt.players[0]);
      return rogue ? turnNote(state, rogue) : null;
    }
    case "test":
      return trigger?.kind === "beforeTest" ? stakes(state, trigger.test) : null;
    case "window":
      return trigger ? windowNote(state, trigger) : null;
    case "mulligan":
      return "Replacements are drawn before the cards given up are shuffled into the deck.";
    default:
      return null;
  }
}

/**
 * Why a stretch of what the rules did matters, in one line: `events` is what
 * was logged in it, and `state` the game as it stood after the last of them.
 * Null when there is nothing to add.
 */
export function stepNote(state: GameState, events: readonly GameEvent[]): string | null {
  const last = <T extends GameEvent["type"]>(type: T) =>
    events.findLast((e): e is Extract<GameEvent, { type: T }> => e.type === type);

  const replaced = last("handReplaced");
  if (replaced) {
    const deck = state.rogues.find((r) => r.id === replaced.rogue)?.deck.length ?? 0;
    const gone = replaced.count === 1 ? "The card given up is" : "The cards given up are";
    return `${gone} somewhere in the deck's ${deck} cards.`;
  }

  const damage = last("damage");
  if (damage) {
    const rogue = getRogue(state, damage.rogue);
    if (rogue.status === "active") {
      return `${nameOf(rogue)} has ${rogue.health} of ${rogue.maxHealth} health left.`;
    }
  }
  const locked = events.findLast((e) => e.type === "locks" && e.change > 0);
  if (locked?.type === "locks") {
    const locks = getLocation(state, locked.cell).locks;
    return `${placeName(state, locked.cell)} now has ${locks} lock${locks === 1 ? "" : "s"} to pick.`;
  }
  // Enemies that appeared, and those a room's On Reveal moved into it.
  const revealed = last("revealed") !== undefined;
  const arrived = new Set(
    events.flatMap((e) => {
      if (e.type === "cardMoved" && e.to.kind === "enemies") return [e.card];
      return revealed && e.type === "enemyMoved" ? [e.enemy] : [];
    }),
  );
  const newest = [...arrived].at(-1);
  if (newest !== undefined) {
    // The rogues it can see where it stands are who it attacks, come the threat phase.
    const enemy = state.enemies.find((e) => e.uid === newest);
    const there = enemy ? visibleRogues(state).filter((r) => r.location === enemy.location) : [];
    const [first] = there;
    if (!first) return enemyNote(state, newest);
    const attack = arrived.size === 1 ? "It attacks" : "They attack";
    const who = there.length === 1 ? "they are" : "each is";
    return `${attack} ${listed(there.map(nameOf))} in the threat phase${unless(state, first, who)}.`;
  }
  const moved = last("enemyMoved");
  if (moved) return enemyNote(state, moved.enemy);
  if (last("alarm") && !last("alarmThreshold")) {
    const next = getScenario(state.scenario).alarmThresholds.find(
      (t) => t.level > state.alarm && t.text !== null,
    );
    return next ? `At Alarm ${next.level}: ${next.text}` : null;
  }
  return null;
}

/**
 * What an enemy does in the threat phase, in one line: for a UI to show when
 * the enemy is what's happening now (it was just drawn, it is moving). Null
 * for a card that isn't an enemy.
 */
export function enemyNote(state: GameState, uid: Uid): string | null {
  const def = state.cards[uid] ? defOf(state, uid) : null;
  if (def?.category !== "enemy") return null;
  return `In the threat phase it attacks every rogue in its room who isn't hidden, for ${def.damage} damage each.`;
}
