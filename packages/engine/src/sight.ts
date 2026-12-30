/**
 * Each enemy on the map: its health, which rogues it can see, and what it does about it:
 * whether it moves and attacks in the threat phase and what its keywords mean. Facts for a
 * UI to show on a token or a card, with what it does and a keyword also in words.
 * They only read the state and never draw on the RNG.
 */
import { keeperName } from "./content/explain.ts";
import {
  attacksToCome,
  enemyHealth,
  type MovePlan,
  planMove,
  stillToAttack,
  stillToMove,
  subversion,
  visibleRogues,
} from "./engine/enemies.ts";
import {
  enemyAwareness,
  enemyDef,
  enemyDefense,
  getEnemy,
  getRogue,
  neighbours,
} from "./engine/state.ts";
import type { CellId, GameEvent, GameState, RogueId, RogueState, Uid } from "./types.ts";
import { listed, nameOf, placeName } from "./why.ts";

/** The rogues an enemy can see: in its own room and in the rooms connected to it. */
export interface EnemySight {
  /** In its room. */
  here: RogueId[];
  /** In a room connected to its own. */
  near: RogueId[];
}

export function enemySight(state: GameState, enemy: Uid): EnemySight {
  const e = getEnemy(state, enemy);
  const around = neighbours(state, e.location);
  const seen = visibleRogues(state);
  return {
    here: seen.filter((r) => r.location === e.location).map((r) => r.id),
    near: seen.filter((r) => r.location !== null && around.includes(r.location)).map((r) => r.id),
  };
}

/** An enemy's health: what it has left, of what it has unhurt. */
export interface EnemyVitals {
  health: number;
  maxHealth: number;
  /** Both as they are where it stands: some rooms raise them. */
  defense: number;
  awareness: number;
}

export function enemyVitals(state: GameState, enemy: Uid): EnemyVitals {
  const e = getEnemy(state, enemy);
  const maxHealth = enemyHealth(state, e);
  return {
    health: maxHealth - e.damage,
    maxHealth,
    defense: enemyDefense(state, e),
    awareness: enemyAwareness(state, e),
  };
}

/**
 * What an enemy still does this round, if nothing changes before it does.
 *
 * It stays because a rogue it sees is in its room (`attacks`), because its card
 * keeps it still (`cantMove`), because something else keeps it in its room
 * (`kept`) or out of the one it would go to (`keptOut`), because there is
 * no rogue for it to go to (`noRogue`), or because enemies have moved (`moved`).
 * It moves into a connected room where it sees a rogue (`enters`),
 * or, a Hunter, a room closer to the nearest rogue it sees (`hunts`).
 */
export interface EnemyForecast {
  why: "attacks" | "cantMove" | "kept" | "keptOut" | "noRogue" | "moved" | "enters" | "hunts";
  /** The room it moves to; null when it stays. */
  to: CellId | null;
  /** The rogues it attacks: everyone it sees in the room it ends in, but for those the attacks before its own would kill. */
  attacks: RogueId[];
  /** All of that in one line. */
  text: string;
}

/** What holds an enemy back, and for how long: "Lure keeps it here until the round ends", "Grav keeps it out of Cell Block A while hidden". Null when nothing does. */
function heldBack(state: GameState, plan: MovePlan): string | null {
  if (plan.kind !== "stays" || (plan.why !== "kept" && plan.why !== "keptOut")) return null;
  const where = plan.why === "kept" ? "here" : `out of ${placeName(state, plan.cell)}`;
  const until = plan.keeper.by === "rogue" ? "while hidden" : "until the round ends";
  return `${keeperName(state, plan.keeper)} keeps it ${where} ${until}`;
}

/** An enemy held where it is as the others move, and what holds it. */
export interface HeldEnemy {
  name: string;
  why: string;
}

/**
 * The enemies held where they are as the threat phase moves enemies, and why,
 * when `events` begins that step: for a UI to say beside what did move.
 */
