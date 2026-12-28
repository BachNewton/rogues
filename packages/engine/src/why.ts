/**
 * The game's facts in plain words, for a UI to show: what a rogue has left of
 * their turn, what is true of a rogue or a room for now, what a success would
 * settle. Worded here, as card states are, so the client never works out a rule
 * or a number.
 */

import { keptText } from "./content/explain.ts";
import { getScenario } from "./content/registry.ts";
import { actionsLeftText, turnOptions } from "./engine/actions.ts";
import { enemyHealth, visibleRogues } from "./engine/enemies.ts";
import { keptBy, wardOf } from "./engine/leaving.ts";
import {
  canHide,
  cardName,
  defOf,
  getLocation,
  getRogue,
  isAdjacent,
  nextRogue,
  playerDefOf,
  rogueDef,
  visibleSide,
} from "./engine/state.ts";
import type { CellId, GameEvent, GameState, RogueId, RogueState, SkillTest, Uid } from "./types.ts";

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
  /** "2 actions left", "4 actions left, and 1 for an event", "No actions left", or "Nothing left to do". */
  title: string;
  /**
   * While the turn can still be held, that choice and who holding it passes the
   * turn to; with no actions left, or only one for an event, what that leaves
   * the rogue; otherwise null.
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
  if (turnOptions(state, rogue).every((o) => o.kind === "endTurn")) {
    return {
      title: "Nothing left to do",
      detail: `All that's left is for ${nameOf(rogue)} to end the turn.`,
      onlyEndTurn: true,
    };
  }
  if (rogue.actionsLeft === 0) {
    const forEvent = rogue.eventActionsLeft > 0;
    return {
      title: forEvent ? actionsLeftText(rogue) : "No actions left",
      detail: forEvent
        ? "It can only be used to play an Event."
        : `${nameOf(rogue)} can still do what costs no action.`,
      onlyEndTurn: false,
    };
  }
  const next = rogue.turn === "offered" ? nextRogue(state) : null;
  return {
    title: actionsLeftText(rogue),
    detail:
      next === null
        ? null
        : `${nameOf(rogue)} can act now, or hold and pass the turn to ${nameOf(getRogue(state, next))}.`,
    onlyEndTurn: false,
  };
}

/** What is true of a rogue for now, beside what they carry: what a UI marks on them, and says in words. */
export interface RogueNote {
  /** Their next move this turn costs no action, something keeps them in their room, or a card they played has more to do as their turn ends. */
  kind: "freeMove" | "kept" | "owed";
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
    ...owedTexts(state, rogue).map((text) => ({ kind: "owed" as const, text })),
  ];
}

/** What the cards a rogue played still have to do as their turn ends, a sentence or two for each. */
function owedTexts(state: GameState, rogue: RogueState): string[] {
  return rogue.owed.map((uid) => {
    const { name, action } = playerDefOf(state, uid);
    return `${name}: ${action?.endOfTurn?.text({ state, rogue, uid }) ?? ""}`;
  });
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

/** What closes a room to pieces for now, one way or both, and what it says of them. */
export interface RoomNote {
  /** The card in force on it (Lure), or the hidden rogue in it (Grav). */
  by: { card: Uid } | { rogue: RogueId };
  name: string;
  text: string;
}

/** Who can't leave a room for now, or enter it, a note for each thing that keeps them so. */
export function roomNotes(state: GameState, cell: CellId): RoomNote[] {
  const ward = wardOf(state, cell);
  const held = state.holds
    .filter((h) => h.cell === cell)
    .map((h) => {
      const kept = h.rogues.map((id) => nameOf(getRogue(state, id)));
      const who = listed([...kept, ...(h.enemies ? ["enemies"] : [])]);
      return {
        by: { card: h.card },
        name: cardName(state, h.card),
        text: `${who} can't leave this room until the round ends.`,
      };
    });
  if (!ward) return held;
  const name = nameOf(ward);
  const text = `Enemies that aren't unique can't enter or leave this room while ${name} is hidden.`;
  return [...held, { by: { rogue: ward.id }, name, text }];
}

/** How a rogue can be out of an enemy's reach by the threat phase: hidden, if they can be there, or gone, if they can leave. Empty when neither. */
function unless(state: GameState, rogue: RogueState, who: string): string {
  const ways = [
    ...(canHide(state, rogue) ? ["hidden"] : []),
    ...(keptBy(state, { rogue })?.by === "card" ? [] : ["gone"]),
  ];
  return ways.length > 0 ? ` unless ${who} ${ways.join(" or ")} by then` : "";
}

/**
 * What a test's success would settle for good, in a word or two: "Opens" for a
 * room's last lock, "Kills it" for an enemy's last health. Null when it leaves
 * more to do, which the map shows.
 */
export function wouldSettle(state: GameState, test: SkillTest): string | null {
  if (test.kind === "pickLock" && test.cell) {
    const { locks } = getLocation(state, test.cell);
    return locks > 0 && locks <= 1 + test.extraLocks ? "Opens" : null;
  }
  const enemy = test.kind === "attack" && state.enemies.find((e) => e.uid === test.enemy);
  if (!enemy) return null;
  return enemyHealth(state, enemy) - enemy.damage <= 1 + test.bonusDamage ? "Kills it" : null;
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
  // Enemies that appeared.
  const arrived = new Set(
    events.flatMap((e) => (e.type === "cardMoved" && e.to.kind === "enemies" ? [e.card] : [])),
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
    // When it sets something off, never what: that's for the players to find out. A
    // rise that has just reached one says nothing, since what it did comes next.
    const next = getScenario(state.scenario).alarmThresholds.find(
      (t) => !state.alarmThresholdsReached.includes(t.level),
    );
    return next && next.level > state.alarm ? `Next escalation at ${next.level}` : null;
  }
  return null;
}

/** What an enemy does in the threat phase, in one line. Null for a card that isn't an enemy. */
function enemyNote(state: GameState, uid: Uid): string | null {
  const def = state.cards[uid] ? defOf(state, uid) : null;
  if (def?.category !== "enemy") return null;
  return `In the threat phase it attacks every rogue in its room who isn't hidden, for ${def.damage} damage each.`;
}
