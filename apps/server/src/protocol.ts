/**
 * What the web client and a campaign's room say to each other. Every campaign
 * is one room, a campaign one player plays alone included, for as long as it
 * lasts: the same code and the same address, evening after evening.
 *
 * A room is either in its lobby, between scenarios, or playing one. When one is
 * over, the first player to go back takes the room to its lobby, and the
 * scenario is written down then, once. The others' clients keep showing how it
 * ended until each goes back too, which the room isn't told: to it they are in
 * the lobby, and the next scenario to start is theirs as well. In the
 * lobby it keeps the storybook the next scenario is chosen from and what came
 * of those played before; who holds which rogue is on their connections, as it
 * is in play. Anyone in the room may do anything there is to do in it: nobody
 * hosts.
 *
 * The room doesn't run the engine. It keeps the setup and the command log of
 * the scenario being played in order, and relays each new command to everyone
 * in the room. Every client runs the engine on that log itself, so its own
 * commands show the moment they're made and other players' commands show as they
 * arrive.
 *
 * Each command has an id that stands for it and everything before it in its log,
 * worked out by the client that makes it (the engine's `commandId`). The log's
 * setup has one too, which the first command comes after. Every change to the
 * log says the id it was made `after`, and `epoch`, which counts the times the
 * log has been rewritten (a scenario begun, ended or restarted, an undo or a
 * back-out). The room accepts it only when `after` is the id its own log ends
 * with and the epoch is its own, so the first change to arrive wins, and nothing
 * made on top of one that lost is taken. To the room an id is an opaque string.
 *
 * A client whose change lost corrects itself from the commands it receives. The
 * room also tells it the change was refused and what the log ends with, so a
 * client whose game is wrong for any other reason finds out, and asks for the
 * whole game.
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
 * A scenario being played carries a stamp: an opaque string from the client
 * that began it, which says what a client must be to play it (the web client's
 * `build.ts`). The room tells every connection the stamp first, and a client with
 * another stamp doesn't join. The server only stores it and passes it on. The
 * campaign itself has none: it outlives the scenario.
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

/** What a client reports about the scenario after its own change. */
export interface GameStatus {
  round: number;
  /** The objectives they had done as it ended, by id; null while it's under way. */
  done: string[] | null;
}

/** Someone who has played in a campaign, by the id their device keeps, so a new name is still them. */
export interface Person {
  who: string;
  name: string;
}

/** A scenario a campaign has finished. */
export interface Tale {
  scenario: string;
  /** When it was finished (ms since the epoch). */
  at: number;
  rogues: RogueId[];
  /** Everyone who held a rogue in it. */
  people: Person[];
  /** The objectives they had done, by id. */
  done: string[];
}

/** The storybook in a room's lobby: the page everyone sees it at, and whether it's open. Closed, that page's scenario is the one chosen. */
export interface Book {
  /** A page's id, which is its scenario's; null for the first page. */
  page: string | null;
  open: boolean;
}

/** A WebSocket close code: the room code names no room. Nothing will ever answer there. */
export const CLOSE_NO_ROOM = 4404;

/** A WebSocket close code: someone deleted the campaign while this client was connected to it. */
export const CLOSE_DELETED = 4410;