export function heldEnemies(state: GameState, events: readonly GameEvent[]): HeldEnemy[] {
  if (!events.some((e) => e.type === "threatStep" && e.step === "move")) return [];
  return state.enemies.flatMap((enemy) => {
    const why = heldBack(state, planMove(state, enemy));
    return why && !events.some((e) => e.type === "enemyMoved" && e.enemy === enemy.uid)
      ? [{ name: enemyDef(enemy).name, why: `${why}.` }]
      : [];
  });
}

/** Why an enemy attacks none of the rogues in the room it ends in. */
function tooLate(victims: RogueState[]): string {
  return `The attacks before its own would kill ${listed(victims.map(nameOf))}.`;
}

export function enemyForecast(state: GameState, enemy: Uid): EnemyForecast {
  const e = getEnemy(state, enemy);
  const victimsIn = (cell: CellId) => stillToAttack(state, e, cell);
  const attacks = attacksToCome(state)
    .filter((a) => a.enemy === enemy)
    .map((a) => getRogue(state, a.rogue));
  const names = listed(attacks.map(nameOf));

  if (!stillToMove(state, e)) {
    return {
      why: "moved",
      to: null,
      attacks: attacks.map((r) => r.id),
      text: attacks.length > 0 ? `Attacks ${names}.` : "Does nothing more this round.",
    };
  }

  const plan = planMove(state, e);
  if (plan.kind === "stays") {
    const text = {
      attacks:
        attacks.length > 0
          ? `Stays and attacks ${names}.`
          : `Stays. ${tooLate(victimsIn(e.location))}`,
      cantMove: `Stays. ${enemyDef(e).whyStill?.(state) ?? ""}`.trim(),
      kept: `Stays: ${heldBack(state, plan)}.`,
      keptOut: `Stays: ${heldBack(state, plan)}.`,
      noRogue: enemyDef(e).hunter?.(state)
        ? "Stays: there is no rogue it can hunt."
        : "Stays: it sees no rogue in a connected room.",
    }[plan.why];
    return { why: plan.why, to: null, attacks: attacks.map((r) => r.id), text };
  }

  const there = victimsIn(plan.to);
  const then =
    attacks.length > 0
      ? ` and attacks ${names}.`
      : there.length > 0 || plan.kind === "enters"
        ? `. ${tooLate(there)}`
        : `, toward ${listed(victimsIn(plan.target).map(nameOf))}.`;
  return {
    why: plan.kind,
    to: plan.to,
    attacks: attacks.map((r) => r.id),
    text: `Moves to ${placeName(state, plan.to)}${then}`,
  };
}

/** How far along the rogues are in subverting an enemy; null for one who can't be. */
export function enemySubversion(state: GameState, enemy: Uid): { done: number; of: number } | null {
  return subversion(state, getEnemy(state, enemy));
}

/** A keyword on an enemy's card, and what it does. */
export interface Keyword {
  name: string;
  text: string;
}

/** The keywords an enemy has now: a Shadow Servitor is a Hunter only from Alarm 10, an Imperial Guard once the Front Office is revealed. */
export function enemyKeywords(state: GameState, enemy: Uid): Keyword[] {
  const def = enemyDef(getEnemy(state, enemy));
  const steps = enemySubversion(state, enemy);
  return [
    ...(def.hunter?.(state)
      ? [
          {
            name: "Hunter",
            text: "Each threat phase it moves one room toward the nearest rogue who isn't hidden, however far. Between rogues equally near, it picks one at random as the round starts.",
          },
        ]
      : []),
    ...(def.retaliate
      ? [
          {
            name: "Retaliate",
            text: "When an attack against it fails, it attacks back, unless the attacker is hidden.",
          },
        ]
      : []),
    ...(steps
      ? [
          {
            name: "Subvert",
            text: `Once subverted it leaves play, which counts as beating it without killing it.${steps.of > 1 ? ` Done so far: ${steps.done} of ${steps.of}.` : ""}`,
          },
        ]
      : []),
  ];
}
