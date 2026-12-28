/**
 * Keeping this client's game in step with its room's log (see
 * `@rogues/server/protocol`). The client's game is the room's log plus any
 * commands of its own the room hasn't relayed back yet; these functions decide
 * what each message from the room does to it.
 */
import type { Command, GameSetup } from "@rogues/engine";
import type { Place } from "@rogues/server/protocol";

/** The game as the room holds it: everything this client has been told. */
export interface RoomLog {
  epoch: number;
  setup: GameSetup;
  commands: Command[];
  /** How far everyone has been moved on in what it plays back. */
  place: Place;
}

/** What a relayed command does to the client's game. */
export type CommandOutcome =
  /** It's the client's own command coming back: the game already has it. */
  | "keep"
  /** Another player's command: apply it. */
  | "apply"
  /** It beat a command of the client's own to that place in the log: rebuild from the log. */
  | "rebuild"
  /** It isn't the next command the client expects: ask the room for the whole game. */
  | "resync";

export function sameCommand(a: Command | undefined, b: Command | undefined): boolean {
  return a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Whether the client's game is exactly the room's: the answer to a hello, an
 * undo or a back-out, or a new game, after which none of the client's own commands are still
 * on their way.
 */
export function matchesLog(
  local: { setup: GameSetup; commands: readonly Command[] },
  log: Pick<RoomLog, "setup" | "commands">,
): boolean {
  return (
    JSON.stringify(local.setup) === JSON.stringify(log.setup) &&
    local.commands.length === log.commands.length &&
    local.commands.every((command, i) => sameCommand(command, log.commands[i]))
  );
}

/**
 * What command `n` does to a client whose game has `local` commands, of which
 * the first `confirmed` came from the room. A client with fewer than that has
 * cut its game (an undo, backing out of an action) and is waiting for the room to
 * do the same: a command reaching the room first means the cut lost the race.
 */
export function commandOutcome(
  local: readonly Command[],
  confirmed: number,
  n: number,
  command: Command,
): CommandOutcome {
  if (n !== confirmed) return "resync";
  if (local.length < confirmed) return "rebuild";
  if (local.length > n) return sameCommand(local[n], command) ? "keep" : "rebuild";
  return "apply";
}
