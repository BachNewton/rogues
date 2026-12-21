/**
 * What the web client and a game's room say to each other. Every game is
 * played in a room, a game one player plays alone included.
 *
 * The room doesn't run the engine. It keeps a game's setup and its command log
 * in order, and relays each new command to everyone in the room. Every client
 * runs the engine on that log itself, so its own commands show the moment
 * they're made and other players' commands show as they arrive.
 *
 * Each command carries `n`, its place in the log, and `epoch`, which counts the
 * times the log has been rewritten (an undo or a new game). The room accepts a
 * command only when both still match: the first command to arrive wins, and a
 * client whose command lost corrects itself from the commands it receives.
 *
 * The room also says who plays each rogue. A seat has one holder at most, a
 * player may hold several, and the same rule settles a race for one: the first
 * claim to arrive wins.
 */
import type { Command, GameSetup, RogueId } from "@rogues/engine";

/** Four characters from `CODE_ALPHABET`, such as "K7QM". */
export type RoomCode = string;

/** Letters and digits that can't be mistaken for each other (no I, O, 0 or 1). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function isRoomCode(value: string): boolean {
  return /^[A-HJ-NP-Z2-9]{4}$/.test(value);
}

/** What a client reports about the game after its own change, for the list of games. */
export interface GameStatus {
  round: number;
  over: boolean;
}

/** A WebSocket close code: the room code names no room. Nothing will ever answer there. */
export const CLOSE_NO_ROOM = 4404;
/** A WebSocket close code: the same tab connected again, and that connection took this one's place. */
export const CLOSE_REPLACED = 4409;

/** One connection to a room: a browser tab, holding seats or spectating. */
export interface Player {
  /** The connection, not a person: a new one every time a tab connects. */
  id: string;
  /** The name the player gave themselves; "" until they give one. */
  name: string;
  /**
   * The rogues this player plays; none while spectating. A seat has one holder
   * at most: the room hands it over, so no two players ever list the same one.
   */
  seats: RogueId[];
  /** Whether the player has chosen seats or to spectate; until then they are choosing. */
  chosen: boolean;
  /** The build commit the player's client runs. */
  build: string;
}

/** A seat a player takes, and who they saw holding it (a connection's id; null: nobody). */
export interface SeatClaim {
  seat: RogueId;
  from: string | null;
}

/** A room as the list of games shows it. */
export interface RoomSummary {
  code: RoomCode;
  /** The rogues in the game, in seat order. */
  rogues: RogueId[];
  round: number;
  over: boolean;
  /** Who the room has a connection for. */
  players: Player[];
  /** When the last command was played, or the room was made (ms since the epoch). */
  lastPlayed: number;
  /** Whether a command has been played: a game nobody is in is listed only if one has. */
  played: boolean;
}

/** POST /api/rooms: makes a room for a game. */
export interface HostRequest {
  setup: GameSetup;
  commands: Command[];
  status: GameStatus;
}

export interface HostResponse {
  code: RoomCode;
}

/** Messages a client sends over the room's WebSocket. */
export type ClientMessage =
  /**
   * The first message on every connection. `have` is how many commands of
   * `epoch` the client already has (null for none), so the room sends only the
   * rest. `tab` names the browser tab for as long as it lives: a connection
   * from a tab replaces any older one from it. `seats` are the seats the tab
   * held before (after a reload, or a dropped connection): the room gives back
   * those nobody holds.
   */
  | {
      type: "hello";
      have: number | null;
      epoch: number | null;
      name: string;
      tab: string;
      seats: RogueId[];
      chosen: boolean;
      build: string;
    }
  /**
   * The player changes the seats they hold, under this name; taking and
   * releasing nothing is choosing to spectate. Each seat taken names who the
   * player saw holding it, and the room hands it over only if that is still so:
   * the first to take a seat wins, and a late claim is dropped.
   */
  | { type: "seats"; name: string; take: SeatClaim[]; release: RogueId[] }
  /** The player changed their name. */
  | { type: "name"; name: string }
  /** A command made against a log of `n` commands: it becomes command `n`. */
  | { type: "command"; epoch: number; n: number; command: Command; status: GameStatus }
  /** Undo the last command of a log of `n` commands. */
  | { type: "undo"; epoch: number; n: number; status: GameStatus }
  /** Replace the room's game with a new one, made against a log of `n` commands. */
  | { type: "newGame"; epoch: number; n: number; setup: GameSetup; status: GameStatus };

/** Messages the room sends. */
export type ServerMessage =
  /** The whole game: after a hello that can't be answered with a tail, an undo or a new game. */
  | { type: "game"; epoch: number; setup: GameSetup; commands: Command[] }
  /** The answer to a hello: the commands from `from` on, all the client is missing. */
  | { type: "synced"; epoch: number; from: number; commands: Command[] }
  /** A command just accepted, at place `n` in the log; sent to everyone, its sender included. */
  | { type: "command"; epoch: number; n: number; command: Command }
  /** Who is in the room and what each holds; `you` is the id of the connection it is sent to. */
  | { type: "presence"; players: Player[]; you: string };
