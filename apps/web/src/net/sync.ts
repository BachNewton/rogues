/**
 * Keeping this client's game in step with its room's log (see
 * `@rogues/server/protocol`). The client's game is the room's log plus any
 * commands of its own the room hasn't relayed back yet; these functions decide
 * what each message from the room does to it. Both are compared by the ids of
 * their commands, each of which stands for everything before it too.
 */
import { type Command, commandId, type GameSetup, logIds } from "@rogues/engine";
import type { Place } from "@rogues/server/protocol";

/** A game as its setup and commands. */
type Log = Parameters<typeof logIds>[0];

/** The game as the room holds it: everything this client has been told. */
export interface RoomLog {
  epoch: number;
  setup: GameSetup;
  commands: Command[];
  /** The id the commands end with. */
  last: string;
  /** How far everyone has been moved on in what it plays back. */
  place: Place;
}

/** What a relayed command does to the client's game. */
export type CommandOutcome =
  /** It's the client's own command coming back: the game already has it. */
  | "keep"
  /** Another player's command: apply it. */
  | "apply"
  /** It beat a change of the client's own to that place in the log: rebuild from the log. */
  | "rebuild"
  /** It doesn't follow the log the client was told of: ask the room for the whole game. */
  | "resync";

/** The id a log ends with. */
export function lastId(log: Log): string {
  return logIds(log).at(-1) as string;
}

/**
 * What a command with this `id` does to a client that has been told of `log`,
 * and whose game is `local`. A game that doesn't hold all of `log` has been cut
 * or started over, and is waiting for the room to do the same: a command
 * reaching the room first means that lost the race.
 */
export function commandOutcome(
  local: Log,
  log: Pick<RoomLog, "commands" | "last">,
  id: string,
  command: Command,
): CommandOutcome {
  if (commandId(log.last, command) !== id) return "resync";
  const ids = logIds(local);
  const n = log.commands.length;
  if (ids[n] !== log.last) return "rebuild";
  if (local.commands.length === n) return "apply";
  return ids[n + 1] === id ? "keep" : "rebuild";
}

/** Whether a client's game still shows a change of its own, ending with this `id`, that the room refused. */
export function showsRefused(local: Log, log: Pick<RoomLog, "last">, id: string): boolean {
  const ids = logIds(local);
  return ids.includes(id) && ids.at(-1) !== log.last;
}
