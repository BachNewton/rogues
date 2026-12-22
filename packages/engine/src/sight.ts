/**
 * Each enemy on the map: its health, which rogues it can see, and what it does about it:
 * whether it moves in the threat phase and what its keywords mean. Facts for a
 * UI to show on a token or a card, with a move and a keyword also in words.
 * They only read the state and never draw on the RNG: where the rules pick at
 * random, they say that it isn't known.
 */
import { enemyHealth, planMove, visibleRogues } from "./engine/enemies.ts";
import type { Keeper } from "./engine/leaving.ts";
import { cardName, enemyDef, getEnemy, neighbours, stepsToward } from "./engine/state.ts";
import type { CellId, GameState, RogueId, RogueState, Uid } from "./types.ts";
import { listed, nameOf, placeName } from "./why.ts";

/** The rogues an enemy can see: in its own room and in the rooms connected to it. */
export interface EnemySight {
  /** In its room: whom it attacks in the threat phase. */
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
}

export function enemyVitals(state: GameState, enemy: Uid): EnemyVitals {
  const e = getEnemy(state, enemy);
  const maxHealth = enemyHealth(state, e);
  return { health: maxHealth - e.damage, maxHealth };
}

/**
 * What an enemy does when enemies next move, as things stand now.
 *
 * It stays because a rogue it sees is in its room (`attacks`), because its card
 * keeps it still (`cantMove`), because something else keeps it in its room
 * (`kept`), or because there is no rogue for it to go to (`noRogue`). It moves into a connected room where it sees a rogue (`enters`),
 * or, a Hunter, a room closer to the nearest rogue it sees (`hunts`).
 */
export interface EnemyMove {
  moves: boolean;
  why: "attacks" | "cantMove" | "kept" | "noRogue" | "enters" | "hunts";
  /** The room it moves to, when that is certain: null when it stays, and when it will be picked at random. */
  to: CellId | null;
  /** Every room it might move to: one when it's certain, none when it stays. */
  rooms: CellId[];
  /** The rogues it attacks, enters on or hunts: when it hunts, every one that is equally near. */
  rogues: RogueId[];
  /** All of that in one line. */
  text: string;
}

/** "Spider", "Spider or Lydia", "Spider, Lydia or Zara". */
function either(names: string[]): string {
  return listed(names).replace(/ and ([^,]*)$/, " or $1");
}

/** What keeps a piece where it is, by name. */
export function keeperName(state: GameState, keeper: Keeper): string {
  return keeper.by === "card" ? cardName(state, keeper.card) : enemyDef(keeper.enemy).name;
}

export function enemyMove(state: GameState, enemy: Uid): EnemyMove {
  const e = getEnemy(state, enemy);
  const plan = planMove(state, e);
  const seen = visibleRogues(state);
  const at = (cells: CellId[]): RogueState[] =>
    seen.filter((r) => r.location !== null && cells.includes(r.location));

  if (plan.kind === "stays") {
    const rogues = plan.why === "attacks" ? at([e.location]) : [];
    const text = {
      attacks: `Stays and attacks ${listed(rogues.map(nameOf))}.`,
      cantMove: `Stays. ${enemyDef(e).whyStill?.(state) ?? ""}`.trim(),
      kept: `Stays: ${plan.why === "kept" ? keeperName(state, plan.keeper) : ""} keeps it here until the round ends.`,
      noRogue: enemyDef(e).hunter?.(state)
        ? "Stays: there is no rogue it can hunt."
        : "Stays: it sees no rogue in a connected room.",
    }[plan.why];
    return {
      moves: false,
      why: plan.why,
      to: null,
      rooms: [],
      rogues: rogues.map((r) => r.id),
      text,
    };
  }

  const hunts = plan.kind === "hunts";
  const rooms = hunts
    ? [...new Set(plan.targets.flatMap((cell) => stepsToward(state, e.location, cell)))]
    : plan.cells;
  const rogues = at(hunts ? plan.targets : plan.cells);
  const names = rogues.map(nameOf);
  const [first] = rooms;
  const to = first !== undefined && rooms.length === 1 ? first : null;
  const where =
    to === null ? `one of ${rooms.length} rooms, picked at random` : placeName(state, to);
  return {
    moves: true,
    why: plan.kind,
    to,
    rooms,
    rogues: rogues.map((r) => r.id),
    text: hunts
      ? `Moves to ${where}, toward ${either(names)}.`
      : `Moves to ${where}, where it sees ${to === null ? either(names) : listed(names)}.`,
  };
}

/** A keyword on an enemy's card, and what it does. */
export interface Keyword {
  name: string;
  text: string;
}

/** The keywords an enemy has now: a Shadow Servitor is a Hunter only from Alarm 10. */
export function enemyKeywords(state: GameState, enemy: Uid): Keyword[] {
  const def = enemyDef(getEnemy(state, enemy));
  return [
    ...(def.hunter?.(state)
      ? [
          {
            name: "Hunter",
            text: "Each threat phase it moves one room toward the nearest rogue who isn't hidden, however far.",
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
  ];
}
