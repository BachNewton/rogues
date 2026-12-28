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
 * times the log has been rewritten (an undo or a back-out, a new game). The room accepts a
 * command only when both still match: the first command to arrive wins, and a
 * client whose command lost corrects itself from the commands it receives.
 *
 * The rules play steps of their own between commands, which every screen shows
 * at the same place, moved on by the press of the one player who leads each
 * step. The room keeps that place and passes each press on, so a client that
 * joins or reloads is where everyone else is. It never works out the steps, who
 * leads them, or whether anyone is waited for: the clients' engines do.
 *
 * The room also passes on who plays each rogue. Seats are shared: a player may
 * hold several rogues, and several players (or one player's several devices)
 * may hold the same one. The room doesn't decide who holds what. It accepts
 * any rogue's command from anyone, and the first to arrive wins.
 *
 * A room carries a stamp: an opaque string from the client that made it, which
 * says what a client must be to play it (the web client's `build.ts`). The room
 * tells every connection its stamp first, and a client with another stamp
 * leaves without joining. The server only stores it and passes it on.
 */
import type { CellId, Command, GameSetup, RogueId, Uid } from "@rogues/engine";

/** Four characters from `CODE_ALPHABET`, such as "K7QM". */
export type RoomCode = string;

/** Letters and digits that can't be mistaken for each other (no I, O, 0 or 1). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function isRoomCode(value: string): boolean {
  return /^[A-HJ-NP-Z2-9]{4}$/.test(value);
}

/**
 * How far everyone has been moved on in what the game plays back: past the
 * first `step` steps of command `n`, and past everything before that command.
 * One that names an older command than the log's last says nobody has been moved
 * on in that last one yet. Every client counts the same steps.
 */
export interface Place {
  n: number;
  step: number;
}

/** What a client reports about the game after its own change, for the list of games. */
export interface GameStatus {
  round: number;
  over: boolean;
}

/** A WebSocket close code: the room code names no room. Nothing will ever answer there. */
export const CLOSE_NO_ROOM = 4404;

/** A WebSocket close code: someone deleted the game while this client was connected to it. */
export const CLOSE_DELETED = 4410;

/** One connection to a room: a browser tab, holding seats or spectating. */
export interface Player {
  /** The connection, not a person: a new one every time a tab connects. */
  id: string;
  /** The name the player gave themselves; "" until they give one. */
  name: string;
  /**
   * The rogues this player plays; none while spectating. Seats are never
   * exclusive: any number of players may list the same rogue.
   */
  seats: RogueId[];
  /** Whether the player has chosen seats or to spectate; until then they are choosing. */
  chosen: boolean;
  /** The build commit the player's client runs. */
  build: string;
}

/** A room as the list of games shows it. */
export interface RoomSummary {
  code: RoomCode;
  /** The stamp of the client that made it: a client with another can't play it. */
  stamp: string;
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

/**
 * What a player is on, for the rogue on their screen: what their pointer or
 * cursor rests on, a menu they have open, or where they're dragging a card. It
 * lets the others follow what they're weighing before they commit. It is sent
 * only when it changes, relayed to everyone else in the room, and never
 * stored, ordered or replayed: it is no part of the game.
 */
export interface Attention {
  /** The thing: a card (in hand or in play), a room, an enemy in a room, their own ability, or one of their piles, an answer's button. */
  target:
    | { kind: "card"; card: Uid }
    | { kind: "location"; cell: CellId }
    | { kind: "enemy"; enemy: Uid }
    | { kind: "ability" }
    | { kind: "pile"; pile: "deck" | "discard" }
    /** An answer that is nothing on the table: a button of the "now" box. */
    | { kind: "answer" };
  /** Pointing at it (hover, focus, the cursor), its menu open, or a card being dragged. */
  how: "point" | "menu" | "drag";
  /** The id of the option they'd choose by clicking there, of the prompt that waits; absent for none. */
  option?: string;
}

/** POST /api/rooms: makes a room for a game. */
export interface HostRequest {
  stamp: string;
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
   * The first message a client sends, once the room has said its stamp and it
   * is the client's own: it joins the room with it. `have` is how many commands of
   * `epoch` the client already has (null for none), so the room sends only the
   * rest. `seats` are the seats the tab chose before (after a reload, or a
   * dropped connection).
   */
  | {
      type: "hello";
      have: number | null;
      epoch: number | null;
      name: string;
      seats: RogueId[];
      chosen: boolean;
      build: string;
    }
  /** The player holds exactly these seats from now on, under this name; none is choosing to spectate. */
  | { type: "seats"; name: string; seats: RogueId[] }
  /** The player changed their name. */
  | { type: "name"; name: string }
  /** A command made against a log of `n` commands: it becomes command `n`. */
  | { type: "command"; epoch: number; n: number; command: Command; status: GameStatus }
  /** Cut a log of `n` commands back to its first `keep`: an undo drops one, backing out of an action a few. */
  | { type: "undo"; epoch: number; n: number; keep: number; status: GameStatus }
  /** Replace the room's game with a new one, made against a log of `n` commands. */
  | { type: "newGame"; epoch: number; n: number; setup: GameSetup; status: GameStatus }
  /** The player, leading, moved everyone on to this place in the log's last command. */
  | { type: "place"; epoch: number; place: Place }
  /** What the player is on now, for `rogue`; null when nothing. Relayed to the others, never stored. */
  | { type: "attention"; rogue: RogueId; on: Attention | null };

/** Messages the room sends. */
export type ServerMessage =
  /** The first message on every connection: the room's stamp, for the client to compare with its own. */
  | { type: "stamp"; stamp: string }
  /** The whole game: after a hello that can't be answered with a tail, an undo or a back-out, or a new game. */
  | { type: "game"; epoch: number; setup: GameSetup; commands: Command[]; place: Place }
  /** The answer to a hello: the commands from `from` on, all the client is missing. */
  | { type: "synced"; epoch: number; from: number; commands: Command[]; place: Place }
  /** A command just accepted, at place `n` in the log; sent to everyone, its sender included. */
  | { type: "command"; epoch: number; n: number; command: Command }
  /** Another player, leading, moved everyone on to this place. */
  | { type: "place"; epoch: number; place: Place }
  /** Who is in the room and what each holds; `you` is the id of the connection it is sent to. */
  | { type: "presence"; players: Player[]; you: string }
  /** What another player is on now, for one of their rogues; null when nothing. */
  | { type: "attention"; player: string; rogue: RogueId; on: Attention | null };