/** One connection to a room: a browser tab, holding seats or spectating. */
export interface Player {
  /** The connection, not a person: a new one every time a tab connects. */
  id: string;
  /** The person, by the id their device keeps: the same however often they connect from it. */
  who: string;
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

/** A campaign as the title screen's lists show it. */
export interface RoomSummary {
  code: RoomCode;
  /** The stamp of the client that began the scenario being played: a client with another can't play it. Null in the lobby. */
  stamp: string | null;
  /** The scenario being played, or else the last one finished, or the one chosen for a campaign with none yet; null for none. */
  scenario: string | null;
  /** The round they are in; null in the lobby. */
  round: number | null;
  /** Whether that scenario is finished. */
  finished: boolean;
  /** The rogues in it, or those picked for the next one. */
  rogues: RogueId[];
  /** Who the room has a connection for. */
  players: Player[];
  /** Everyone who has held a rogue in one of its scenarios. */
  people: Person[];
  /** When it was last played, or made (ms since the epoch). */
  lastPlayed: number;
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
  /** Pointing at it (hover, focus, the cursor), or having picked it up. */
  how: "point" | "drag";
  /** The id of the option they'd choose by clicking there, of the prompt that waits; absent for none. */
  option?: string;
}

/** The answer to POST /api/rooms, which makes a room for a new campaign. */
export interface HostResponse {
  code: RoomCode;
}

/** Messages a client sends over the room's WebSocket. */
export type ClientMessage =
  /**
   * The first message a client sends, once the room has said its stamp and it
   * is the client's own: it joins the room with it. `have` is how many commands of
   * `epoch` the client already has (null for none) and `last` the id they end
   * with, so the room sends only the rest, or the whole game if its own log
   * isn't the same that far. In the lobby it is told how the lobby stands. `seats` are the seats the tab chose before (after a reload, or a
   * dropped connection).
   */
  | {
      type: "hello";
      have: number | null;
      last: string | null;
      epoch: number | null;
      who: string;
      name: string;
      seats: RogueId[];
      chosen: boolean;
      build: string;
    }
  /** The player holds exactly these seats from now on, under this name; none is choosing to spectate. */
  | { type: "seats"; name: string; seats: RogueId[] }
  /** The player changed their name. */
  | { type: "name"; name: string }
  /** A command, with its id, made after the one with the id `after`. */
  | {
      type: "command";
      epoch: number;
      after: string;
      id: string;
      command: Command;
      status: GameStatus;
    }
  /** Cut the log that ends with `after` back to its first `keep` commands, which end with `id`: an undo drops one, backing out of an action a few. */
  | {
      type: "undo";
      epoch: number;
      after: string;
      id: string;
      keep: number;
      status: GameStatus;
    }
  /** In the lobby: the storybook is now like this, for everyone. The last to arrive wins. */
  | { type: "book"; book: Book }
  /** In the lobby: everyone begins this scenario, whose clients must have this stamp. `id` is its setup's. */
  | {
      type: "start";
      epoch: number;
      stamp: string;
      setup: GameSetup;
      id: string;
      status: GameStatus;
    }
  /**
   * The scenario is done with, and the room goes back to its lobby: it's over,
   * and this is the first player to leave it, or it was begun on another
   * version, whose client sends this before a hello (with the id the room's
   * stamp message gave).
   */
  | { type: "finish"; epoch: number; after: string | null }
  /** Replace the scenario being played, whose log ends with `after`, with a fresh start of it. `id` is the new setup's. */
  | {
      type: "newGame";
      epoch: number;
      after: string;
      id: string;
      setup: GameSetup;
      status: GameStatus;
    }
  /** The player, leading, moved everyone on to this place in the log's last command, whose id is `after`. */
  | { type: "place"; epoch: number; after: string; place: Place }
  /** What the player is on now, for `rogue`; null when nothing. Relayed to the others, never stored. */
  | { type: "attention"; rogue: RogueId; on: Attention | null };

/** Messages the room sends. */
export type ServerMessage =
  /**
   * The first message on every connection: the stamp of the scenario being
   * played, for the client to compare with its own (null in the lobby, which any
   * client may join), the id its log ends with (null in the lobby), and how many
   * players are in the room.
   */
  | {
      type: "stamp";
      stamp: string | null;
      epoch: number;
      last: string | null;
      playing: number;
    }
  /** The room is in its lobby, which stands like this: after a hello there, the end of a scenario, or a change to the storybook. `tales` are oldest first. */
  | { type: "lobby"; epoch: number; book: Book; tales: Tale[] }
  /** The whole game: as a scenario begins, or after a hello that can't be answered with a tail, an undo or a back-out, or a restart. */
  | {
      type: "game";
      epoch: number;
      stamp: string;
      setup: GameSetup;
      commands: Command[];
      place: Place;
    }
  /** The answer to a hello: the commands from `from` on, all the client is missing. */
  | { type: "synced"; epoch: number; from: number; commands: Command[]; place: Place }
  /** A command just accepted, the log's last now; sent to everyone, its sender included. */
  | { type: "command"; epoch: number; id: string; command: Command }
  /**
   * To one client: a change it sent wasn't made on the log as it is, and is
   * dropped. `id` is the refused change's (null if it has none), and `last` is
   * the id the log ends with (null in the lobby).
   */
  | { type: "refused"; epoch: number; last: string | null; id: string | null }
  /** Another player, leading, moved everyone on to this place. */
  | { type: "place"; epoch: number; place: Place }
  /** Who is in the room and what each holds; `you` is the id of the connection it is sent to. */
  | { type: "presence"; players: Player[]; you: string }
  /** What another player is on now, for one of their rogues; null when nothing. */
  | { type: "attention"; player: string; rogue: RogueId; on: Attention | null };
