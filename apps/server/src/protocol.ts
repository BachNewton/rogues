/**
 * What the web client and the online room say to each other.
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

/** One connection to a room: a browser tab, sitting in a seat or spectating. */
export interface Player {
  /** The connection, not a person: a new one every time a tab connects. */
  id: string;
  /** The name the player gave themselves; "" until they give one. */
  name: string;
  /** The rogue this player is playing; null while spectating. Seats are never exclusive. */
  seat: RogueId | null;
  /** Whether the player has chosen a seat or to spectate; until then `seat` means nothing. */
  chosen: boolean;
  /** The build commit the player's client runs. */
  build: string;
}

/** A room as the list of online games shows it. */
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
}

/** POST /api/rooms: makes a room from a game, which may already be under way. */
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
   * rest.
   */
  | {
      type: "hello";
      have: number | null;
      epoch: number | null;
      name: string;
      seat: RogueId | null;
      chosen: boolean;
      build: string;
    }
  /** The player took a seat (null to spectate), under this name. */
  | { type: "player"; name: string; seat: RogueId | null }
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
  | { type: "presence"; players: Player[] };
