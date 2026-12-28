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

/** 64 bits of a text, in hex: enough that two different logs never share one by chance. */
function digest(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x9e3779b1);
    b = Math.imul(b ^ c, 0x5f356495);
  }
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b) ^ Math.imul(b ^ (b >>> 13), 0xc2b2ae35);
  b = Math.imul(b ^ (b >>> 16), 0x85ebca6b) ^ Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return [a, b].map((half) => (half >>> 0).toString(16).padStart(8, "0")).join("");
}

/**
 * The id of a command made after the one with the id `after`. It stands for the
 * command and everything before it, setup included, so two logs whose last
 * commands have the same id are the same log.
 */
export function commandId(after: string, command: Command): string {
  return digest(after + JSON.stringify(command));
}

/** The ids along a log: its setup's, which its first command comes after, then each command's. */
export function logIds({ setup, commands }: Pick<Game, "setup" | "commands">): string[] {
  const ids = [digest(JSON.stringify(setup))];
  for (const command of commands) ids.push(commandId(ids.at(-1) as string, command));
  return ids;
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
