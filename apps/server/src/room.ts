/**
 * One online game: a Durable Object named by its room code. It stores the
 * game's setup and command log in SQLite, puts the commands players send in
 * order, and relays each one to every connection. It never runs the engine (see
 * `protocol.ts`).
 *
 * Connections use the WebSocket Hibernation API, so a room nobody is acting in
 * costs no compute. Everything a connection needs to keep (its name and seat) lives in
 * its attachment, and the room's own state in SQLite, so both survive
 * hibernation.
 */

import { DurableObject } from "cloudflare:workers";
import type { Command, GameSetup } from "@rogues/engine";
import type {
  ClientMessage,
  GameStatus,
  HostRequest,
  Player,
  RoomCode,
  RoomSummary,
  ServerMessage,
} from "./protocol.ts";
import type { Env } from "./worker.ts";

/** The room's own record, stored as one row. */
interface RoomMeta {
  code: RoomCode;
  setup: GameSetup;
  /** How many times the log has been rewritten (undo, new game). */
  epoch: number;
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

  /** Makes the room from a game, which may already be under way. Called once, by the Worker. */
  async create(code: RoomCode, game: HostRequest): Promise<void> {
    if (this.meta) throw new Error(`Room ${code} already exists`);
    const now = Date.now();
    this.meta = { code, setup: game.setup, epoch: 0, status: game.status, created: now };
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
    await this.publish();
  }

  /** Opens a WebSocket to the room. The Worker has already checked it's an upgrade. */
  override async fetch(): Promise<Response> {
    if (!this.meta) return new Response("No such room", { status: 404 });
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    const player: Player = {
      id: crypto.randomUUID(),
      name: "",
      seat: null,
      chosen: false,
      build: "",
    };
    server.serializeAttachment(player);
    this.ctx.acceptWebSocket(server);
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
        const player = ws.deserializeAttachment() as Player;
        ws.serializeAttachment({
          ...player,
          name: message.name,
          seat: message.seat,
          chosen: message.chosen,
          build: message.build,
        });
        const { have } = message;
        if (message.epoch === meta.epoch && have !== null && have <= this.length) {
          this.send(ws, {
            type: "synced",
            epoch: meta.epoch,
            from: have,
            commands: this.commandsFrom(have),
          });
        } else {
          this.send(ws, this.wholeGame(meta));
        }
        await this.presenceChanged();
        return;
      }
      case "player": {
        const player = ws.deserializeAttachment() as Player;
        ws.serializeAttachment({
          ...player,
          name: message.name,
          seat: message.seat,
          chosen: true,
        });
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
        if (message.epoch !== meta.epoch || message.n !== this.length || this.length === 0) return;
        this.sql.exec("DELETE FROM commands WHERE n = ?", this.length - 1);
        this.length -= 1;
        meta.epoch += 1;
        this.saveMeta();
        this.broadcast(this.wholeGame(meta));
        await this.statusChanged(message.status);
        return;
      }
      case "newGame": {
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        this.sql.exec("DELETE FROM commands");
        this.length = 0;
        meta.setup = message.setup;
        meta.epoch += 1;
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
    return { type: "game", epoch: meta.epoch, setup: meta.setup, commands: this.commandsFrom(0) };
  }

  /** The open connections, leaving out one that is closing. */
  private sockets(leaving?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving);
  }

  private players(leaving?: WebSocket): Player[] {
    return this.sockets(leaving).map((ws) => ws.deserializeAttachment() as Player);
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

  private async presenceChanged(leaving?: WebSocket): Promise<void> {
    this.broadcast({ type: "presence", players: this.players(leaving) }, leaving);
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
    const meta = this.meta;
    if (!meta) return;
    const last = this.sql
      .exec<{ at: number | null }>("SELECT MAX(at) AS at FROM commands")
      .one().at;
    const summary: RoomSummary = {
      code: meta.code,
      rogues: meta.setup.rogues,
      round: meta.status.round,
      over: meta.status.over,
      players: this.players(leaving),
      lastPlayed: last ?? meta.created,
    };
    await this.env.LOBBY.getByName("lobby").update(summary);
  }
}
