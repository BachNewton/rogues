/**
 * One campaign: a Durable Object named by its room code. It stores the
 * storybook, the scenarios finished, and the setup and command log of the one
 * being played, in SQLite. It puts the commands players send in order, and
 * relays each one to every connection. It never runs the engine (see
 * `protocol.ts`).
 *
 * The room also passes on who plays which rogue. It never decides it: seats are
 * shared, so any number of connections may hold the same rogue, and the room
 * accepts any rogue's command from anyone.
 *
 * Connections use the WebSocket Hibernation API, so a room nobody is acting in
 * costs no compute. Everything a connection needs to keep (its name and seats)
 * lives in its attachment, and the room's own state in SQLite, so both survive
 * hibernation.
 */

import { DurableObject } from "cloudflare:workers";
import type { Command, GameSetup, RogueId } from "@rogues/engine";
import {
  type Book,
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type Person,
  type Place,
  type Player,
  type RoomCode,
  type RoomSummary,
  type ServerMessage,
  type Tale,
} from "./protocol.ts";
import type { Env } from "./worker.ts";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The longest attention message relayed, in characters: a real one is under 200. */
const ATTENTION_MAX = 1000;

/** The scenario being played, but for its commands, which have a table of their own. */
interface RoomGame {
  /** The stamp of the client that began it, passed on to every client that connects. */
  stamp: string;
  setup: GameSetup;
  /** How far everyone has been moved on in what the game plays back. */
  place: Place;
  status: GameStatus;
  /** Everyone who has held a rogue in it. */
  people: Person[];
}

/** The room's own record, stored as one row. */
interface Campaign {
  code: RoomCode;
  /** How many times the log has been rewritten (a scenario begun, ended or restarted, an undo or back-out). */
  epoch: number;
  /**
   * Where the log of the scenario being played starts in the table of commands.
   * Each scenario's follows the last one's, which stays: deleting it would cost
   * as many of the day's rows as playing it did.
   */
  from: number;
  book: Book;
  /** The scenarios finished, oldest first. */
  tales: Tale[];
  /** Null in the lobby. */
  game: RoomGame | null;
  /** When it was made, or a scenario last begun or ended. */
  last: number;
}

/** What a connection keeps: its player, and whether it has said hello. One that hasn't is nobody yet. */
interface Attachment {
  player: Player;
  joined: boolean;
}

