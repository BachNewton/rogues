/**
 * One game: a Durable Object named by its room code. It stores the
 * game's setup and command log in SQLite, puts the commands players send in
 * order, and relays each one to every connection. It never runs the engine (see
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
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type HostRequest,
  type Place,
  type Player,
  type RoomCode,
  type RoomSummary,
  type ServerMessage,
} from "./protocol.ts";
import type { Env } from "./worker.ts";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The longest attention message relayed, in characters: a real one is under 200. */
const ATTENTION_MAX = 1000;

/** The room's own record, stored as one row. */
interface RoomMeta {
  code: RoomCode;
  /** The stamp of the client that made it, passed on to every client that connects. */
  stamp: string;
  setup: GameSetup;
  /** How many times the log has been rewritten (undo or back-out, new game). */
  epoch: number;
  /** How far everyone has been moved on in what the game plays back. */
  place: Place;
  status: GameStatus;
  created: number;
}

export class Room extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private meta: RoomMeta | null;
  /** How many commands the log holds. */
  private length: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, value TEXT NOT NULL)");
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS commands (n INTEGER PRIMARY KEY, command TEXT NOT NULL, at INTEGER NOT NULL)",
    );
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE id = 0")
      .toArray()[0];
    this.meta = row ? (JSON.parse(row.value) as RoomMeta) : null;
    this.length = this.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM commands")
      .one().count;
  }

  /** Makes the room for a game. Called once, by the Worker. */
  async create(code: RoomCode, game: HostRequest): Promise<void> {
    if (this.meta) throw new Error(`Room ${code} already exists`);
    const now = Date.now();
    this.meta = {
      code,
      stamp: game.stamp,
      setup: game.setup,
      epoch: 0,
      place: { n: game.commands.length, step: 0 },
      status: game.status,
      created: now,
    };
    this.saveMeta();
    for (const [n, command] of game.commands.entries()) {
      this.sql.exec(
        "INSERT INTO commands (n, command, at) VALUES (?, ?, ?)",
        n,
        JSON.stringify(command),
        now,
      );
    }
    this.length = game.commands.length;
    await this.env.LOBBY.getByName("lobby").add(this.summary(this.meta));
  }

  /**
   * Deletes the game for good: everything stored, and every connection with it,
   * told why. The Worker then takes it off the list. Deleting a room that
   * doesn't exist does nothing.
   */
  async delete(): Promise<void> {
    this.meta = null;
    this.length = 0;
    await this.ctx.storage.deleteAll();
    for (const ws of this.sockets()) {
      try {
        ws.close(CLOSE_DELETED, "The game was deleted");
      } catch {
        // Closing already.
      }
    }
  }

  /** Opens a WebSocket to the room. The Worker has already checked it's an upgrade. */
  override async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (!this.meta) {
      // A browser can't read a refused upgrade's status, so the answer is a close code it can read.
      server.accept();
      server.close(CLOSE_NO_ROOM, "No such room");
      return new Response(null, { status: 101, webSocket: client });
    }
    const player: Player = {
      id: crypto.randomUUID(),
      name: "",
      seats: [],
      chosen: false,
      build: "",
    };
    server.serializeAttachment(player);
    this.ctx.acceptWebSocket(server);
    this.send(server, { type: "stamp", stamp: this.meta.stamp });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const meta = this.meta;
    if (!meta || typeof data !== "string") return;
    let message: ClientMessage;
    try {
      message = JSON.parse(data) as ClientMessage;
    } catch {
      return;
    }
    switch (message.type) {
      case "hello": {
        ws.serializeAttachment({
          ...this.player(ws),
          name: String(message.name ?? ""),
          seats: this.inSeatOrder(strings(message.seats)),
          chosen: message.chosen === true,
          build: String(message.build ?? ""),
        } satisfies Player);
        const { have } = message;
        if (message.epoch === meta.epoch && have !== null && have <= this.length) {
          this.send(ws, {
            type: "synced",
            epoch: meta.epoch,
            from: have,
            commands: this.commandsFrom(have),
            place: meta.place,
          });
        } else {
          this.send(ws, this.wholeGame(meta));
        }
        await this.presenceChanged();
        return;
      }
      case "seats": {
        ws.serializeAttachment({
          ...this.player(ws),
          name: String(message.name ?? ""),
          seats: this.inSeatOrder(strings(message.seats)),
          chosen: true,
        } satisfies Player);
        await this.presenceChanged();
        return;
      }
      case "name": {
        const me = this.player(ws);
        const name = String(message.name ?? "");
        if (name === me.name) return;
        ws.serializeAttachment({ ...me, name } satisfies Player);
        await this.presenceChanged();
        return;
      }
      case "command": {
        // A command made against a log that has since moved on lost the race: drop it.
        // Its sender learns what won from the commands it receives.
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        this.sql.exec(
          "INSERT INTO commands (n, command, at) VALUES (?, ?, ?)",
          message.n,
          JSON.stringify(message.command),
          Date.now(),
        );
        this.length += 1;
        this.broadcast({
          type: "command",
          epoch: meta.epoch,
          n: message.n,
          command: message.command,
        });
        await this.statusChanged(message.status);
        return;
      }
      case "undo": {
        const { keep } = message;
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        if (!Number.isInteger(keep) || keep < 0 || keep >= this.length) return;
        this.sql.exec("DELETE FROM commands WHERE n >= ?", keep);
        this.length = keep;
        meta.epoch += 1;
        // Whoever made what was cut had been moved past all that is left.
        meta.place = { n: keep, step: 0 };
        this.saveMeta();
        this.broadcast(this.wholeGame(meta));
        await this.statusChanged(message.status);
        return;
      }
      case "place": {
        // Only ever further on, and only in the last command: a press that a command, or
        // another press at the same step, got ahead of has nothing left to move.
        const { n, step } = message.place;
        if (message.epoch !== meta.epoch || n !== this.length - 1) return;
        const passed = meta.place.n === n ? meta.place.step : 0;
        if (!Number.isInteger(step) || step <= passed) return;
        meta.place = { n, step };
        this.saveMeta();
        this.broadcast({ type: "place", epoch: meta.epoch, place: meta.place }, ws);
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
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        this.sql.exec("DELETE FROM commands");
        this.length = 0;
        meta.setup = message.setup;
        meta.epoch += 1;
        meta.place = { n: 0, step: 0 };
        this.saveMeta();
        this.broadcast(this.wholeGame(meta));
        await this.statusChanged(message.status);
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

  private saveMeta(): void {
    this.sql.exec(
      "INSERT INTO meta (id, value) VALUES (0, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value",
      JSON.stringify(this.meta),
    );
  }

  private commandsFrom(from: number): Command[] {
    return this.sql
      .exec<{ command: string }>("SELECT command FROM commands WHERE n >= ? ORDER BY n", from)
      .toArray()
      .map((row) => JSON.parse(row.command) as Command);
  }

  private wholeGame(meta: RoomMeta): ServerMessage {
    const { epoch, setup, place } = meta;
    return { type: "game", epoch, setup, commands: this.commandsFrom(0), place };
  }

  /** Who a connection is: its attachment. */
  private player(ws: WebSocket): Player {
    return ws.deserializeAttachment() as Player;
  }

  /** The open connections, leaving out one that is closing. */
  private sockets(leaving?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving);
  }

  private players(leaving?: WebSocket): Player[] {
    return this.sockets(leaving).map((ws) => this.player(ws));
  }

  /** These seats, each once, as the game orders its rogues; anything that isn't one of them is dropped. */
  private inSeatOrder(seats: RogueId[]): RogueId[] {
    return (this.meta?.setup.rogues ?? []).filter((rogue) => seats.includes(rogue));
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The connection is closing; its close handler updates presence.
    }
  }

  private broadcast(message: ServerMessage, leaving?: WebSocket): void {
    for (const ws of this.sockets(leaving)) this.send(ws, message);
  }

  /** Tells every connection who is in the room and what each holds. */
  private announce(leaving?: WebSocket): void {
    const players = this.players(leaving);
    for (const ws of this.sockets(leaving)) {
      this.send(ws, { type: "presence", players, you: this.player(ws).id });
    }
  }

  private async presenceChanged(leaving?: WebSocket): Promise<void> {
    this.announce(leaving);
    await this.publish(leaving);
  }

  /** Records what the client reported about the game, and lists it if the list would show a change. */
  private async statusChanged(status: GameStatus): Promise<void> {
    const meta = this.meta;
    if (!meta) return;
    if (meta.status.round === status.round && meta.status.over === status.over) return;
    meta.status = status;
    this.saveMeta();
    await this.publish();
  }

  /** Tells the lobby how this room looks now. */
  private async publish(leaving?: WebSocket): Promise<void> {
    if (!this.meta) return;
    await this.env.LOBBY.getByName("lobby").update(this.summary(this.meta, leaving));
  }

  private summary(meta: RoomMeta, leaving?: WebSocket): RoomSummary {
    const last = this.sql
      .exec<{ at: number | null }>("SELECT MAX(at) AS at FROM commands")
      .one().at;
    return {
      code: meta.code,
      stamp: meta.stamp,
      rogues: meta.setup.rogues,
      round: meta.status.round,
      over: meta.status.over,
      players: this.players(leaving),
      lastPlayed: last ?? meta.created,
      played: this.length > 0,
    };
  }
}
