/**
 * Why what is happening now matters: one plain line about the pending prompt,
 * for a UI to show under what it asks. Worded here, as card states are, so the
 * client never works out a rule or a number. Null where there is nothing worth
 * saying: a UI leaves the line out.
 */
import { isPinned } from "./engine/effects.ts";
import { enemyHealth, seenBy } from "./engine/enemies.ts";
import { evaluate } from "./engine/skillTest.ts";
import {
  defOf,
  enemiesAt,
  enemyDef,
  getLocation,
  getRogue,
  isHiddenFrom,
  rogueDef,
  roguesAt,
  visibleSide,
} from "./engine/state.ts";
import type { CellId, GameState, RogueState, SkillTest, Trigger, Uid } from "./types.ts";

function nameOf(rogue: RogueState): string {
  return rogueDef(rogue).name;
}

function placeName(state: GameState, cell: CellId): string {
  return visibleSide(getLocation(state, cell)).name;
}

/** "Spider", "Spider and Lydia", "Spider, Lydia and Zara". */
function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** A rogue's turn: what stands over them while they decide. */
function turnNote(state: GameState, rogue: RogueState): string | null {
  const name = nameOf(rogue);
  if (rogue.location) {
    const here = enemiesAt(state, rogue.location);
    if (isPinned(state, rogue)) {
      const pinner = here.find((e) => enemyDef(e).pinsRogues && !isHiddenFrom(rogue, e));
      const who = pinner ? enemyDef(pinner).name : "An enemy";
      return `${who} keeps ${name} from moving or picking locks while ${name} isn't hidden.`;
    }
    const seeing = here.filter((e) => seenBy(state, e).includes(rogue));
    const [only] = seeing;
    if (only && seeing.length === 1) {
      return `${enemyDef(only).name} is here, and attacks in the threat phase unless ${name} is hidden or gone by then.`;
    }
    if (seeing.length > 1) {
      return `${seeing.length} enemies are here, and attack in the threat phase unless ${name} is hidden or gone by then.`;
    }
  }
  if (rogue.actionsLeft === 0) return "No actions left. What costs no action can still be done.";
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
      const back =
        def.retaliate && !isHiddenFrom(rogue, enemy) ? " A failure lets it attack back." : "";
      return `A success deals ${damage} damage to ${def.name}, which has ${left} health left.${back}`;
    }
    case "hide":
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
    default:
      return null;
  }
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
