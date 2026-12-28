/**
 * Replays: a game as plain data (its setup and its command list), for saves, the
 * debug command log and bug reports. Rebuilding a replay gives the same game,
 * because every random draw comes from the seeded RNG in the state.
 */
import type { GameSetup } from "./engine/setup.ts";
import { type Command, Game } from "./game.ts";
import type { Prompt } from "./types.ts";

export interface Replay {
  setup: GameSetup;
  commands: Command[];
}

/** A deep copy of a game's setup and commands, safe to serialize. */
export function toReplay(game: Game): Replay {
  return structuredClone({ setup: game.setup, commands: game.commands });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkCommand(value: unknown, index: number): Command {
  const where = `Command ${index + 1}`;
  if (!isObject(value)) throw new Error(`${where} isn't an object`);
  if (value.type === "choose") {
    if (typeof value.player !== "string" || typeof value.option !== "string") {
      throw new Error(`${where} needs a player and an option`);
    }
    const { cards } = value;
    if (cards === undefined) return { type: "choose", player: value.player, option: value.option };
    if (!Array.isArray(cards) || cards.some((card) => !Number.isInteger(card))) {
      throw new Error(`${where}'s cards aren't a list of cards`);
    }
    return { type: "choose", player: value.player, option: value.option, cards };
  }
  if (value.type === "debug") {
    if (!isObject(value.change) || typeof value.change.op !== "string") {
      throw new Error(`${where} needs a debug change with an op`);
    }
    return value as unknown as Command;
  }
  throw new Error(`${where} has an unknown type`);
}

/**
 * Checks that a parsed JSON value has a replay's shape and returns it typed.
 * It doesn't check that the commands are legal: rebuilding does that.
 */
export function parseReplay(value: unknown): Replay {
  if (!isObject(value)) throw new Error("A replay must be an object");
  const { setup, commands } = value;
  if (!isObject(setup)) throw new Error("A replay needs a setup");
  if (typeof setup.seed !== "number") throw new Error("The setup needs a numeric seed");
  if (!Array.isArray(setup.rogues) || !setup.rogues.every((r) => typeof r === "string")) {
    throw new Error("The setup needs a list of rogues");
  }
  if (!Array.isArray(commands)) throw new Error("A replay needs a command list");
  return {
    setup: setup as unknown as GameSetup,
    commands: commands.map(checkCommand),
  };
}

/** Where a replay stopped agreeing with this engine. */
export interface Divergence {
  /** 1-based number of the refused command. */
  at: number;
  /** How many commands the replay has. */
  total: number;
  command: Command;
  /** The engine's reason for refusing it. */
  error: string;
  /** What the engine was asking instead, or null if the game was over. */
  offered: Prompt | null;
  /** One line for people: "Replay diverged at command N of M: ...". */
  message: string;
}

export interface Rebuilt {
  /** The game as far as the replay agreed with this engine. */
  game: Game;
  /** How many of the replay's commands were applied. */
  applied: number;
  /** Set when a command was refused; null when every command was applied. */
  divergence: Divergence | null;
}

/**
 * Rebuilds a game from a replay, stopping at the first command this engine
 * refuses instead of throwing, so a replay recorded by different code still
 * loads as far as it agrees and says where and why it stopped. The last
 * command's updates are kept. `Game.replay` is the strict version.
 */
export function rebuildGame(replay: Replay): Rebuilt {
  const game = new Game(replay.setup);
  const total = replay.commands.length;
  for (const [index, command] of replay.commands.entries()) {
    const offered = game.state.pending ? structuredClone(game.state.pending) : null;
    game.record = index === total - 1;
    try {
      game.submit(command);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const at = index + 1;
      return {
        game,
        applied: index,
        divergence: {
          at,
          total,
          command,
          error,
          offered,
          message: `Replay diverged at command ${at} of ${total}: ${error}`,
        },
      };
    }
  }
  return { game, applied: total, divergence: null };
}