export class Room extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private campaign: Campaign | null;
  /** How many commands the log of the scenario being played holds. */
  private length: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS campaign (id INTEGER PRIMARY KEY, value TEXT NOT NULL)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS commands (n INTEGER PRIMARY KEY, command TEXT NOT NULL, at INTEGER NOT NULL)",
    );
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM campaign WHERE id = 0")
      .toArray()[0];
    this.campaign = row ? (JSON.parse(row.value) as Campaign) : null;
    this.length = this.sql
      .exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM commands WHERE n >= ?",
        this.campaign?.from ?? 0,
      )
      .one().count;
  }

  /** Makes the room for a new campaign, in its lobby. Called once, by the Worker. */
  async create(code: RoomCode): Promise<void> {
    if (this.campaign) throw new Error(`Room ${code} already exists`);
    this.campaign = {
      code,
      epoch: 0,
      from: 0,
      book: { page: null, open: true },
      tales: [],
      game: null,
      last: Date.now(),
    };
    this.save();
    await this.env.LOBBY.getByName("lobby").add(this.summary(this.campaign));
  }

  /**
   * Deletes the campaign for good: everything stored, and every connection with it,
   * told why. The Worker then takes it off the list. Deleting a room that
   * doesn't exist does nothing.
   */
  async delete(): Promise<void> {
    this.campaign = null;
    this.length = 0;
    await this.ctx.storage.deleteAll();
    for (const ws of this.sockets()) {
      try {
        ws.close(CLOSE_DELETED, "The campaign was deleted");
      } catch {
        // Closing already.
      }
    }
  }

  /** Opens a WebSocket to the room. The Worker has already checked it's an upgrade. */
  override async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (!this.campaign) {
      // A browser can't read a refused upgrade's status, so the answer is a close code it can read.
      server.accept();
      server.close(CLOSE_NO_ROOM, "No such room");
      return new Response(null, { status: 101, webSocket: client });
    }
    const player: Player = {
      id: crypto.randomUUID(),
      who: "",
      name: "",
      seats: [],
      chosen: false,
      build: "",
    };
    this.keep(server, player, false);
    this.ctx.acceptWebSocket(server);
    const { game, epoch } = this.campaign;
    this.send(server, {
      type: "stamp",
      stamp: game?.stamp ?? null,
      epoch,
      playing: this.players().length,
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const campaign = this.campaign;
    if (!campaign || typeof data !== "string") return;
    let message: ClientMessage;
    try {
      message = JSON.parse(data) as ClientMessage;
    } catch {
      return;
    }
    const { game } = campaign;
    switch (message.type) {
      case "hello": {
        this.keep(ws, {
          ...this.player(ws),
          who: String(message.who ?? ""),
          name: String(message.name ?? ""),
          seats: this.seatsOf(strings(message.seats)),
          chosen: message.chosen === true,
          build: String(message.build ?? ""),
        });
        const { have } = message;
        if (!game) {
          this.send(ws, this.lobby(campaign));
        } else if (message.epoch === campaign.epoch && have !== null && have <= this.length) {
          this.send(ws, {
            type: "synced",
            epoch: campaign.epoch,
            from: have,
            commands: this.commandsFrom(campaign, have),
            place: game.place,
          });
        } else {
          this.send(ws, this.wholeGame(campaign, game));
        }
        await this.presenceChanged();
        return;
      }
      case "seats": {
        this.keep(ws, {
          ...this.player(ws),
          name: String(message.name ?? ""),
          seats: this.seatsOf(strings(message.seats)),
          chosen: true,
        });
        await this.presenceChanged();
        return;
      }
      case "name": {
        const me = this.player(ws);
        const name = String(message.name ?? "");
        if (name === me.name) return;
        this.keep(ws, { ...me, name });
        await this.presenceChanged();
        return;
      }
      case "book": {
        // Only in the lobby: one that a start got ahead of has nothing left to turn.
        if (game) return;
        const { page, open } = message.book;
        campaign.book = { page: typeof page === "string" ? page : null, open: open !== false };
        this.save();
        this.broadcast(this.lobby(campaign));
        return;
      }
      case "start": {
        // Two players may press Start at once: the first begins the scenario, for both.
        if (game || message.epoch !== campaign.epoch) return;
        this.newLog(campaign);
        campaign.last = Date.now();
        campaign.game = {
          stamp: String(message.stamp),
          setup: message.setup,
          place: { n: 0, step: 0 },
          status: message.status,
          people: [],
        };
        // Whoever holds none of its rogues is watching it.
        for (const socket of this.sockets()) {
          const player = this.player(socket);
          this.keep(
            socket,
            { ...player, seats: this.seatsOf(player.seats), chosen: true },
            this.joined(socket),
          );
        }
        this.save();
        this.broadcast(this.wholeGame(campaign, campaign.game));
        await this.presenceChanged();
        return;
      }
      case "finish": {
        if (!game || message.epoch !== campaign.epoch) return;
        const { done } = game.status;
        const scenario = game.setup.scenario ?? null;
        const now = Date.now();
        if (done && scenario) {
          const { people } = game;
          campaign.tales.push({ scenario, at: now, rogues: game.setup.rogues, people, done });
        }
        this.newLog(campaign);
        campaign.game = null;
        campaign.last = now;
        // At the page of the scenario just played, where what came of it is written.
        campaign.book = { page: scenario, open: true };
        this.save();
        this.broadcast(this.lobby(campaign));
        await this.publish();
        return;
      }
      case "command": {
        // A command made against a log that has since moved on lost the race: drop it.
        // Its sender learns what won from the commands it receives.
        if (!game || message.epoch !== campaign.epoch || message.n !== this.length) return;
        this.sql.exec(
          "INSERT INTO commands (n, command, at) VALUES (?, ?, ?)",
          campaign.from + message.n,
          JSON.stringify(message.command),
          Date.now(),
        );
        this.length += 1;
        this.broadcast({
          type: "command",
          epoch: campaign.epoch,
          n: message.n,
          command: message.command,
        });
        await this.statusChanged(game, message.status);
        return;
      }
      case "undo": {
        const { keep } = message;
        if (!game || message.epoch !== campaign.epoch || message.n !== this.length) return;
        if (!Number.isInteger(keep) || keep < 0 || keep >= this.length) return;
        this.cut(campaign, keep);
        // Whoever made what was cut had been moved past all that is left.
        game.place = { n: keep, step: 0 };
        this.save();
        this.broadcast(this.wholeGame(campaign, game));
        await this.statusChanged(game, message.status);
        return;
      }
      case "place": {
        // Only ever further on, and only in the last command: a press that a command, or
        // another press at the same step, got ahead of has nothing left to move.
        const { n, step } = message.place;
        if (!game || message.epoch !== campaign.epoch || n !== this.length - 1) return;
        const passed = game.place.n === n ? game.place.step : 0;
        if (!Number.isInteger(step) || step <= passed) return;
        game.place = { n, step };
        this.save();
        this.broadcast({ type: "place", epoch: campaign.epoch, place: game.place }, ws);
        return;
      }
      case "attention": {
        // Relayed as it comes, to everyone else: nothing is stored, so a room asleep stays cheap.
        if (typeof message.rogue !== "string" || data.length > ATTENTION_MAX) return;
        const from = this.player(ws).id;
        this.broadcast(
          { type: "attention", player: from, rogue: message.rogue, on: message.on ?? null },
          ws,
        );
        return;
      }
      case "newGame": {
        if (!game || message.epoch !== campaign.epoch || message.n !== this.length) return;
        this.newLog(campaign);
        game.setup = message.setup;
        game.place = { n: 0, step: 0 };
        this.save();
        this.broadcast(this.wholeGame(campaign, game));
        await this.statusChanged(game, message.status);
        return;
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Complete the closing handshake. Codes a peer may not send back get a plain close.
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch {
      // Already closed: the runtime answered the close itself.
    }
    await this.presenceChanged(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.presenceChanged(ws);
  }

  private save(): void {
    this.sql.exec(
      "INSERT INTO campaign (id, value) VALUES (0, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value",
      JSON.stringify(this.campaign),
    );
  }

  /** Cuts the log back to its first `keep` commands, so nothing made against it before counts any more. */
  private cut(campaign: Campaign, keep: number): void {
    this.sql.exec("DELETE FROM commands WHERE n >= ?", campaign.from + keep);
    this.length = keep;
    campaign.epoch += 1;
  }

  /** Starts an empty log, after the one there was. */
  private newLog(campaign: Campaign): void {
    campaign.from += this.length;
    this.length = 0;
    campaign.epoch += 1;
  }

  /** The log's commands from its `have`th on. */
  private commandsFrom({ from }: Campaign, have: number): Command[] {
    return this.sql
      .exec<{ command: string }>(
        "SELECT command FROM commands WHERE n >= ? ORDER BY n",
        from + have,
      )
      .toArray()
      .map((row) => JSON.parse(row.command) as Command);
  }

  private wholeGame(campaign: Campaign, { stamp, setup, place }: RoomGame): ServerMessage {
    const commands = this.commandsFrom(campaign, 0);
    return { type: "game", epoch: campaign.epoch, stamp, setup, commands, place };
  }

  private lobby({ epoch, book, tales }: Campaign): ServerMessage {
    return { type: "lobby", epoch, book, tales };
  }

  /** Who a connection is: its attachment. */
  private player(ws: WebSocket): Player {
    return (ws.deserializeAttachment() as Attachment).player;
  }

  private joined(ws: WebSocket): boolean {
    return (ws.deserializeAttachment() as Attachment).joined;
  }

  private keep(ws: WebSocket, player: Player, joined = true): void {
    ws.serializeAttachment({ player, joined } satisfies Attachment);
  }

  /** The open connections, leaving out one that is closing. */
  private sockets(leaving?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving);
  }

  /** The connections that have said hello: the players in the room. */
  private members(leaving?: WebSocket): WebSocket[] {
    return this.sockets(leaving).filter((ws) => this.joined(ws));
  }

  private players(leaving?: WebSocket): Player[] {
    return this.members(leaving).map((ws) => this.player(ws));
  }

  /** These seats, each once: in a scenario, as it orders its rogues, dropping any it doesn't have; in the lobby, as they were picked. */
  private seatsOf(seats: RogueId[]): RogueId[] {
    const game = this.campaign?.game;
    if (game) return game.setup.rogues.filter((rogue) => seats.includes(rogue));
    return [...new Set(seats)];
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The connection is closing; its close handler updates presence.
    }
  }

  private broadcast(message: ServerMessage, leaving?: WebSocket): void {
    for (const ws of this.members(leaving)) this.send(ws, message);
  }

  /** Tells every connection who is in the room and what each holds. */
  private announce(leaving?: WebSocket): void {
    const players = this.players(leaving);
    for (const ws of this.members(leaving)) {
      this.send(ws, { type: "presence", players, you: this.player(ws).id });
    }
  }

  private async presenceChanged(leaving?: WebSocket): Promise<void> {
    this.announce(leaving);
    this.takePart();
    await this.publish(leaving);
  }

  /** Writes down everyone holding a rogue in the scenario being played, under the name they go by now. */
  private takePart(): void {
    const game = this.campaign?.game;
    if (!game) return;
    const before = JSON.stringify(game.people);
    for (const { who, name, seats } of this.players()) {
      if (who === "") continue;
      const known = game.people.find((p) => p.who === who);
      if (known) known.name = name;
      else if (seats.length > 0) game.people.push({ who, name });
    }
    if (JSON.stringify(game.people) !== before) this.save();
  }

  /** Records what the client reported about the scenario, and lists it if the list would show a change. */
  private async statusChanged(game: RoomGame, status: GameStatus): Promise<void> {
    if (JSON.stringify(game.status) === JSON.stringify(status)) return;
    game.status = status;
    this.save();
    await this.publish();
  }

  /** Tells the list how this room looks now. */
  private async publish(leaving?: WebSocket): Promise<void> {
    if (!this.campaign) return;
    await this.env.LOBBY.getByName("lobby").update(this.summary(this.campaign, leaving));
  }

  private summary(campaign: Campaign, leaving?: WebSocket): RoomSummary {
    const { code, game, tales, book } = campaign;
    const players = this.players(leaving);
    const picked = [...new Set(players.flatMap((p) => p.seats))];
    const last = tales.at(-1);
    const played = this.sql
      .exec<{ at: number | null }>("SELECT MAX(at) AS at FROM commands")
      .one().at;
    // Each person once, under the name they last went by.
    const people = new Map(
      [...tales, ...(game ? [game] : [])].flatMap((t) => t.people).map((p) => [p.who, p]),
    );
    return {
      code,
      stamp: game?.stamp ?? null,
      scenario: game
        ? (game.setup.scenario ?? null)
        : (last?.scenario ?? (book.open ? null : book.page)),
      round: game?.status.round ?? null,
      finished: game ? game.status.done !== null : last !== undefined,
      rogues: game ? game.setup.rogues : picked.length > 0 ? picked : (last?.rogues ?? []),
      players,
      people: [...people.values()],
      lastPlayed: Math.max(played ?? 0, campaign.last),
    };
  }
}
